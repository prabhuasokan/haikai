// Shared plumbing for the api/ handlers: one client, a small rate limit, and
// a consistent mapping from failures to HTTP responses.
import Anthropic from "@anthropic-ai/sdk";
import { HaikuError } from "./haiku.js";

let client;
/** Reads ANTHROPIC_API_KEY from the environment. */
export function getClient() {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) throw new NotConfigured();
  client ??= new Anthropic({ maxRetries: 1, timeout: 25_000 });
  return client;
}

class NotConfigured extends Error {}

// Per-instance limit: enough to blunt a runaway loop or a casual abuser. It is
// not shared between server instances, so it is not a hard cap on spend.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 12;
const hits = new Map();

export function allow(req) {
  const forwarded = req.headers["x-forwarded-for"];
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0].trim() || "unknown";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) return false;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return true;
}

/** Wraps a POST handler with method, rate-limit and error handling. */
export function post(work) {
  return async function handler(req, res) {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "Use POST." });
    }
    if (!allow(req)) return res.status(429).json({ error: "Too many requests. Try again in a minute." });
    try {
      res.setHeader("Cache-Control", "no-store");
      return res.status(200).json(await work(req.body ?? {}));
    } catch (error) {
      if (error instanceof HaikuError) {
        return res.status(422).json({ error: error.message });
      } else if (error instanceof NotConfigured) {
        console.error("ANTHROPIC_API_KEY is not set.");
        return res.status(503).json({ error: "AI is not configured." });
      } else if (error instanceof Anthropic.AuthenticationError) {
        console.error("Claude API key is missing or invalid.");
        return res.status(503).json({ error: "AI is not configured." });
      } else if (error instanceof Anthropic.RateLimitError) {
        return res.status(503).json({ error: "AI is busy. Try again shortly." });
      } else if (error instanceof Anthropic.APIError) {
        console.error(`Claude API error ${error.status}: ${error.message}`);
        return res.status(502).json({ error: "AI is unavailable." });
      }
      console.error(error);
      return res.status(500).json({ error: "Something went wrong." });
    }
  };
}

// POST /api/compose -> { lines: [[{cube, face}, ...] x 3] }
import { composeHaiku } from "../server/haiku.js";
import { getClient, post } from "../server/http.js";

export const config = { maxDuration: 30 };

// POST body may name a mood: "sensual", "romantic" or "tender"; anything else is ignored.
// It may also name a word to build around, and words to leave out, which is how
// the library collector spreads a batch across the whole vocabulary.
export default post(async (body) => composeHaiku(getClient(), {
  mood: body.mood,
  anchor: typeof body.anchor === "string" ? body.anchor.slice(0, 24) : undefined,
  avoid: Array.isArray(body.avoid) ? body.avoid.slice(0, 40) : undefined,
}));

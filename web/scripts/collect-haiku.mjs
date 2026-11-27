// Collects haiku for the Compose library by calling the deployed composer.
// Usage: node scripts/collect-haiku.mjs <count> <out.jsonl> [mood] [site]
//   mood is "sensual", "romantic" or "tender"; with one, only lines of that mood count.
//   Appends one compose response per line until the file holds <count>, two
//   requests at a time, backing off when the server says to slow down. Lines
//   already in the file count, so a stopped run can be resumed.
//   Each call spends API credit on the site's Claude key.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const [count, out, mood = "", site = "https://haikai-livid.vercel.app"] = process.argv.slice(2);
const target = Number(count);
if (!target || !out) throw new Error("usage: collect-haiku.mjs <count> <out.jsonl> [site]");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const lines = existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean) : [];
const already = lines.filter((line) => !mood || JSON.parse(line).mood === mood).length;
let saved = already, misses = 0, tokensIn = 0, tokensOut = 0;
if (already) console.log(`RESUMING with ${already} ${mood} already saved`);
const started = Date.now();
const minutes = () => Math.round((Date.now() - started) / 60000);
const cost = () => ((tokensIn * 4 + tokensOut * 20) / 1e6).toFixed(2);

async function worker() {
  while (saved < target) {
    try {
      const response = await fetch(`${site}/api/compose`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(mood ? { mood } : {}),
        signal: AbortSignal.timeout(70_000),
      });
      if (response.status === 429) { await sleep(6_000); continue; }
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.words)) { misses++; await sleep(1_000); continue; }
      if (saved >= target) break;
      appendFileSync(out, JSON.stringify({ ...data, at: Date.now() }) + "\n");
      saved++;
      tokensIn += data.usage?.input ?? 0;
      tokensOut += data.usage?.output ?? 0;
      if (saved % 50 === 0) {
        console.log(`PROGRESS ${mood} ${saved}/${target} saved, ${misses} misses, ${minutes()} min, about $${cost()}`);
      }
    } catch {
      misses++;
      await sleep(3_000);
    }
    if (misses > target) {
      console.log(`FAILED too many misses (${misses})`);
      process.exit(1);
    }
  }
}

await Promise.all([worker(), worker()]);
console.log(`DONE ${mood} ${saved} saved, ${misses} misses, ${minutes()} min, about $${cost()}`);

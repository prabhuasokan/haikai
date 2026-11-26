// Collects haiku for the Compose library by calling the deployed composer.
// Usage: node scripts/collect-haiku.mjs <count> <out.jsonl> [site]
//   Appends one compose response per line until <count> new ones are saved,
//   two requests at a time, backing off when the server says to slow down.
//   Each call spends API credit on the site's Claude key.
import { appendFileSync } from "node:fs";

const [count, out, site = "https://haikai-livid.vercel.app"] = process.argv.slice(2);
const target = Number(count);
if (!target || !out) throw new Error("usage: collect-haiku.mjs <count> <out.jsonl> [site]");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let saved = 0, misses = 0, tokensIn = 0, tokensOut = 0;
const started = Date.now();
const minutes = () => Math.round((Date.now() - started) / 60000);
const cost = () => ((tokensIn * 4 + tokensOut * 20) / 1e6).toFixed(2);

async function worker() {
  while (saved < target) {
    try {
      const response = await fetch(`${site}/api/compose`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
        signal: AbortSignal.timeout(70_000),
      });
      if (response.status === 429) { await sleep(6_000); continue; }
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.words)) { misses++; await sleep(1_000); continue; }
      if (saved >= target) break;
      appendFileSync(out, JSON.stringify(data) + "\n");
      saved++;
      tokensIn += data.usage?.input ?? 0;
      tokensOut += data.usage?.output ?? 0;
      if (saved % 50 === 0) {
        console.log(`PROGRESS ${saved}/${target} saved, ${misses} misses, ${minutes()} min, about $${cost()}`);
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
console.log(`DONE ${saved} saved, ${misses} misses, ${minutes()} min, about $${cost()}`);

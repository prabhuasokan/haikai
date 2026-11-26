// Verifies every prewritten haiku: exact 5-7-5, real cube words, one word per cube.
// Usage: node scripts/check-library.mjs
import { LIBRARY, planFor } from "../src/library.js";

const bad = LIBRARY.map((haiku, i) => ({ i, haiku, ok: planFor(haiku) !== null })).filter((entry) => !entry.ok);
for (const { i, haiku } of bad) console.error(`#${i + 1} does not fit the cubes: ${haiku.map((l) => l.join(" ")).join(" / ")}`);
const texts = LIBRARY.map((haiku) => haiku.flat().join(" "));
const duplicates = texts.length - new Set(texts).size;
if (duplicates) console.error(`${duplicates} duplicate haiku`);
console.log(`${LIBRARY.length} haiku checked, ${bad.length} bad, ${duplicates} duplicates`);
process.exit(bad.length || duplicates ? 1 : 0);

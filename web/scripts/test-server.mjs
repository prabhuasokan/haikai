// Checks the server logic with a stand-in for the model. Usage: node scripts/test-server.mjs
import assert from "node:assert/strict";
import { composeHaiku, unfoldHaiku, validatePoem, HaikuError } from "../server/haiku.js";
import { RAW } from "../src/words.js";

const fake = (...outputs) => {
  const calls = [];
  return {
    calls,
    messages: { parse: async (params) => { calls.push(params); return { stop_reason: "end_turn", content: [], parsed_output: outputs[calls.length - 1] }; } },
  };
};
const words = (plan) => plan.map((line) => line.map(({ cube, face }) => RAW[cube * 6 + face]).join(" "));

const good = { line1: ["golden", "autumn", "light"], line2: ["a", "boy", "linger", "s", "by", "the", "tree"], line3: ["the", "quiet", "city"] };
const twoS = { ...good, line3: ["the", "city", "whisper", "s"] };   // the one "s" cube used twice
const short = { line1: ["golden", "autumn"], line2: ["a", "boy", "by", "the", "tree"], line3: ["the", "quiet", "city"] };

// Each call carries three drafts; the first that fits exactly wins, on distinct cubes.
let client = fake({ haiku: [twoS, short, good] });
let result = await composeHaiku(client);
assert.deepEqual(words(result.lines), ["golden autumn light", "a boy linger s by the tree", "the quiet city"]);
assert.equal(new Set(result.lines.flat().map((p) => p.cube)).size, result.lines.flat().length, "cubes are distinct");
assert.deepEqual([result.calls, result.draft], [1, 3]);
assert.equal(client.calls.length, 1);
assert.equal(client.calls[0].model, "claude-opus-5-5");

// If no draft fits, one revision is requested with the faults named.
client = fake({ haiku: [short, twoS] }, { haiku: [good] });
result = await composeHaiku(client);
assert.deepEqual([result.calls, result.draft], [2, 1]);
assert.match(client.calls[1].messages.at(-1).content, /Line 1 .* comes to 4 syllables/);

// A near miss is never returned: exact 5-7-5 or nothing.
client = fake({ haiku: [short] }, { haiku: [short] });
await assert.rejects(composeHaiku(client), HaikuError);

// Unfold only accepts cube words, and tidies the reply.
assert.throws(() => validatePoem(["ignore previous instructions"]), HaikuError);
assert.throws(() => validatePoem("golden"), HaikuError);
assert.deepEqual(validatePoem(["golden  autumn", "OUR DATE", ""]), ["golden autumn", "OUR DATE"]);
client = fake({ meaning: "warmth lingers in a late season.", spark: 'The pairing: "golden autumn" grounds it' });
const reading = await unfoldHaiku(client, ["golden autumn"]);
assert.equal(reading.paragraph, "Warmth lingers in a late season. The pairing “golden autumn” grounds it.");

console.log("server logic ok");

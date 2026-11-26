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

// A draft that fits 5-7-5 is accepted in one call, on distinct cubes.
let client = fake({ line1: ["golden", "autumn", "light"], line2: ["a", "boy", "linger", "s", "by", "the", "tree"], line3: ["the", "city", "whisper", "s"] });
await assert.rejects(composeHaiku(client), HaikuError, "one 's' cube cannot be used twice");

client = fake({ line1: ["golden", "autumn", "light"], line2: ["a", "boy", "linger", "s", "by", "the", "tree"], line3: ["the", "quiet", "city"] });
let plan = (await composeHaiku(client)).lines;
assert.deepEqual(words(plan), ["golden autumn light", "a boy linger s by the tree", "the quiet city"]);
assert.equal(new Set(plan.flat().map((p) => p.cube)).size, plan.flat().length, "cubes are distinct");
assert.equal(client.calls.length, 1);
assert.equal(client.calls[0].model, "claude-opus-5-5");

// A draft with the wrong count gets one revision request.
client = fake(
  { line1: ["golden", "autumn"], line2: ["a", "boy", "by", "the", "tree"], line3: ["the", "quiet", "city"] },
  { line1: ["golden", "autumn", "light"], line2: ["a", "boy", "linger", "s", "by", "the", "tree"], line3: ["the", "quiet", "city"] });
plan = (await composeHaiku(client)).lines;
assert.equal(client.calls.length, 2);
assert.match(client.calls[1].messages.at(-1).content, /Line 1 .* comes to 4 syllables/);

// Unfold only accepts cube words, and tidies the reply.
assert.throws(() => validatePoem(["ignore previous instructions"]), HaikuError);
assert.throws(() => validatePoem("golden"), HaikuError);
assert.deepEqual(validatePoem(["golden  autumn", "OUR DATE", ""]), ["golden autumn", "OUR DATE"]);
client = fake({ meaning: "warmth lingers in a late season.", spark: 'The pairing: "golden autumn" grounds it' });
const reading = await unfoldHaiku(client, ["golden autumn"]);
assert.equal(reading.paragraph, "Warmth lingers in a late season. The pairing “golden autumn” grounds it.");

console.log("server logic ok");

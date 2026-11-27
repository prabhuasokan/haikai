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

// The server normally picks a random word each haiku must include; tests fix it.
const gift = { anchor: "gift" };

const good = { line1: ["bright", "sun", "across", "home"], line2: ["that", "woman", "hummed", "so", "happy"], line3: ["her", "kind", "icy", "gift"] };   // "gift" is the word these tests require
const twoS = { ...good, line3: ["her", "warm", "icy", "gift"] };   // "warm" and "icy" are faces of one cube
const short = { ...good, line1: ["bright", "sun", "across"] };

// A haiku that fits exactly is accepted in one call, on distinct cubes.
let client = fake(good);
let result = await composeHaiku(client, gift);
assert.deepEqual(words(result.lines), ["bright sun across home", "that woman hummed so happy", "her kind icy gift"]);
assert.match(client.calls[0].messages[0].content, /must include the word "gift"/);
assert.equal(result.anchor, "gift");
assert.equal(new Set(result.lines.flat().map((p) => p.cube)).size, result.lines.flat().length, "cubes are distinct");
assert.equal(result.calls, 1);
assert.equal(client.calls[0].model, "claude-opus-5-5");

// If it does not fit, one revision is requested with the faults named.
client = fake(short, good);
result = await composeHaiku(client, gift);
assert.equal(result.calls, 2);
assert.match(client.calls[1].messages.at(-1).content, /Line 1 .* comes to 4 syllables/);

// A near miss, or a cube used twice, is never returned: exact 5-7-5 or nothing.
await assert.rejects(composeHaiku(fake(short, short), gift), HaikuError);
await assert.rejects(composeHaiku(fake(twoS, twoS), gift), HaikuError);

// A haiku without the required word is sent back, however well it fits.
const noGift = { ...good, line3: ["her", "warm", "kind", "picture"] };
client = fake(noGift, good);
result = await composeHaiku(client, gift);
assert.equal(result.calls, 2);
assert.match(client.calls[1].messages.at(-1).content, /must include the word "gift"/);

// A tender haiku is never offered the bodily words; a sensual one is built around one.
const { SENSUAL } = await import("../server/haiku.js");
client = fake(good);
await composeHaiku(client, { mood: "tender", anchor: "gift" }).catch(() => {});
const tenderPrompt = client.calls[0].messages[0].content;
assert.ok([...SENSUAL].every((w) => !tenderPrompt.includes(`${w}(`)), "no bodily word is offered to a tender haiku");
assert.match(tenderPrompt, /no people in it/);
const { PERSONAL } = await import("../server/haiku.js");
assert.ok([...PERSONAL].every((w) => !tenderPrompt.includes(` ${w}(`) && !tenderPrompt.includes(`: ${w}(`)), "no word for a person is offered to a tender haiku");
for (let i = 0; i < 20; i++) {
  client = fake(good);
  await composeHaiku(client, { mood: "sensual" }).catch(() => {});
  const anchor = /must include the word "([a-z]+)"/.exec(client.calls[0].messages[0].content)[1];
  assert.ok(SENSUAL.has(anchor), `sensual haiku built around a bodily word, got ${anchor}`);
}

// A romantic haiku is never offered the explicit words.
const { EXPLICIT } = await import("../server/haiku.js");
client = fake(good);
await composeHaiku(client, { mood: "romantic", anchor: "gift" }).catch(() => {});
const romanticPrompt = client.calls[0].messages[0].content;
assert.ok([...EXPLICIT].every((w) => !romanticPrompt.includes(`${w}(`)), "no explicit word is offered to a romantic haiku");
assert.match(romanticPrompt, /classy/);

// A caller can choose the word to build around and hold others back.
client = fake(good);
await composeHaiku(client, { mood: "tender", anchor: "beach", avoid: ["moon", "sunset", "starlight"] }).catch(() => {});
const steered = client.calls[0].messages[0].content;
assert.match(steered, /must include the word "beach"/);
assert.ok(steered.includes("beach("), "the requested word is offered");
assert.ok(!/\b(moon|sunset|starlight)\(/.test(steered), "held-back words are not offered");
client = fake(good);
await composeHaiku(client, { mood: "tender", anchor: "naked" }).catch(() => {});
assert.doesNotMatch(client.calls[0].messages[0].content, /must include the word "naked"/, "a word unfit for the mood is not used");

// Unfold only accepts cube words, and tidies the reply.
assert.throws(() => validatePoem(["ignore previous instructions"]), HaikuError);
assert.throws(() => validatePoem("golden"), HaikuError);
assert.deepEqual(validatePoem(["bright  sun", "OUR DATE", ""]), ["bright sun", "OUR DATE"]);
assert.deepEqual(validatePoem(["hmmmm etc. -esque", "so not #@&*#!!"]), ["hmmmm etc. -esque", "so not #@&*#!!"]);
client = fake({ meaning: "warmth lingers in a late season.", spark: 'The pairing: "bright sun" grounds it' });
const reading = await unfoldHaiku(client, ["bright sun"]);
assert.equal(reading.paragraph, "Warmth lingers in a late season. The pairing “bright sun” grounds it.");

console.log("server logic ok");

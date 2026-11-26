// Prewritten haiku for Compose. Each was written by Claude from the cube words
// and checked to be an exact 5-7-5 that uses every cube at most once, so
// Compose can show one instantly, with no server call.
//
// One haiku per entry: three lines, each a list of cube words in order.
// `node scripts/check-library.mjs` verifies every entry against the word list.
import { FACES_PER_CUBE, RAW, syllables } from "./words.js";

export const TARGETS = [5, 7, 5];

export const LIBRARY = [
  // Interim entries, written by hand from the first 21 real cubes only, so they
  // stay valid when the second layer of cubes replaces the placeholders.
  [["nocturnal", "music"], ["a", "boy", "dreamed", "of", "her", "bold", "tongue"], ["damp", "light", "all", "around"]],
  [["my", "love", "takes", "a", "stroll"], ["icy", "heat", "before", "sweet", "home"], ["strong", "lips", "happy", "light"]],
  [["bright", "sun", "across", "home"], ["that", "woman", "hummed", "so", "happy"], ["her", "warm", "kind", "picture"]],
];

/** Every cube face that carries each word. */
const FACES_BY_WORD = new Map();
RAW.forEach((text, index) => {
  const word = text.toLowerCase();
  if (!word) return;
  if (!FACES_BY_WORD.has(word)) FACES_BY_WORD.set(word, []);
  FACES_BY_WORD.get(word).push({ cube: Math.floor(index / FACES_PER_CUBE), face: index % FACES_PER_CUBE });
});

/**
 * Turns a haiku's words into cube faces, each word on a different cube.
 * @returns {{cube:number, face:number}[][] | null} null if it is not an exact
 *   5-7-5 or the cubes cannot supply it.
 */
export function planFor(haiku) {
  if (haiku.length !== 3) return null;
  for (const [i, line] of haiku.entries()) {
    if (line.reduce((sum, word) => sum + syllables(word), 0) !== TARGETS[i]) return null;
    if (line.length > TARGETS[i]) return null;
  }
  const words = haiku.flat();
  const chosen = [];
  const used = new Set();
  const assign = (index) => {
    if (index === words.length) return true;
    for (const option of FACES_BY_WORD.get(words[index]) ?? []) {
      if (used.has(option.cube)) continue;
      used.add(option.cube);
      chosen.push(option);
      if (assign(index + 1)) return true;
      chosen.pop();
      used.delete(option.cube);
    }
    return false;
  };
  if (!assign(0)) return null;
  let cursor = 0;
  return haiku.map((line) => line.map(() => chosen[cursor++]));
}

let lastIndex = -1;

/** A random library haiku as cube faces, never the same one twice in a row. */
export function nextFromLibrary() {
  if (LIBRARY.length === 0) return null;
  for (let tries = 0; tries < 20; tries++) {
    const index = Math.floor(Math.random() * LIBRARY.length);
    if (index === lastIndex && LIBRARY.length > 1) continue;
    const plan = planFor(LIBRARY[index]);
    if (plan) {
      lastIndex = index;
      return plan;
    }
  }
  return null;
}

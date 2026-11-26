// Rule-based haiku composer for the browser: picks words by rough grammatical
// role so that three lines land on 5, 7 and 5 syllables, one face per cube.
import { FACES_PER_CUBE, isPrompt, syllables } from "./words.js";

export const TARGETS = [5, 7, 5];

const FUNCTION_WORDS = {};
for (const w of ["the", "a", "my", "your", "our", "any", "every", "this", "that"]) FUNCTION_WORDS[w] = "determiner";
for (const w of ["of", "to", "in", "on", "at", "with", "from", "under", "into", "through", "by",
  "over", "between", "without", "like", "for", "until"]) FUNCTION_WORDS[w] = "preposition";
for (const w of ["you", "me", "we", "us", "i", "her", "him", "they", "it", "who"]) FUNCTION_WORDS[w] = "pronoun";
for (const w of ["and", "but", "so", "if", "when", "as", "or"]) FUNCTION_WORDS[w] = "conjunction";

const ADVERBS = new Set(["never", "always", "tonight", "again", "forever", "still", "almost",
  "softly", "slowly", "soon", "once", "now", "then", "here", "there", "tomorrow", "yesterday", "maybe"]);

// The placeholder list is laid out in columns: nouns second, verbs third,
// describing words fifth. Real words will need their own tags.
const COLUMN_KINDS = [null, "noun", "verb", null, "adjective", null];

function kindOf(word, column) {
  if (FUNCTION_WORDS[word]) return FUNCTION_WORDS[word];
  if (ADVERBS.has(word)) return "adverb";
  return COLUMN_KINDS[column] ?? null;
}

const SHORT_TEMPLATES = [
  ["adjective", "noun", "verb"],
  ["determiner", "adjective", "noun"],
  ["noun", "preposition", "determiner", "noun"],
  ["adjective", "adjective", "noun"],
  ["verb", "determiner", "noun"],
  ["pronoun", "verb", "adverb"],
];
const LONG_TEMPLATES = [
  ["determiner", "adjective", "noun", "verb", "adverb"],
  ["noun", "verb", "preposition", "determiner", "noun"],
  ["pronoun", "verb", "determiner", "adjective", "noun"],
  ["adjective", "noun", "conjunction", "adjective", "noun"],
  ["determiner", "noun", "verb", "preposition", "determiner", "noun"],
];

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/**
 * @param {string[][]} inventory inventory[cube][face] is the printed text.
 * @returns {{cube:number, face:number}[][]} three lines of picks.
 */
export function compose(inventory) {
  const all = [];
  inventory.forEach((faces, cube) => {
    faces.forEach((text, face) => {
      const isWord = /^[A-Za-z]+$/.test(text);
      const isFragment = (text.length === 1 && !["a", "i"].includes(text.toLowerCase())) || ["ly", "s"].includes(text);
      if (!isWord || isPrompt(text) || isFragment) return;
      const word = text.toLowerCase();
      all.push({ word, cube, face, syllables: syllables(text), kind: kindOf(word, face % FACES_PER_CUBE) });
    });
  });

  const byKind = {};
  for (const c of all) (byKind[c.kind] ??= []).push(c);

  const used = new Set();
  const lines = [];
  for (const target of TARGETS) {
    const templates = target === 7 ? LONG_TEMPLATES : SHORT_TEMPLATES;
    let line = null;
    for (let tries = 0; tries < 600 && !line; tries++) {
      const attempt = [];
      const cubes = new Set(used);
      for (const kind of pick(templates)) {
        const options = (byKind[kind] ?? []).filter((c) => !cubes.has(c.cube));
        if (!options.length) break;
        const choice = pick(options);
        attempt.push(choice);
        cubes.add(choice.cube);
      }
      const total = attempt.reduce((sum, c) => sum + c.syllables, 0);
      if (total === target && attempt.length >= 3) line = attempt;
    }
    // Last resort: any words that add up exactly.
    for (let tries = 0; tries < 300 && !line; tries++) {
      const attempt = [];
      let remaining = target;
      for (const c of [...all].sort(() => Math.random() - 0.5)) {
        if (remaining <= 0 || attempt.length >= target) break;
        if (c.syllables > remaining || used.has(c.cube) || attempt.some((l) => l.cube === c.cube)) continue;
        attempt.push(c);
        remaining -= c.syllables;
      }
      if (remaining === 0) line = attempt;
    }
    line ??= [];
    line.forEach((c) => used.add(c.cube));
    lines.push(line.map(({ cube, face }) => ({ cube, face })));
  }
  return lines;
}

// Rule-based haiku composer for the browser: picks words by rough grammatical
// role so that three lines land on 5, 7 and 5 syllables, one face per cube.
import { FACES_PER_CUBE, isAddedFace, isPrompt, syllables } from "./words.js";

export const TARGETS = [5, 7, 5];

const FUNCTION_WORDS = {};
for (const w of ["the", "a", "my", "your", "our", "any", "every", "this", "that"]) FUNCTION_WORDS[w] = "determiner";
for (const w of ["of", "to", "in", "on", "at", "with", "from", "under", "into", "through", "by",
  "over", "between", "without", "like", "for", "until"]) FUNCTION_WORDS[w] = "preposition";
for (const w of ["you", "me", "we", "us", "i", "her", "him", "they", "it", "who"]) FUNCTION_WORDS[w] = "pronoun";
for (const w of ["and", "but", "so", "if", "when", "as", "or"]) FUNCTION_WORDS[w] = "conjunction";

const ADVERBS = new Set(["never", "always", "tonight", "again", "forever", "still", "almost",
  "softly", "slowly", "soon", "once", "now", "then", "here", "there", "tomorrow", "yesterday", "maybe"]);

// Rough roles for the cube words. Words not listed are left out of the
// fallback composer.
const LEXICON = {};
for (const w of ["couple", "vacation", "stroll", "care", "beauty", "space", "picture", "light", "man", "woman",
  "boy", "girl", "lips", "surprise", "curve", "heat", "sun", "tongue", "comfort", "match", "love", "music",
  "home", "room", "finger", "spirit", "drink", "poem", "position", "thing", "crush", "moon", "skin", "pain",
  "hair", "clothes", "heart", "dress", "wine", "sheets", "breakfast", "fling", "gaze", "aroma", "dinner",
  "passion", "ache", "affair", "flame", "chocolate", "partner", "spark", "promise", "taste", "longing",
  "senses", "gift"]) LEXICON[w] = "noun";
for (const w of ["soars", "pretend", "sees", "looks", "takes", "desires", "turn", "ravish", "shouted", "hummed",
  "dreamed", "held", "have", "hurt", "tease", "sings", "caresses", "slip", "went", "spent", "wants", "explore",
  "enter", "join", "holds", "stay", "please", "ruffle", "shines"]) LEXICON[w] = "verb";
for (const w of ["damp", "happy", "giving", "naked", "floral", "bold", "strong", "hard", "bright", "sweaty",
  "sweet", "bitter", "kind", "nocturnal", "tasty", "knowing", "warm", "full", "dreamy", "icy", "cute", "ready",
  "free", "fleeting", "excited", "tired", "yearning", "glistening", "edible", "open", "able", "soft",
  "delicious", "near", "lazy", "electric", "wise", "dark", "lithe", "untried", "needed", "burning", "touching",
  "waiting", "resting"]) LEXICON[w] = "adjective";
for (const w of ["up", "down", "around", "along", "here", "there", "so"]) LEXICON[w] = "adverb";
for (const w of ["across", "before", "after"]) LEXICON[w] = "preposition";
for (const w of ["his", "those", "all", "its"]) LEXICON[w] = "determiner";
for (const w of ["she", "he"]) LEXICON[w] = "pronoun";
// Third layer.
for (const w of ["chest", "eyes", "arms", "legs", "face", "liquid", "head", "air", "walk", "flower",
  "relationship", "groom", "beach", "starlight", "problem", "soul", "difference", "routine", "glance", "bed",
  "movie", "choice", "smile", "point", "pillow", "human", "places", "humor", "sunset", "bond", "kisses",
  "beloved", "sibling", "lover", "parent", "friend", "song"]) LEXICON[w] = "noun";
for (const w of ["forgive", "accept", "stare", "go", "squeeze", "return", "shake", "ran"]) LEXICON[w] = "verb";
for (const w of ["content", "firm", "favorite", "silky", "last", "next", "neat", "messy", "patient", "dear",
  "breathless", "crazy", "moist", "right", "left", "erotic", "radiant", "expecting", "tempting", "playful",
  "alternate", "sensitive"]) LEXICON[w] = "adjective";
for (const w of ["truly", "powerfully", "finally", "achingly", "quietly", "never", "also", "too"]) LEXICON[w] = "adverb";
for (const w of ["an", "one", "many"]) LEXICON[w] = "determiner";
for (const w of ["behind", "inside", "through"]) LEXICON[w] = "preposition";
// The words added to the sixth faces.
for (const w of ["violet", "serendipity", "gravity", "shadow", "autumn", "honey", "ember", "winter", "garden",
  "whisper", "tide", "velvet", "midnight", "dusk", "smoke", "bloom", "fever", "hush", "echo", "rain", "salt",
  "summer", "hour", "river", "orbit", "mirage", "thunder", "secret", "eclipse", "ocean", "dawn", "snow", "mist",
  "petal"]) LEXICON[w] = "noun";
for (const w of ["wander", "forget", "surrender", "remember", "tremble", "linger", "unravel", "vanish", "devour",
  "swoon"]) LEXICON[w] = "verb";
for (const w of ["infinite", "wild", "reckless", "stolen", "tender", "slow"]) LEXICON[w] = "adjective";
for (const w of ["always", "almost", "tonight", "again", "still"]) LEXICON[w] = "adverb";
for (const w of ["from"]) LEXICON[w] = "preposition";
for (const w of ["and", "when", "where"]) LEXICON[w] = "conjunction";

function kindOf(word) {
  return LEXICON[word] ?? FUNCTION_WORDS[word] ?? (ADVERBS.has(word) ? "adverb" : null);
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
      if (isAddedFace(cube * FACES_PER_CUBE + face)) return;   // only the set's own words
      const isWord = /^[A-Za-z]+$/.test(text);
      const isFragment = (text.length === 1 && !["a", "i"].includes(text.toLowerCase())) || ["ly", "s"].includes(text);
      if (!isWord || isPrompt(text) || isFragment) return;
      const word = text.toLowerCase();
      all.push({ word, cube, face, syllables: syllables(text), kind: kindOf(word) });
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

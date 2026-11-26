// Word list: six faces per cube, one cube per row.
// Keep in step with ios/Sources/Words.swift.
export const FACES_PER_CUBE = 6;

export const RAW = [
  // The real set. Word cubes carry five words and one blank face.
  // Cubes 1-21: the first layer.
  "up", "down", "around", "across", "along", "",
  "damp", "happy", "giving", "naked", "floral", "",
  "couple", "soars", "vacation", "stroll", "pretend", "",
  "care", "beauty", "space", "picture", "light", "",
  "to", "for", "before", "after", "so", "",
  "man", "woman", "boy", "girl", "lips", "",
  "our", "all", "any", "it", "they", "",
  "bold", "strong", "hard", "bright", "sweaty", "",
  "sweet", "bitter", "kind", "nocturnal", "tasty", "",
  "this", "that", "those", "a", "the", "",
  "surprise", "curve", "heat", "sun", "tongue", "",
  "etc.", "so not", "-esque", "hmmmm", "#@&*#!!", "",
  "knowing", "sees", "looks", "takes", "desires", "",
  "my", "our", "your", "her", "his", "",
  "of", "lots", "as", "for", "to", "",
  "comfort", "must", "turn", "match", "ravish", "",
  "love", "shouted", "hummed", "dreamed", "held", "",
  "A MEMORY ABOUT", "A PLAN FOR", "A THOUGHT ABOUT", "A REQUEST FOR", "A REFLECTION ON", "AN APOLOGY ABOUT",
  "warm", "full", "dreamy", "full", "icy", "",
  "music", "home", "room", "here", "there", "",
  "ROMANCE", "MY LOVE", "THAT NIGHT", "THIS WEEKEND", "OUR DATE", "OUR LIFE",
  // Cubes 22-42: the second layer.
  "finger", "spirit", "drink", "poem", "position", "",
  "cute", "thing", "ready", "free", "fleeting", "",
  "excited", "have", "tired", "hurt", "crush", "",
  "moon", "skin", "pain", "hair", "clothes", "",
  "heart", "dress", "wine", "tease", "sheets", "",
  "yearning", "sings", "caresses", "slip", "went", "",
  "us", "me", "she", "he", "my", "",
  "breakfast", "fling", "gaze", "spent", "aroma", "",
  "glistening", "edible", "open", "able", "soft", "",
  "delicious", "near", "lazy", "electric", "wise", "",
  "dinner", "dark", "lithe", "untried", "passion", "",
  "needed", "burning", "wants", "touching", "being", "",
  "explore", "enter", "waiting", "join", "holds", "",
  "ache", "affair", "flame", "chocolate", "partner", "",
  "spark", "stay", "please", "ruffle", "promise", "",
  "resting", "taste", "longing", "spanking", "senses", "",
  "between", "under", "over", "on", "in", "",
  "she", "our", "he", "her", "his", "",
  "we", "we", "we", "I", "I", "",
  "me", "its", "you", "which", "I", "",
  "into", "for", "with", "shines", "gift", "",
  // Cubes 43-63: the third layer.
  "chest", "eyes", "arms", "legs", "face", "",
  "content", "liquid", "firm", "favorite", "silky", "",
  "last", "next", "with", "behind", "inside", "",
  "head", "forgive", "air", "accept", "walk", "",
  "neat", "stare", "messy", "patient", "dear", "",
  "flower", "relationship", "groom", "truly", "beach", "",
  "starlight", "problem", "soul", "difference", "breathless", "",
  "go", "squeeze", "routine", "glance", "return", "",
  "bed", "movie", "choice", "smile", "point", "",
  "pillow", "human", "places", "humor", "sunset", "",
  "never", "no", "if", "through", "but", "",
  "shake", "bond", "ran", "kisses", "beloved", "",
  "crazy", "moist", "right", "right", "left", "",
  "erotic", "radiant", "expecting", "tempting", "playful", "",
  "a", "an", "the", "one", "any", "",
  "the", "one", "many", "a", "that", "",
  "not", "also", "to", "too", "every", "",
  "your", "my", "or", "our", "alternate", "",
  "you", "who", "I", "it’s", "what", "",
  "powerfully", "finally", "achingly", "sensitive", "quietly", "",
  "sibling", "lover", "parent", "friend", "song", "",
];

/** Prompt faces ("OUR DATE") are printed in red capitals. */
export function isPrompt(text) {
  return text.length > 1 && text === text.toUpperCase() && /[A-Z]/.test(text);
}

/** Faces for `count` cubes; short lists are padded with blanks. */
export function cubeFaces(count) {
  const cubes = [];
  for (let c = 0; c < count; c++) {
    const faces = [];
    for (let f = 0; f < FACES_PER_CUBE; f++) faces.push(RAW[c * FACES_PER_CUBE + f] ?? "");
    cubes.push(faces);
  }
  return cubes;
}

const SYLLABLE_OVERRIDES = {
  "#@&*#!!": 2, "": 0, s: 0, ly: 1, fire: 1, hour: 1, quiet: 2, every: 2,
  beautiful: 3, ocean: 2, piano: 3, naked: 2, crooked: 2, forever: 3, love: 1,
  come: 1, taste: 1, wave: 1, chase: 1, leave: 1, pale: 1, late: 1, wake: 1,
  smile: 1, more: 1, here: 1, there: 1, true: 1, blue: 1, ripe: 1, shine: 1,
  once: 1, breathe: 1, dance: 1, strange: 1, surprise: 2, picture: 2,
  together: 3, gentle: 2, tremble: 2, electric: 3, honest: 2, lonely: 2,
  maybe: 2, home: 1, wine: 1, eyes: 1, dreamed: 1, shoes: 1, apologies: 4,
  ode: 1, like: 1, are: 1, little: 2, yesterday: 3, tomorrow: 3, request: 2,
  date: 1,
  tongue: 1, "etc.": 4, "-esque": 1, hmmmm: 1,
  poem: 2, being: 2, chocolate: 2, radiant: 3, quietly: 3,
};

export function syllables(text) {
  const key = text.toLowerCase();
  if (key in SYLLABLE_OVERRIDES) return SYLLABLE_OVERRIDES[key];
  const parts = key.split(" ").filter(Boolean);
  if (parts.length > 1) return parts.reduce((sum, part) => sum + syllables(part), 0);

  let count = 0;
  let previousWasVowel = false;
  for (const ch of key) {
    const isVowel = "aeiouy".includes(ch);
    if (isVowel && !previousWasVowel) count++;
    previousWasVowel = isVowel;
  }
  // A final "e" is usually silent, but not after another vowel ("coffee").
  const silentE = key.endsWith("e") && !key.endsWith("le") && !"aeiouy".includes(key.at(-2));
  if (silentE && count > 1) count--;
  // "hummed" and "takes" keep their e silent; "shouted" and "kisses" do not.
  const silentEd = key.endsWith("ed") && !"tdaeiouy".includes(key.at(-3));
  const silentEs = key.endsWith("es") && !"sxzcg".includes(key.at(-3)) && !key.endsWith("shes") && !key.endsWith("ches");
  if ((silentEd || silentEs) && count > 1) count--;
  return Math.max(count, /[a-z]/.test(key) ? 1 : 0);
}

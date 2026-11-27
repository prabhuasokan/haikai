// Word list: six faces per cube, one cube per row.
// Keep in step with ios/Sources/Words.swift.
export const FACES_PER_CUBE = 6;

export const RAW = [
  // The physical set carries five words and a blank face on each word cube. Here
  // the sixth face of every word cube is filled with a word of our own choosing.
  // Cubes 1-21: the first layer.
  "up", "down", "around", "across", "along", "wander",
  "damp", "happy", "giving", "naked", "floral", "violet",
  "couple", "soars", "vacation", "stroll", "pretend", "serendipity",
  "care", "beauty", "space", "picture", "light", "gravity",
  "to", "for", "before", "after", "so", "and",
  "man", "woman", "boy", "girl", "lips", "shadow",
  "our", "all", "any", "it", "they", "always",
  "bold", "strong", "hard", "bright", "sweaty", "autumn",
  "sweet", "bitter", "kind", "nocturnal", "tasty", "honey",
  "this", "that", "those", "a", "the", "almost",
  "surprise", "curve", "heat", "sun", "tongue", "ember",
  "etc.", "so not", "-esque", "hmmmm", "#@&*#!!", "swoon",
  "knowing", "sees", "looks", "takes", "desires", "forget",
  "my", "our", "your", "her", "his", "tonight",
  "of", "lots", "as", "for", "to", "from",
  "comfort", "must", "turn", "match", "ravish", "surrender",
  "love", "shouted", "hummed", "dreamed", "held", "remember",
  "A MEMORY ABOUT", "A PLAN FOR", "A THOUGHT ABOUT", "A REQUEST FOR", "A REFLECTION ON", "AN APOLOGY ABOUT",
  "warm", "full", "dreamy", "full", "icy", "winter",
  "music", "home", "room", "here", "there", "garden",
  "ROMANCE", "MY LOVE", "THAT NIGHT", "THIS WEEKEND", "OUR DATE", "OUR LIFE",
  // Cubes 22-42: the second layer.
  "finger", "spirit", "drink", "poem", "position", "whisper",
  "cute", "thing", "ready", "free", "fleeting", "infinite",
  "excited", "have", "tired", "hurt", "crush", "tremble",
  "moon", "skin", "pain", "hair", "clothes", "tide",
  "heart", "dress", "wine", "tease", "sheets", "velvet",
  "yearning", "sings", "caresses", "slip", "went", "linger",
  "us", "me", "she", "he", "my", "again",
  "breakfast", "fling", "gaze", "spent", "aroma", "midnight",
  "glistening", "edible", "open", "able", "soft", "wild",
  "delicious", "near", "lazy", "electric", "wise", "reckless",
  "dinner", "dark", "lithe", "untried", "passion", "dusk",
  "needed", "burning", "wants", "touching", "being", "stolen",
  "explore", "enter", "waiting", "join", "holds", "unravel",
  "ache", "affair", "flame", "chocolate", "partner", "smoke",
  "spark", "stay", "please", "ruffle", "promise", "bloom",
  "resting", "taste", "longing", "spanking", "senses", "fever",
  "between", "under", "over", "on", "in", "where",
  "she", "our", "he", "her", "his", "still",
  "we", "we", "we", "I", "I", "hush",
  "me", "its", "you", "which", "I", "echo",
  "into", "for", "with", "shines", "gift", "rain",
  // Cubes 43-63: the third layer.
  "chest", "eyes", "arms", "legs", "face", "salt",
  "content", "liquid", "firm", "favorite", "silky", "summer",
  "last", "next", "with", "behind", "inside", "hour",
  "head", "forgive", "air", "accept", "walk", "river",
  "neat", "stare", "messy", "patient", "dear", "tender",
  "flower", "relationship", "groom", "truly", "beach", "vanish",
  "starlight", "problem", "soul", "difference", "breathless", "orbit",
  "go", "squeeze", "routine", "glance", "return", "devour",
  "bed", "movie", "choice", "smile", "point", "mirage",
  "pillow", "human", "places", "humor", "sunset", "thunder",
  "never", "no", "if", "through", "but", "when",
  "shake", "bond", "ran", "kisses", "beloved", "secret",
  "crazy", "moist", "right", "right", "left", "eclipse",
  "erotic", "radiant", "expecting", "tempting", "playful", "ocean",
  "a", "an", "the", "one", "any", "dawn",
  "the", "one", "many", "a", "that", "was",
  "not", "also", "to", "too", "every", "is",
  "your", "my", "or", "our", "alternate", "snow",
  "you", "who", "I", "it’s", "what", "mist",
  "powerfully", "finally", "achingly", "sensitive", "quietly", "petal",
  "sibling", "lover", "parent", "friend", "song", "slow",
];

// The sixth face of every word cube was blank in the physical set and carries a
// word we added. Those words can be hand-picked, but Compose never uses them:
// every composed haiku is made only from the set's own words.
const PROMPT_CUBES = new Set([17, 20]);   // the two red cubes, with six words of their own
/** Whether the face at RAW[index] carries one of our added words. */
export function isAddedFace(index) {
  return index % FACES_PER_CUBE === 5 && !PROMPT_CUBES.has(Math.floor(index / FACES_PER_CUBE));
}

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
  poem: 2, being: 2, chocolate: 2, radiant: 3, quietly: 3, violet: 3,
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

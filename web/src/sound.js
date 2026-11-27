// The sound of the cubes. Short recordings are played through the Web Audio API
// with small random changes in pitch, level and timing, so that sixty cubes do
// not sound like one sample fired sixty times.
//
// Files live in web/sounds/ and are listed in SOUNDS below. A sound with several
// takes picks one at random each time. Missing files are skipped quietly, so the
// app works before the recordings exist.

const SOUNDS = {
  land: ["land-1"],                       // one cube set down among others (cut from a Seedance film)
  lift: ["lift-1"],                       // one cube leaving the block
  refuse: ["refuse-1"],                   // a cube that will not fit
  shuffle: ["shuffle-1"],                 // the whole block stirred
  explode: ["explode-1", "explode-2"],    // the block bursting apart: a filmed take and an effect
  gather: ["gather-1"],                   // the cubes locking back together
};

const STORAGE_KEY = "haikai-muted";
let context = null;
let master = null;
let muted = false;
try { muted = localStorage.getItem(STORAGE_KEY) === "1"; } catch { /* private mode */ }

const buffers = new Map();   // file name -> AudioBuffer, or null if it could not be loaded
let loading = null;

async function load(name) {
  try {
    const response = await fetch(`sounds/${name}.mp3`);
    if (!response.ok) throw new Error(String(response.status));
    buffers.set(name, await context.decodeAudioData(await response.arrayBuffer()));
  } catch {
    buffers.set(name, null);
  }
}

/**
 * Browsers only allow sound after a touch or click. Call this from the first
 * one; it is safe to call on every one.
 */
export function unlock() {
  if (!context) {
    const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextClass) return;
    context = new AudioContextClass();
    master = context.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(context.destination);
    loading = Promise.all(Object.values(SOUNDS).flat().map(load));
  }
  if (context.state === "suspended") context.resume();
}

/**
 * Play one take of a sound.
 * @param {keyof typeof SOUNDS} kind
 * @param {{delay?: number, gain?: number, rate?: number, vary?: number, pan?: number}} [options]
 *   delay in seconds from now; vary is how far pitch and level may wander (0-1).
 */
export function play(kind, { delay = 0, gain = 1, rate = 1, vary = 0.12, pan = 0 } = {}) {
  if (!context || muted) return;
  const takes = (SOUNDS[kind] ?? []).map((name) => buffers.get(name)).filter(Boolean);
  if (takes.length === 0) return;

  const source = context.createBufferSource();
  source.buffer = takes[Math.floor(Math.random() * takes.length)];
  source.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);

  const level = context.createGain();
  level.gain.value = gain * (1 - Math.random() * vary * 1.5);

  let output = level;
  if (pan && context.createStereoPanner) {
    const panner = context.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    level.connect(panner);
    output = panner;
  }
  source.connect(level);
  output.connect(master);
  source.start(context.currentTime + Math.max(0, delay));
}

/** Several cubes arriving one after another: `count` landings spread over `spread` seconds. */
export function patter(count, { delay = 0, spread = 0.5, gain = 0.5 } = {}) {
  for (let i = 0; i < count; i++) {
    play("land", {
      delay: delay + Math.random() * spread,
      gain: gain * (0.5 + Math.random() * 0.5),
      vary: 0.25,
      pan: Math.random() * 1.2 - 0.6,
    });
  }
}

export function isMuted() { return muted; }

export function setMuted(value) {
  muted = Boolean(value);
  try { localStorage.setItem(STORAGE_KEY, muted ? "1" : "0"); } catch { /* private mode */ }
  if (master) master.gain.setTargetAtTime(muted ? 0 : 1, context.currentTime, 0.02);
}

/** Which sound kinds have at least one recording loaded. For tests and debugging. */
export async function available() {
  await loading;
  return Object.fromEntries(Object.entries(SOUNDS).map(([kind, names]) => [kind, names.filter((n) => buffers.get(n)).length]));
}

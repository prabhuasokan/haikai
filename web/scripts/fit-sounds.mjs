// Cuts the chosen recordings to the length of the animations they accompany and
// writes them to web/sounds/.
//
// Usage: node scripts/fit-sounds.mjs
//
// The animations are short: the block explodes in about 0.6 s, gathers in about
// 0.5 s and shuffles in about 0.9 s. The recordings ran two to four seconds, and
// in some the main event came late. Each is cut here so that its action starts
// with the motion and ends with it.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const AUDITION = fileURLToPath(new URL("../audition/", import.meta.url));
const OUT = fileURLToPath(new URL("../sounds/", import.meta.url));
mkdirSync(OUT, { recursive: true });

/** Loudness of a file in 10 ms steps, as RMS values between 0 and 1. */
function envelope(file) {
  const pcm = execFileSync("ffmpeg", ["-loglevel", "error", "-i", file, "-ac", "1", "-ar", "22050", "-f", "s16le", "-"], { maxBuffer: 1 << 28 });
  const step = 220;
  const out = [];
  for (let i = 0; i + step <= pcm.length / 2; i += step) {
    let sum = 0;
    for (let j = 0; j < step; j++) { const v = pcm.readInt16LE((i + j) * 2) / 32768; sum += v * v; }
    out.push(Math.sqrt(sum / step));
  }
  return out;
}

/** Start time of the `length`-second stretch holding the most sound. */
function densest(file, length) {
  const env = envelope(file).map((v) => v * v);
  const span = Math.round(length * 100);
  let best = 0, bestSum = -1, sum = 0;
  for (let i = 0; i < env.length; i++) {
    sum += env[i] - (i >= span ? env[i - span] : 0);
    if (i >= span - 1 && sum > bestSum) { bestSum = sum; best = i - span + 1; }
  }
  return best / 100;
}

/** Time of the first moment at least `fraction` as loud as the loudest, from `after` seconds on. */
function onset(file, fraction = 0.25, after = 0) {
  const env = envelope(file);
  const from = Math.round(after * 100);
  const max = Math.max(...env.slice(from));
  return (from + env.slice(from).findIndex((v) => v >= max * fraction)) / 100;
}

function cut(source, name, from, length, fadeOut) {
  const file = join(AUDITION, `${source}.mp3`);
  const start = Math.max(0, from - 0.006);   // a hair before the attack, so it is not clipped
  const stderr = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", `atrim=${start}:${start + length},volumedetect`, "-f", "null", "-"], { encoding: "utf8" }).stderr;
  const peak = Number(/max_volume: (-?[\d.]+) dB/.exec(stderr)?.[1] ?? -20);
  const gain = Math.min(24, -1.5 - peak);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", file, "-af",
    `atrim=${start}:${start + length},asetpts=PTS-STARTPTS,volume=${gain.toFixed(1)}dB,afade=t=in:st=0:d=0.004,afade=t=out:st=${(length - fadeOut).toFixed(3)}:d=${fadeOut}`,
    "-ac", "2", "-ar", "44100", "-b:a", "160k", join(OUT, `${name}.mp3`)]);
  console.log(`${name.padEnd(10)} from ${source.padEnd(18)} ${start.toFixed(2)}s to ${(start + length).toFixed(2)}s  (${length}s, fades over the last ${fadeOut}s, raised ${gain.toFixed(1)} dB)`);
}

const at = (source) => join(AUDITION, `${source}.mp3`);

// Shuffle, 0.9 s of motion: the busiest stretch of the stirring.
cut("shuffle-fx", "shuffle-1", densest(at("shuffle-fx"), 0.95), 0.95, 0.22);

// Explode, 0.6 s of motion: each take starts on its burst. In the effect take
// the burst only arrives after 1.8 s of stray ticks, which is what made it lag.
cut("explode-film", "explode-1", onset(at("explode-film")), 0.8, 0.3);
cut("explode-fx", "explode-2", onset(at("explode-fx"), 0.3), 0.6, 0.2);

// Gather, 0.5 s of motion: the one firm knock, played as the block closes.
cut("gather-fx", "gather-1", onset(at("gather-fx")), 0.3, 0.12);

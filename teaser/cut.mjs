// Turns the captured frames and sound cues into the finished teaser.
//
// Usage: node teaser/cut.mjs
//   Reads teaser/out/frames/ and teaser/out/cues.json (from film.mjs) and the
//   app's own sounds, and writes teaser/out/haikai-teaser.mp4: 1080x1920, 30 fps.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("./out/", import.meta.url));
const WEB = fileURLToPath(new URL("../web/", import.meta.url));
const { fps, seconds, stormStart, cues } = JSON.parse(readFileSync(join(OUT, "cues.json"), "utf8"));

// The same recordings the app plays.
const FILES = {
  land: join(WEB, "sounds/land-1.mp3"),
  lift: join(WEB, "sounds/lift-1.mp3"),
  explode: join(WEB, "sounds/explode-1.mp3"),
  storm: join(WEB, "sounds-src/storm.mp3"),
  bed: join(WEB, "sounds-src/bed.mp3"),
};

// Every sound to place: [file, start seconds, gain, playback rate].
const events = cues.map((c) => [FILES[c.sound], c.at + (c.delay ?? 0), c.gain ?? 1, c.rate ?? 1]);
// The rushing whirlwind peaks about 3.1 s into its recording; land that on the
// moment the camera is deepest in the storm.
events.push([FILES.storm, stormStart + 0.7, 1.1, 1]);

const inputs = [];
const filters = [];
events.forEach(([file, at, gain, rate], i) => {
  inputs.push("-i", file);
  // A small, natural spread in level and pitch, as the app does.
  const jitter = 1 + ((i * 7919) % 13 - 6) / 100;
  const r = rate * jitter;
  filters.push(`[${i + 1}:a]aresample=44100,asetrate=${Math.round(44100 * r)},aresample=44100,volume=${(gain * (2 - jitter)).toFixed(2)},adelay=${Math.round(at * 1000)}|${Math.round(at * 1000)}[e${i}]`);
});
// The ambient bed runs under everything, quiet at first, fading out at the end.
const bed = events.length + 1;   // input 0 is the frames
inputs.push("-i", FILES.bed);
filters.push(`[${bed}:a]aresample=44100,volume=0.42,afade=t=in:st=0:d=1.8,afade=t=out:st=${(seconds - 2.6).toFixed(2)}:d=2.4[bed]`);
filters.push(`${events.map((_, i) => `[e${i}]`).join("")}[bed]amix=inputs=${events.length + 1}:normalize=0,alimiter=limit=0.89,atrim=0:${seconds.toFixed(3)}[mix]`);

execFileSync("ffmpeg", [
  "-y", "-loglevel", "error",
  "-framerate", String(fps), "-pattern_type", "glob", "-i", join(OUT, "frames/*.jpg"),
  ...inputs,
  "-filter_complex", filters.join(";"),
  "-map", "0:v", "-map", "[mix]",
  "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p", "-profile:v", "high",
  "-c:a", "aac", "-b:a", "192k", "-ar", "44100",
  "-movflags", "+faststart", "-shortest",
  join(OUT, "haikai-teaser.mp4"),
], { stdio: "inherit" });
console.log(`wrote ${join(OUT, "haikai-teaser.mp4")} with ${events.length} sound events`);

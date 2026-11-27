// Turns raw generated sounds in web/sounds-src/ into clean candidates in
// web/audition/, and writes audition/index.html for listening to them.
//
// Usage: node scripts/prepare-sounds.mjs
//
// For each recording: the silence before the first sound is cut (a late sound
// feels laggy in the app), the level is raised so the loudest moment sits just
// under full scale, and the end fades out. Long recordings of single hits are
// also cut into their separate hits.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../sounds-src/", import.meta.url));
const OUT = fileURLToPath(new URL("../audition/", import.meta.url));
mkdirSync(OUT, { recursive: true });

/** Runs ffmpeg and returns what it printed about the audio. */
function probe(file, filter) {
  return spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", filter, "-f", "null", "-"], { encoding: "utf8" }).stderr;
}
const duration = (file) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }));
const peakOf = (file, from = 0, length = 0) =>
  Number(/max_volume: (-?[\d.]+) dB/.exec(probe(file, `${length ? `atrim=${from}:${from + length},` : ""}volumedetect`))?.[1] ?? -60);

/** The stretches of sound in a file, as [start, end] pairs in seconds. */
function bursts(file, quiet = "-38dB", gap = 0.09) {
  const log = probe(file, `silencedetect=noise=${quiet}:d=${gap}`);
  const total = duration(file);
  const silences = [];
  const starts = [...log.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Math.max(0, Number(m[1])));
  const ends = [...log.matchAll(/silence_end: (-?[\d.]+)/g)].map((m) => Number(m[1]));
  starts.forEach((start, i) => silences.push([start, ends[i] ?? total]));
  const sounds = [];
  let cursor = 0;
  for (const [start, end] of silences) {
    if (start - cursor > 0.02) sounds.push([cursor, start]);
    cursor = end;
  }
  if (total - cursor > 0.02) sounds.push([cursor, total]);
  return sounds;
}

/** Cut [from, to] out of a file, level it, fade the end, and save it as an mp3. */
function cut(file, name, from, to, { tail = 0.05, lead = 0.004 } = {}) {
  const start = Math.max(0, from - lead);
  const length = to - start;
  const gain = Math.min(30, -1.5 - peakOf(file, start, length));
  const fade = Math.min(tail, length / 3);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", file, "-af",
    `atrim=${start}:${to},asetpts=PTS-STARTPTS,volume=${gain.toFixed(1)}dB,afade=t=out:st=${(length - fade).toFixed(3)}:d=${fade.toFixed(3)}`,
    "-ac", "2", "-ar", "44100", "-b:a", "160k", join(OUT, `${name}.mp3`)]);
  return { name, seconds: Number(length.toFixed(2)), raisedBy: Number(gain.toFixed(1)) };
}

const made = [];
const files = readdirSync(SRC).filter((f) => [".mp3", ".wav"].includes(extname(f))).sort();
for (const f of files) {
  const id = basename(f, extname(f));
  if (extname(f) === ".mp3" && existsSync(join(SRC, `${id}.wav`))) continue;   // a film's wav wins
  const file = join(SRC, f);
  const sounds = bursts(file);
  if (sounds.length === 0) { console.log(`${id}: silent, skipped`); continue; }

  // The whole gesture, from its first sound to its last.
  const whole = cut(file, id, sounds[0][0], sounds.at(-1)[1], { tail: 0.12 });
  made.push({ ...whole, group: id.replace(/-(fx|film|[a-z])$/, ""), source: id.endsWith("-film") ? "Seedance film" : "sound-effect model", hits: sounds.length });

  // A recording of cubes set down one at a time also yields separate single hits.
  if (id === "handle-film") {
    sounds.filter(([a, b]) => b - a > 0.03 && b - a < 0.6).slice(0, 12).forEach(([a, b], i) => {
      made.push({ ...cut(file, `${id}-hit-${i + 1}`, a, Math.min(b + 0.08, duration(file))), group: "land", source: "Seedance film, one hit", hits: 1 });
    });
  }
}

const groups = { land: "One cube landing", lift: "One cube lifting out", refuse: "A cube that will not fit", shuffle: "Shuffle", explode: "Explode", gather: "Gather back into the block", handle: "Cubes set down one by one (whole take)" };
const rows = (group) => made.filter((m) => m.group === group).map((m) => `
      <li><button data-src="${m.name}.mp3">▶</button><b>${m.name}</b><span>${m.source} · ${m.seconds}s · ${m.hits} burst${m.hits === 1 ? "" : "s"}</span></li>`).join("");
writeFileSync(join(OUT, "index.html"), `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Haikai sound audition</title>
<style>
  body { margin: 0; padding: 28px 20px 60px; background: #190508; color: #f5ebcc; font: 16px/1.5 ui-serif, Georgia, serif; }
  main { max-width: 640px; margin: 0 auto; }
  h1 { font-weight: 400; font-style: italic; margin: 0 0 4px; }
  p { color: rgb(245 235 204 / 0.65); margin: 0 0 22px; }
  h2 { font-size: 15px; font-weight: 400; letter-spacing: 2px; text-transform: uppercase; color: rgb(245 235 204 / 0.55); margin: 30px 0 8px; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; align-items: center; gap: 12px; padding: 9px 0; border-bottom: 1px solid rgb(245 235 204 / 0.1); }
  li span { margin-left: auto; font-size: 13px; color: rgb(245 235 204 / 0.5); text-align: right; }
  button { width: 44px; height: 44px; border: 0; border-radius: 50%; background: #f5ebcc; color: #33090c; font-size: 15px; cursor: pointer; }
  button:active { transform: scale(0.94); }
</style>
<main>
  <h1>Haikai sound audition</h1>
  <p>Tap ▶ to hear each candidate. Tell Claude the names you like for each kind of sound; several can be kept as takes of the same sound.</p>
  ${Object.entries(groups).filter(([g]) => made.some((m) => m.group === g)).map(([g, title]) => `<h2>${title}</h2>\n    <ul>${rows(g)}\n    </ul>`).join("\n  ")}
</main>
<script>
  let current = null;
  document.querySelectorAll("button").forEach((button) => button.addEventListener("click", () => {
    current?.pause();
    current = new Audio(button.dataset.src);
    current.play();
  }));
</script>
</html>
`);
for (const m of made) console.log(`${m.name.padEnd(20)} ${String(m.seconds).padStart(5)}s  raised ${String(m.raisedBy).padStart(5)} dB  ${m.hits} burst${m.hits === 1 ? "" : "s"}  (${m.source})`);
console.log(`${made.length} candidates -> audition/index.html`);

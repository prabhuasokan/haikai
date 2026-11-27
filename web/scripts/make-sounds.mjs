// Generates candidate sounds for the cubes on fal.ai and saves them for audition.
//
// Usage: node scripts/make-sounds.mjs [--list] [id ...]
//   With no ids, every job below runs. Results land in web/sounds-src/.
//   Needs FAL_KEY in the environment, or in ~/.config/haikai/fal.env as
//   FAL_KEY=...  Each run spends fal credit: see the estimate it prints.
//
// Two sources, for two kinds of sound:
//   - Seedance 2.0 films the cubes and records what the scene sounds like. Its
//     audio has the room, the hands and the irregular rhythm of real handling,
//     which suits the big gestures: shuffle, explode, gather.
//   - ElevenLabs sound effects makes short isolated one-shots, which suits a
//     single cube landing, where a clean, dry hit can be layered and pitched.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../sounds-src/", import.meta.url));

// What every prompt should agree on, so the set sounds like one object.
const CUBE = "small solid ivory-coloured resin cubes, each about two centimetres, dense and glossy like heavy casino dice or mahjong tiles";
const MIC = "Recorded very close with a studio microphone in a quiet, dry room. No music, no voice, no background noise.";

const SFX = "elevenlabs/sound-effects/v3";
const SEEDANCE = "bytedance/seedance-2.0/text-to-video";
const film = (prompt, duration = "5") => ({
  model: SEEDANCE,
  input: { prompt, duration, resolution: "480p", aspect_ratio: "16:9", generate_audio: true },
  seconds: Number(duration), rate: 0.3034,
});
// The sound-effects model accepts at most 450 characters of description.
const effect = (text, seconds, influence = 0.55) => {
  if (text.length > 450) throw new Error(`Sound description is ${text.length} characters; the limit is 450: ${text.slice(0, 60)}...`);
  return effectJob(text, seconds, influence);
};
const effectJob = (text, seconds, influence) => ({
  model: SFX,
  input: { text, duration_seconds: seconds, prompt_influence: influence, output_format: "mp3_44100_192" },
  seconds, rate: 0.002,
});

const JOBS = {
  // ---- one cube
  "land-a": effect(`One of the ${CUBE.replace("small solid", "small, solid")} is set down firmly on top of another identical cube. A single crisp, dense clack with a very short warm ring. ${MIC}`, 1),
  "land-b": effect(`A single heavy ivory resin die placed onto a row of other dice, touching its neighbour. One bright, glassy click followed by a tiny second tick as it settles. ${MIC}`, 1),
  "land-c": effect(`One dense ivory mahjong tile knocked gently against another. A single short, rounded, porcelain-like clack. ${MIC}`, 1),
  "lift": effect(`A single heavy ivory resin die lifted out from between other dice, brushing them as it leaves. One soft, short scrape and a faint click. ${MIC}`, 1),
  "refuse": effect(`A single heavy ivory resin die tapped twice, dully, against a wooden table edge: a muted double knock, low and soft. ${MIC}`, 1),

  // ---- many cubes, as isolated effects
  "shuffle-fx": effect(`About sixty ${CUBE} stirred and tumbled over one another by hand on a felt surface, then settling. A rich, irregular cascade of clacks and clicks that thins out and ends with two or three last ticks. ${MIC}`, 3),
  "explode-fx": effect(`A tight block of sixty dense ivory resin cubes, like heavy dice, bursts apart at once and the cubes scatter outward, knocking each other. A sudden dense crack of many clacks, spreading and thinning into a few stray clicks. ${MIC}`, 3),
  "gather-fx": effect(`Sixty ${CUBE} sliding together from all sides and locking into a tight block. A quick accelerating run of clicks that closes with one firm, satisfying final knock. ${MIC}`, 2.5),

  // ---- for the teaser
  "storm": effect(`Hundreds of small dense ivory resin tiles caught in a rising whirlwind, rushing past close to the microphone: a swelling airy whoosh full of fast clattering clicks, building in speed and density for six seconds, then cut off. No music, no voice.`, 7, 0.6),
  "bed": effect(`A slow, warm, intimate ambient soundscape: a soft low pad and a few distant felt piano notes, gentle and spacious, cinematic and romantic, late at night. No drums, no voice, no sudden sounds.`, 30, 0.6),

  // ---- many cubes, filmed
  "shuffle-film": film(`Extreme close-up, locked-off camera, dark burgundy studio backdrop, soft warm light. Two hands sweep through a pile of about sixty ${CUBE} on a dark felt table, tumbling and mixing them, then draw back as the cubes settle. Sound: only the natural, close-miked clatter and clicking of the resin cubes knocking together, rich and detailed. No music, no speech, no narration.`),
  "explode-film": film(`Extreme close-up, locked-off camera, dark burgundy studio backdrop, warm side light. A neat tight block of about sixty ${CUBE} sits on a dark felt table. In one sudden motion the block bursts apart and the cubes fly outward in every direction, tumbling and colliding, then skitter and come to rest. Sound: only the sharp close-miked burst of many resin cubes clacking against each other and scattering, then a few last ticks. No music, no speech, no narration.`),
  "gather-film": film(`Extreme close-up, locked-off camera, dark burgundy studio backdrop, warm side light. About sixty scattered ${CUBE} on a dark felt table are swept together by two hands from both sides and pressed into one neat tight rectangular block, with a final firm tap to square it. Sound: only the close-miked sliding and rapid clicking of resin cubes meeting, ending in one solid knock. No music, no speech, no narration.`),
  "handle-film": film(`Extreme close-up, locked-off camera, dark burgundy studio backdrop, warm side light. A hand picks up ${CUBE.replace("small solid ivory-coloured resin cubes", "small solid ivory-coloured resin cubes one at a time from a pile")} and sets each down in a neat row on a dark wooden surface, one after another, unhurried, about one each second. Sound: only the clean close-miked clack of each cube landing and touching the one beside it. No music, no speech, no narration.`, "8"),
};

// ----------------------------------------------------------------------------

function falKey() {
  if (process.env.FAL_KEY) return process.env.FAL_KEY.trim();
  const file = join(homedir(), ".config", "haikai", "fal.env");
  if (existsSync(file)) {
    const match = /^\s*FAL_KEY\s*=\s*(.+?)\s*$/m.exec(readFileSync(file, "utf8"));
    if (match) return match[1].replace(/^["']|["']$/g, "");
  }
  throw new Error("No fal key found. Set FAL_KEY, or save FAL_KEY=... in ~/.config/haikai/fal.env");
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function run(id, job, key) {
  const headers = { Authorization: `Key ${key}`, "Content-Type": "application/json" };
  const submit = await fetch(`https://queue.fal.run/${job.model}`, { method: "POST", headers, body: JSON.stringify(job.input) });
  if (!submit.ok) throw new Error(`${id}: submit failed ${submit.status} ${(await submit.text()).slice(0, 300)}`);
  const { status_url: statusUrl, response_url: responseUrl } = await submit.json();

  // Use the URLs fal returns; building them from the endpoint id does not work.
  for (let waited = 0; ; waited += 3) {
    await sleep(3000);
    const status = await (await fetch(statusUrl, { headers })).json();
    if (status.status === "COMPLETED") break;
    if (status.error || !["IN_QUEUE", "IN_PROGRESS"].includes(status.status)) {
      throw new Error(`${id}: ${status.error ?? JSON.stringify(status).slice(0, 300)}`);
    }
    if (waited > 600) throw new Error(`${id}: gave up after ten minutes`);
  }
  const result = await (await fetch(responseUrl, { headers })).json();
  const url = result.audio?.url ?? result.video?.url;
  if (!url) throw new Error(`${id}: no file in the result: ${JSON.stringify(result).slice(0, 300)}`);

  const isVideo = Boolean(result.video);
  const file = join(OUT, `${id}.${isVideo ? "mp4" : "mp3"}`);
  writeFileSync(file, Buffer.from(await (await fetch(url)).arrayBuffer()));
  if (isVideo) {
    // Keep the film for reference; the sound is what we are after.
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", file, "-vn", "-ac", "2", "-ar", "44100", join(OUT, `${id}.wav`)]);
  }
  return file;
}

const args = process.argv.slice(2);
const ids = args.filter((a) => !a.startsWith("--"));
const chosen = ids.length ? ids : Object.keys(JOBS);
const unknown = chosen.filter((id) => !JOBS[id]);
if (unknown.length) throw new Error(`Unknown job: ${unknown.join(", ")}. Known: ${Object.keys(JOBS).join(", ")}`);

const estimate = chosen.reduce((sum, id) => sum + JOBS[id].seconds * JOBS[id].rate, 0);
console.log(`${chosen.length} jobs, about $${estimate.toFixed(2)} of fal credit`);
if (args.includes("--list")) {
  for (const id of chosen) console.log(`  ${id.padEnd(14)} ${JOBS[id].model}  ${JOBS[id].seconds}s  ~$${(JOBS[id].seconds * JOBS[id].rate).toFixed(2)}`);
  process.exit(0);
}

const key = falKey();
mkdirSync(OUT, { recursive: true });
const results = await Promise.allSettled(chosen.map(async (id) => {
  const file = await run(id, JOBS[id], key);
  console.log(`saved ${id} -> ${file}`);
}));
const failed = results.filter((r) => r.status === "rejected");
for (const failure of failed) console.error(`FAILED ${failure.reason.message}`);
console.log(`DONE ${results.length - failed.length} saved, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);

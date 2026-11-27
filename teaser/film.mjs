// Records the Haikai teaser from the real app, frame by frame.
//
// Usage: node teaser/film.mjs [--preview] [--from=seconds] [--to=seconds]
//   Needs the web dev server on http://localhost:5173 (npm run dev in web/).
//   Writes JPEG frames to teaser/out/frames/ and the sound cues to
//   teaser/out/cues.json; teaser/cut.sh turns them into the finished video.
//
// The app runs in ?film mode: time stands still between frames and this script
// moves it on by exactly one frame each time, then photographs the page. So the
// motion is smooth however slow the capture is.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const OUT = fileURLToPath(new URL("./out/", import.meta.url));
const FRAMES = join(OUT, "frames");
const FPS = 30;
const args = process.argv.slice(2);
const preview = args.includes("--preview");
const from = Number(args.find((a) => a.startsWith("--from="))?.slice(7) ?? 0);
const to = Number(args.find((a) => a.startsWith("--to="))?.slice(5) ?? Infinity);

// The haiku, and how each word is found. "direct" taps the cube showing the
// word; a list of faces means the cube comes forward on the first face and is
// turned through the rest before it is placed.
const HAIKU = [
  [{ cube: 51, face: 4, show: "direct" }, { cube: 52, face: 3, show: "direct" }, { cube: 9, face: 4, show: "direct" }, { cube: 25, face: 2, show: [0, 4] }],
  [{ cube: 31, face: 1, show: "direct" }, { cube: 28, face: 4, show: [0, 2] }, { cube: 14, face: 0, show: "direct" }, { cube: 34, face: 3, show: "direct" }],
  [{ cube: 61, face: 2, show: "direct" }, { cube: 7, face: 3, show: "direct" }, { cube: 47, face: 4, show: [1, 2] }],
];
const READING = "A sensual evening glows through wine and chocolate, the beach almost too beautiful to bear. Your choice of “achingly bright” lets the pleasure tip into a sweet, unbearable longing.";

// ---------------------------------------------------------------- the set

mkdirSync(OUT, { recursive: true });
if (from === 0) rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--hide-scrollbars", "--font-render-hinting=none"],
  defaultViewport: { width: 405, height: 720, deviceScaleFactor: 1080 / 405 },
});
const page = await browser.newPage();
page.on("pageerror", (error) => console.error("page error:", error.message));
await page.setRequestInterception(true);
page.on("request", (request) => {
  // Unfold answers at once with the reading chosen for the teaser.
  if (request.url().includes("/api/unfold")) {
    request.respond({ status: 200, contentType: "application/json", body: JSON.stringify({ paragraph: READING }) });
  } else {
    request.continue();
  }
});
await page.goto("http://localhost:5173/?film", { waitUntil: "networkidle0" });
await page.waitForFunction(() => window.haikai?.film);
await page.evaluate(() => document.fonts.ready);

// ------------------------------------------------------------- the camera

let frame = 0;
const cues = [];
const now = () => frame / FPS;
const cue = (sound, extra = {}) => cues.push({ at: Number(now().toFixed(3)), sound, ...extra });

/** Move the world and every page animation on by one frame, then photograph it. */
async function shoot(count = 1, perFrame = null) {
  for (let i = 0; i < count; i++) {
    await page.evaluate(async (dt, code) => {
      const H = window.haikai, F = H.film;
      if (code) new Function("H", "F", "dt", code)(H, F, dt);
      F.step(dt);
      for (const animation of document.getAnimations()) {
        if (animation.playState === "finished") continue;
        animation.pause();
        animation.currentTime = (animation.currentTime ?? 0) + dt * 1000;
      }
    }, 1 / FPS, perFrame);
    const t = now();
    if (t >= from && t < to && (!preview || frame % 15 === 0)) {
      await page.screenshot({ path: join(FRAMES, `${String(frame).padStart(5, "0")}.jpg`), type: "jpeg", quality: 93 });
    }
    frame++;
  }
}
const hold = (seconds, perFrame = null) => shoot(Math.round(seconds * FPS), perFrame);
/** Hold until an exact moment in the film, so key beats land on the second. */
const holdUntil = (seconds, perFrame = null) => shoot(Math.max(0, Math.round(seconds * FPS) - frame), perFrame);
const act = (code, arg) => page.evaluate(new Function("arg", `const H = window.haikai, F = H.film; ${code}`), arg);

/** Show a finger tapping a point on screen. */
const tapAt = (x, y) => act("F.tap(arg.x, arg.y)", { x, y });
const tapCube = async (cube) => tapAt(...Object.values(await act("return F.screenOf(arg)", cube)));
const tapButton = async (selector) => {
  const box = await act("const r = document.querySelector(arg).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };", selector);
  await tapAt(box.x, box.y);
};

// ------------------------------------------------------------------ shots

// Let the block assemble off camera, then turn it to a good opening angle.
await act("for (let i = 0; i < 420; i++) H.tick(1 / 60); F.spin.set(0, 0); F.blockRot = F.quat(16, F.X).multiply(F.quat(-34, F.Y));");

// The rhythm: the block explodes at exactly 15 s and the film ends at 30 s.
const EXPLODE_AT = 15;
const END_AT = 30;

// 1 · Opening, 0–3.2 s: the block turning slowly in the light, title above. It
// starts a little closer and eases back to the app's own framing.
const drift = "F.spin.set(0.42, Math.sin(F.camera.userData.t = (F.camera.userData.t ?? 0) + dt) * 0.06);";
const opening = `${drift}
  const t = F.camera.userData.t, k = Math.min(1, Math.max(0, (t - 1.8) / 1.3));
  H.setZoom(1.28 - 0.28 * k * k * (3 - 2 * k));`;
await hold(3.2, opening);

// 2 · Composing, about 6.6 s.
for (const [line, words] of HAIKU.entries()) {
  for (const word of words) {
    await tapCube(word.cube);
    if (word.show === "direct") {
      await act("H.pick(arg.cube, arg.face, arg.line)", { ...word, line });
      cue("land", { delay: 0.34 });
      await hold(0.3, drift);
    } else {
      // Comes forward on another face, is turned to the word, then placed.
      await act("H.focusCube(arg.cube, arg.first)", { cube: word.cube, first: word.show[0] });
      cue("lift");
      await hold(0.36, drift);
      for (const face of [...word.show.slice(1), word.face]) {
        await act("H.cubes[arg.cube].targetRot = F.frontRotation(arg.face)", { cube: word.cube, face });
        cue("land", { gain: 0.35, rate: 1.3 });
        await hold(0.26, drift);
      }
      await hold(0.1, drift);
      await tapCube(word.cube);
      await act("H.pick(arg.cube, arg.face, arg.line)", { ...word, line });
      cue("land", { delay: 0.34 });
      await hold(0.3, drift);
    }
  }
  await hold(0.12, drift);
}
await hold(0.35, drift);

// 3 · Unfold, until 15 s: the reading appears word by word, then rests.
await tapButton("#unfold-button");
await act("H.unfold()");
await page.waitForFunction(() => window.haikai.reading());
console.log(`unfold at ${now().toFixed(2)} s, leaving ${(EXPLODE_AT - now()).toFixed(2)} s to read`);
await holdUntil(EXPLODE_AT, drift);

// 4 · The storm, 15–24.6 s: the block bursts, the interface falls away, the
// cubes whirl faster and faster and the camera flies in through them.
await tapButton("#explode");
await act("F.hideInterface(true); H.clearTray(); H.toggleExplode(); H.setZoom(1.25);");
cue("explode");
const stormStart = now();
const storm = `
  const t = (F.camera.userData.storm = (F.camera.userData.storm ?? 0) + dt);
  const ease = (x) => x * x * (3 - 2 * x);
  // Spin builds from a drift to a whirl, with a growing twist about the view axis.
  const fury = Math.min(1, t / 6.5);
  F.spin.set(0.8 + fury * fury * 9, Math.sin(t * 1.7) * fury * 2.5);
  F.blockRot = F.quat(fury * fury * 220 * dt, F.Z).multiply(F.blockRot);
  // After a beat the camera pushes in through the cloud and out the far side.
  const travel = ease(Math.max(0, Math.min(1, (t - 1.6) / 7.2)));
  const c = F.camera, o = F.blockOrigin;
  if (!c.userData.home) c.userData.home = c.position.clone();
  c.near = 0.05; c.fov = 30 + travel * 48; c.updateProjectionMatrix();
  c.position.set(
    c.userData.home.x + (o.x - c.userData.home.x) * travel,
    c.userData.home.y + (o.y - c.userData.home.y) * travel,
    c.userData.home.z + (o.z - 9 - c.userData.home.z) * travel);
  c.lookAt(o.x, o.y, o.z - 30 * travel);
  // Fade to black, timed by the frame, well before the camera reaches a cube.
  const dark = Math.max(0, Math.min(1, (t - 7.2) / 1.0));
  F.fade(dark * dark * (3 - 2 * dark));
`;
await hold(1.4, storm);
cue("explode", { gain: 0.7, rate: 0.85 });
await hold(2.4, storm);
cue("storm");   // the whirlwind, peaking as the camera goes deepest
await holdUntil(EXPLODE_AT + 8.3, storm);

// 5 · The end card follows the fade to black within a breath: the words fade
// in, stay, and fade out again, ending on black.
const CARD_IN = EXPLODE_AT + 8.4;    // 23.4 s, a fifth of a second after full black
const CARD_OUT = END_AT - 2.4;       // 27.6 s: fully gone by 28.4 s, black to 30 s
await act("F.fade(1); F.card(0)");
await holdUntil(CARD_IN);
const card = `
  const t = (F.camera.userData.card = (F.camera.userData.card ?? 0) + dt);
  const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  F.card(ease(t / 0.7) * (1 - ease((t - ${(CARD_OUT - CARD_IN).toFixed(2)}) / 0.8)));
`;
await holdUntil(END_AT, card);

writeFileSync(join(OUT, "cues.json"), JSON.stringify({ fps: FPS, frames: frame, seconds: now(), stormStart, cues }, null, 2));
console.log(`${frame} frames, ${now().toFixed(1)} s, ${cues.length} sound cues`);
await browser.close();

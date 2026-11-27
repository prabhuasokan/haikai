import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { FACES_PER_CUBE, cubeFaces, isPrompt, syllables } from "./words.js";
import { compose as composeHaiku, TARGETS } from "./composer.js";
import { nextFromLibrary } from "./library.js";
import * as sound from "./sound.js";

// ---------------------------------------------------------------- constants

const COLUMNS = 7, ROWS = 3, LAYERS = 3;
const PITCH = 1.03;
const FOV = 30;
/** Width kept free at the right of each line for its syllable count. */
const COUNT_GUTTER_PX = 52;
const IVORY = "#f4e9c6", INK = "#333030", RED = "#b01f2b";

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const quat = (degrees, axis) => new THREE.Quaternion().setFromAxisAngle(axis, (degrees * Math.PI) / 180);
const mul = (a, b) => a.clone().multiply(b);
const act = (q, v) => v.clone().applyQuaternion(q);

// Face order: 0 +Z, 1 -Z, 2 +X, 3 -X, 4 +Y, 5 -Y.
const FACE_ROTATIONS = [quat(0, Y), quat(180, Y), quat(90, Y), quat(-90, Y), quat(-90, X), quat(90, X)];
const FACE_NORMALS = [
  new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1), new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0),
];
/** Rotation that brings face `i` to the front with its word upright. */
const frontRotation = (face) => FACE_ROTATIONS[face].clone().invert();
const randomInt = (n) => Math.floor(Math.random() * n);
const randomHomeRotation = () => mul(quat(randomInt(4) * 90, Z), frontRotation(randomInt(6)));

// --------------------------------------------------------------------- scene

const stage = document.getElementById("stage");
const canvas = document.getElementById("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
// ?film turns the page into a set for recording: time stands still between frames
// and a script steps it, so every frame can be captured at full quality.
const FILM = new URLSearchParams(location.search).has("film");
renderer.setPixelRatio(FILM ? window.devicePixelRatio || 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.3;

const camera = new THREE.PerspectiveCamera(FOV, 1, 4, 200);
const blockRoot = new THREE.Group();
scene.add(blockRoot);

const key = new THREE.DirectionalLight(0xffedd0, 2.5);
key.position.set(-7, 11, 14);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 60 });
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.02;
scene.add(key);

const fill = new THREE.DirectionalLight(0xffd6c8, 0.75);
fill.position.set(9, -2, 10);
scene.add(fill);

// ------------------------------------------------------------- cube textures

// Every face's word is drawn into one shared texture, an atlas of tiles, so the
// whole block needs one label material and one texture rather than hundreds.
// That keeps a phone's GPU work low: two draws per cube instead of seven.
const TILE = 192;
const ATLAS_COLUMNS = 21;

/** Draw one face's word into a square tile of the atlas. */
function drawFace(ctx, text, x0, y0) {
  const side = TILE;
  ctx.fillStyle = IVORY;
  ctx.fillRect(x0, y0, side, side);
  if (!text) return;
  const prompt = isPrompt(text);
  // Prompts stack one word per line, like the printed cubes.
  const lines = prompt ? text.split(" ") : [text];
  const family = 'HaikaiCondensed, "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  let size = side * (prompt ? 0.21 : 0.25);
  const fits = () => {
    ctx.font = `bold ${size}px ${family}`;
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    return widest <= side * 0.84 && lines.length * size * 0.95 <= side * 0.8;
  };
  while (size > 10 && !fits()) size -= 2;
  ctx.fillStyle = prompt ? RED : INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lineHeight = size * 0.95;
  lines.forEach((line, i) => {
    ctx.fillText(line, x0 + side / 2, y0 + side / 2 + (i - (lines.length - 1) / 2) * lineHeight + size * 0.04);
  });
}

/** The atlas for every face of every cube, and where each tile sits in it. */
function buildAtlas(allFaces) {
  const tiles = allFaces.length * FACES_PER_CUBE;
  const rows = Math.ceil(tiles / ATLAS_COLUMNS);
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_COLUMNS * TILE;
  canvas.height = rows * TILE;
  const ctx = canvas.getContext("2d");
  allFaces.forEach((faces, c) => faces.forEach((text, f) => {
    const tile = c * FACES_PER_CUBE + f;
    drawFace(ctx, text, (tile % ATLAS_COLUMNS) * TILE, Math.floor(tile / ATLAS_COLUMNS) * TILE);
  }));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return { texture, rows };
}

/** One mesh holding all of a cube's word labels, each mapped to its atlas tile. */
function labelGeometryFor(cubeIndex, faces, rows) {
  const inset = 1.5 / TILE;   // keep a hair inside each tile so neighbours never bleed in
  const parts = [];
  faces.forEach((text, f) => {
    if (!text) return;
    const plane = labelGeometry.clone();
    const tile = cubeIndex * FACES_PER_CUBE + f;
    const col = tile % ATLAS_COLUMNS, row = Math.floor(tile / ATLAS_COLUMNS);
    const uv = plane.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const u = inset + uv.getX(i) * (1 - 2 * inset), v = inset + uv.getY(i) * (1 - 2 * inset);
      uv.setXY(i, (col + u) / ATLAS_COLUMNS, 1 - (row + 1 - v) / rows);
    }
    plane.applyMatrix4(new THREE.Matrix4().compose(
      FACE_NORMALS[f].clone().multiplyScalar(0.5015), FACE_ROTATIONS[f], new THREE.Vector3(1, 1, 1)));
    parts.push(plane);
  });
  return parts.length ? mergeGeometries(parts) : null;
}

const surface = { roughness: 0.38, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.2 };
const bodyMaterial = new THREE.MeshPhysicalMaterial({ color: IVORY, ...surface });
const CORNER = 0.085;
const bodyGeometry = new RoundedBoxGeometry(1, 1, 1, 4, CORNER);
const labelGeometry = new THREE.PlaneGeometry(1 - CORNER * 2 + 0.02, 1 - CORNER * 2 + 0.02);

// --------------------------------------------------------------------- state

/** World-space frame at the z = 0 plane, set by layout(). */
const view = { width: 1, height: 1, distance: 36, halfW: 4.7, halfH: 10, playHalfW: 4.7 };
let blockCenter = new THREE.Vector3(0, 4, 0);

// Pinch to zoom the block for reading small words; two fingers also slide it.
const MAX_ZOOM = 2.6;
let zoom = 1, zoomTarget = 1;
const pan = new THREE.Vector3(), panTarget = new THREE.Vector3();
/** Where the block's centre is right now, pan included. */
const blockOrigin = () => blockCenter.clone().add(pan);
let rowY = [-3, -4.8, -6.6];
let blockRot = mul(quat(18, X), quat(-28, Y));
const spin = new THREE.Vector2(1.1, 0); // rad/s: yaw, pitch
let idleTime = 0;

const cubes = [];
const lines = [[], [], []];

// Focus: a tapped cube comes forward, large, to be turned before it is placed.
const focus = { cube: -1 };
const FOCUS_SCALE = 2.5, FOCUS_Z = 7;
const scrim = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshBasicMaterial({ color: 0x0a0203, transparent: true, opacity: 0, depthWrite: false }));
scrim.position.z = 4.2;   // in front of the block and the lines, behind the focused cube
scrim.visible = false;
scene.add(scrim);
let activeLine = 0;
let composing = false;

// Exploded: the lattice blows apart with no order to it. Every cube is thrown to
// its own random spot, a different arrangement each time, and then drifts and
// tumbles there on rhythms of its own. Every cube is in reach, even the ones the
// solid block buries, and zoom and pan can travel in among them.
let exploded = false;
let clock = 0;
const EXPLODED_ZOOM = 0.6;
const SCATTER_RADII = new THREE.Vector3(6.7, 4.8, 5.7);   // rough half-extent of the debris
const SCATTER_MIN_GAP = 2.0;                               // cubes never start closer than this
const DRIFT = 0.24;                                        // how far each wanders from its spot

/** A random spot in the debris that keeps its distance from the spots already taken. */
function freeSpot(taken) {
  // Random direction, random distance, biased inward with a few far-flung strays.
  for (let tries = 0, gap = SCATTER_MIN_GAP; ; tries++) {
    if (tries > 0 && tries % 60 === 0) gap *= 0.94;   // crowded: accept a slightly tighter fit
    const direction = new THREE.Vector3().randomDirection();
    const reach = Math.pow(Math.random(), 0.55) * (0.75 + Math.random() * 0.5);
    const candidate = direction.multiply(SCATTER_RADII).multiplyScalar(reach);
    if (taken.every((other) => other.distanceTo(candidate) >= gap)) return candidate;
  }
}

/** Give a cube a spot of its own, and its own rhythm of drift and tumble. */
function unsettle(cube, taken) {
  const phase = () => Math.random() * Math.PI * 2;
  const pace = () => 0.25 + Math.random() * 0.45;
  cube.chaos = {
    anchor: freeSpot(taken),
    phases: [phase(), phase(), phase()],
    paces: [pace(), pace(), pace()],
    axis: new THREE.Vector3().randomDirection(),
    turn: (Math.random() < 0.5 ? -1 : 1) * (0.08 + Math.random() * 0.3),   // radians a second
    tilt: phase(),
  };
  taken.push(cube.chaos.anchor);
}

/** Throw every cube still in the block to a fresh random place. */
function scatter() {
  const taken = [];
  for (const cube of cubes) {
    if (cube.inTray) cube.chaos = null;
    else unsettle(cube, taken);
  }
}

/** Where a block cube rests: its lattice slot, or its drifting place in the debris. */
function slotTarget(cube) {
  if (!exploded || !cube.chaos) return slotPosition(cube.slot);
  const { anchor, phases, paces } = cube.chaos;
  return new THREE.Vector3(
    anchor.x + Math.sin(clock * paces[0] + phases[0]) * DRIFT,
    anchor.y + Math.sin(clock * paces[1] + phases[1]) * DRIFT,
    anchor.z + Math.sin(clock * paces[2] + phases[2]) * DRIFT);
}

function slotPosition(slot) {
  const x = slot % COLUMNS, y = Math.floor(slot / COLUMNS) % ROWS, z = Math.floor(slot / (COLUMNS * ROWS));
  return new THREE.Vector3(
    (x - (COLUMNS - 1) / 2) * PITCH, (y - (ROWS - 1) / 2) * PITCH, (z - (LAYERS - 1) / 2) * PITCH);
}

function buildCubes() {
  const count = COLUMNS * ROWS * LAYERS;
  const slots = [...Array(count).keys()].sort(() => Math.random() - 0.5);
  const allFaces = cubeFaces(count);
  const atlas = buildAtlas(allFaces);
  const labelMaterial = new THREE.MeshPhysicalMaterial({ map: atlas.texture, ...surface });
  allFaces.forEach((faces, index) => {
    const group = new THREE.Group();
    const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
    body.castShadow = body.receiveShadow = true;
    group.add(body);
    const geometry = labelGeometryFor(index, faces, atlas.rows);
    if (geometry) {
      const labels = new THREE.Mesh(geometry, labelMaterial);
      labels.receiveShadow = true;
      group.add(labels);
    }
    blockRoot.add(group);

    const slot = slots[index];
    const home = slotPosition(slot);
    const homeRot = randomHomeRotation();
    // Start scattered and small; the springs assemble the block.
    const scatter = home.clone().multiplyScalar(3.2)
      .add(new THREE.Vector3(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3));
    cubes.push({
      group, faces, slot, inTray: false, frontFace: 0, homeRot,
      pos: scatter, vel: new THREE.Vector3(), rot: mul(randomHomeRotation(), quat(40, new THREE.Vector3(1, 1, 0).normalize())),
      scale: 0.01, targetPos: home, targetRot: homeRot.clone(), targetScale: 1,
      delay: 0.25 + (slot % COLUMNS) * 0.045 + Math.random() * 0.25,
      seed: Math.random() * 1000,
    });
  });
}

// -------------------------------------------------------------------- layout

function layout() {
  // The canvas is one screen tall; the stage can grow below it for a long reading.
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (width < 10 || height < 10) return;
  renderer.setSize(width, height, false);
  const aspect = width / height;
  const tanHalf = Math.tan((FOV * Math.PI) / 360);
  // Keep the block's width and the full column of block + lines in frame.
  const distance = Math.max(4.7 / (tanHalf * aspect), 9.9 / tanHalf);
  Object.assign(view, {
    width, height, distance, halfH: distance * tanHalf, halfW: distance * tanHalf * aspect,
  });
  view.playHalfW = Math.min(view.halfW, 4.7);
  camera.aspect = aspect;
  camera.position.set(0, 0, distance);
  camera.updateProjectionMatrix();

  blockCenter = new THREE.Vector3(0, view.halfH * 0.46, 0);
  rowY = [-0.15, -0.33, -0.51].map((f) => f * view.halfH);
  layoutTray();
  layoutGuides();
}

function layoutTray() {
  lines.forEach((line, lineIndex) => {
    const n = line.length;
    if (!n) return;
    // Rows are centred, but must stay clear of the syllable count at the right
    // end of each guide: a long row shrinks a little and slides left to fit.
    const unitsPerPixel = (2 * view.halfW) / view.width;
    const right = view.playHalfW - COUNT_GUTTER_PX * unitsPerPixel;
    const left = -(view.playHalfW - 10 * unitsPerPixel);
    const scale = Math.min(1.32, (right - left) / (n * 1.07));
    const rowWidth = n * scale * 1.07;
    const centre = Math.min(0, right - rowWidth / 2);
    line.forEach((cubeIndex, i) => {
      const cube = cubes[cubeIndex];
      cube.targetPos = new THREE.Vector3(centre + (i - (n - 1) / 2) * scale * 1.07, rowY[lineIndex], 0);
      cube.targetScale = scale;
    });
  });
  followFinger();
}

// ------------------------------------------------------------------ overlay

const guides = [...document.querySelectorAll(".guide")];
const hint = document.getElementById("hint");
const clearButton = document.getElementById("clear");
const shuffleButton = document.getElementById("shuffle");
const composeButton = document.getElementById("compose");
const explodeButton = document.getElementById("explode");
const unfoldArea = document.getElementById("unfold");
const unfoldButton = document.getElementById("unfold-button");
const readingText = document.getElementById("reading");
const focusHint = document.getElementById("focus-hint");
const notice = document.getElementById("notice");

const faceText = (cubeIndex) => cubes[cubeIndex].faces[cubes[cubeIndex].frontFace];
const pickedCount = () => lines.reduce((sum, line) => sum + line.length, 0);

function layoutGuides() {
  const playWidth = (view.playHalfW / view.halfW) * view.width;
  guides.forEach((guide, i) => {
    const rowScreenY = (0.5 - rowY[i] / (2 * view.halfH)) * view.height;
    const rowHeight = view.height * 0.085;
    guide.style.width = `${playWidth}px`;
    guide.style.height = `${rowHeight}px`;
    guide.style.top = `${rowScreenY + view.height * 0.008 - rowHeight / 2}px`;
  });
  // Unfold sits just under the third line's guide.
  const third = (0.5 - rowY[2] / (2 * view.halfH)) * view.height;
  unfoldArea.style.top = `${third + view.height * (0.008 + 0.0425) + 8}px`;
  unfoldArea.style.width = `${Math.min(view.width - 44, 520)}px`;
  // The focus hint sits just under the enlarged cube.
  const nearer = view.distance / (view.distance - FOCUS_Z);
  const underCube = (focusPosition().y - FOCUS_SCALE * 0.62) * nearer;
  focusHint.style.top = `${(0.5 - underCube / (2 * view.halfH)) * view.height + 14}px`;
  const first = (0.5 - rowY[0] / (2 * view.halfH)) * view.height;
  hint.style.top = `${first - view.height * 0.022}px`;
  notice.style.top = `${first - view.height * 0.075}px`;
}

function publish() {
  guides.forEach((guide, i) => {
    const count = lines[i].reduce((sum, c) => sum + syllables(faceText(c)), 0);
    guide.querySelector(".count").textContent = `${count}/${TARGETS[i]}`;
    guide.classList.toggle("active", i === activeLine);
    guide.classList.toggle("empty", lines[i].length === 0);
    guide.setAttribute("aria-label", `Line ${i + 1}: ${lines[i].map(faceText).filter(Boolean).join(" ")}`);
  });
  const any = pickedCount() > 0;
  hint.classList.toggle("hidden", any || focus.cube >= 0);
  focusHint.classList.toggle("hidden", focus.cube < 0);
  clearButton.disabled = !any || composing;
  shuffleButton.disabled = composing;
  explodeButton.disabled = composing;
  composeButton.disabled = composing;
  composeButton.classList.toggle("busy", composing);
  composeButton.querySelector("span").textContent = composing ? "Composing" : "Compose";

  // Any change to the haiku makes the old reading stale.
  const signature = lines.map((line) => line.map((c) => `${c}:${cubes[c].frontFace}`).join(",")).join("|");
  if (signature !== readingFor) {
    readingFor = signature;
    reading = "";
    unfolding = false;
    readingText.replaceChildren();
  }
  const canUnfold = pickedCount() >= 2 && !reading && !composing;
  unfoldButton.hidden = !(canUnfold || unfolding) || Boolean(reading);
  unfoldButton.disabled = unfolding;
  unfoldButton.classList.toggle("busy", unfolding);
  unfoldButton.querySelector("span").textContent = unfolding ? "unfolding" : "unfold";
  readingText.hidden = !reading;
  fitReading();
}

let extraHeight = 0;

/**
 * A long reading does not fit between the third line and the buttons, so the
 * page grows by what it needs and scrolls down to show it. Clearing the
 * reading shrinks the page back and returns to the top.
 */
function fitReading() {
  const nav = document.querySelector("nav");
  const gapBelowNav = stage.clientHeight - (nav.offsetTop + nav.offsetHeight);
  const needed = reading
    ? unfoldArea.offsetTop + readingText.offsetHeight + 22 + nav.offsetHeight + gapBelowNav
    : 0;
  const extra = Math.max(0, Math.ceil(needed - view.height));
  if (extra === extraHeight) return;
  extraHeight = extra;
  stage.style.setProperty("--extra", `${extra}px`);
  requestAnimationFrame(() => window.scrollTo({ top: extra, behavior: "smooth" }));
}

const buzz = (ms) => navigator.vibrate?.(ms);
/** Stereo position, -1 to 1, of a spot on a haiku line. */
const panOf = (x) => Math.max(-0.7, Math.min(0.7, x / view.playHalfW));

let reading = "", readingFor = "", unfolding = false;

/** POSTs JSON to the site's own API; rejects on any failure or slow reply. */
async function callApi(path, body, timeoutMs = 20000) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json();
}

// -------------------------------------------------------------- frame update

function applyCube(cube) {
  cube.group.position.copy(cube.pos);
  cube.group.quaternion.copy(cube.rot);
  cube.group.scale.setScalar(cube.scale);
}

function tick(rawDt) {
  const dt = Math.min(rawDt, 1 / 30);

  // Block spin with inertia, plus a slow drift when left alone.
  if (touch.kind !== "block") {
    idleTime += dt;
    if (composing) spin.x += (1.6 - spin.x) * (1 - Math.exp(-dt * 3));
    if (spin.length() * dt > 1e-6) {
      blockRot = mul(mul(new THREE.Quaternion().setFromAxisAngle(Y, spin.x * dt),
        new THREE.Quaternion().setFromAxisAngle(X, spin.y * dt)), blockRot);
    }
    spin.multiplyScalar(Math.exp(-dt * 2.2));
    if (idleTime > 2.5) {
      const drift = 0.07 * Math.min(1, (idleTime - 2.5) / 2);
      blockRot = mul(new THREE.Quaternion().setFromAxisAngle(Y, drift * dt), blockRot);
    }
    blockRot.normalize();
  }
  zoom += (zoomTarget - zoom) * (1 - Math.exp(-dt * 16));
  pan.lerp(panTarget, 1 - Math.exp(-dt * 16));
  blockRoot.position.copy(blockCenter).add(pan);
  blockRoot.quaternion.copy(blockRot);
  blockRoot.scale.setScalar(zoom);

  const dim = focus.cube >= 0 ? 0.62 : 0;
  scrim.material.opacity += (dim - scrim.material.opacity) * (1 - Math.exp(-dt * 10));
  scrim.visible = scrim.material.opacity > 0.01;

  clock += dt;
  const stiffness = 110;
  const damping = 2 * Math.sqrt(stiffness) * 0.72;
  for (const cube of cubes) {
    if (exploded && !cube.inTray && !cube.inFocus && cube.delay <= 0) {
      // Each cube wanders round its own spot and tumbles slowly about its own axis.
      cube.targetPos = slotTarget(cube);
      if (cube.chaos) {
        const spun = new THREE.Quaternion().setFromAxisAngle(cube.chaos.axis, cube.chaos.tilt + clock * cube.chaos.turn);
        cube.targetRot = mul(spun, cube.homeRot);
      }
    }
    if (cube.delay > 0) {
      cube.delay -= dt;
      cube.pos.addScaledVector(cube.vel, dt);
      cube.vel.multiplyScalar(Math.exp(-dt * 4));
      applyCube(cube);
      continue;
    }
    if (cube.dragging) {
      // Held cubes track the finger closely instead of springing.
      cube.pos.lerp(cube.targetPos, 1 - Math.exp(-dt * 28));
      cube.vel.set(0, 0, 0);
      cube.rot.slerp(cube.targetRot, 1 - Math.exp(-dt * 9));
      cube.scale += (cube.targetScale - cube.scale) * (1 - Math.exp(-dt * 14));
      applyCube(cube);
      continue;
    }
    const target = cube.targetPos.clone();
    if (cube.inTray) {
      // Arc toward the camera while travelling so cubes clear the block.
      target.z += Math.min(3.5, cube.targetPos.distanceTo(cube.pos) * 0.6);
    }
    const acceleration = target.sub(cube.pos).multiplyScalar(stiffness).addScaledVector(cube.vel, -damping);
    cube.vel.addScaledVector(acceleration, dt);
    cube.pos.addScaledVector(cube.vel, dt);
    cube.rot.slerp(cube.targetRot, 1 - Math.exp(-dt * 9));
    cube.scale += (cube.targetScale - cube.scale) * (1 - Math.exp(-dt * 10));
    applyCube(cube);
  }
}

// ------------------------------------------------------------------- picking

function rayAt(x, y) {
  const nx = (x / view.width) * 2 - 1;
  const ny = 1 - (y / view.height) * 2;
  const origin = new THREE.Vector3(0, 0, view.distance);
  const direction = new THREE.Vector3(nx * view.halfW, ny * view.halfH, 0).sub(origin).normalize();
  return { origin, direction };
}

function intersect(origin, direction, half) {
  let tMin = -Infinity, tMax = Infinity, axis = 0, positive = true;
  const o = origin.toArray(), d = direction.toArray();
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-6) {
      if (Math.abs(o[a]) > half) return null;
      continue;
    }
    let t1 = (-half - o[a]) / d[a], t2 = (half - o[a]) / d[a];
    let enteredPositive = false;
    if (t1 > t2) { [t1, t2] = [t2, t1]; enteredPositive = true; }
    if (t1 > tMin) { tMin = t1; axis = a; positive = enteredPositive; }
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }
  if (tMin <= 0) return null;
  const face = [positive ? 2 : 3, positive ? 4 : 5, positive ? 0 : 1][axis];
  return { t: tMin, face };
}

/** Nearest cube under the point, and which of its faces was touched. */
function hitTest(x, y) {
  const world = rayAt(x, y);
  const blockInverse = blockRot.clone().invert();
  // Into the block's own space, which is rotated, panned and zoomed. Dividing
  // the direction by the zoom keeps hit distances comparable with tray cubes.
  const blockLocalOrigin = act(blockInverse, world.origin.clone().sub(blockOrigin())).divideScalar(zoom);
  const blockDirection = act(blockInverse, world.direction).divideScalar(zoom);

  let best = null;
  cubes.forEach((cube, index) => {
    const inWorld = cube.inTray || cube.inFocus;
    const o = inWorld ? world.origin : blockLocalOrigin;
    const d = inWorld ? world.direction : blockDirection;
    const inverse = cube.rot.clone().invert();
    const hit = intersect(act(inverse, o.clone().sub(cube.pos)), act(inverse, d), 0.5 * cube.scale);
    if (hit && (!best || hit.t < best.t)) best = { cube: index, face: hit.face, t: hit.t };
  });
  return best;
}

// --------------------------------------------------------------------- touch

const touch = { kind: "none", cube: -1, startX: 0, startY: 0, lastX: 0, lastY: 0, lastTime: 0, holdTimer: 0, refused: "" };
const HOLD_MS = 200;   // press this long on a picked cube to lift it
const SLOP = 10;       // movement, in pixels, that turns a tap into a swipe
const HOLD_SLOP = 16;  // a resting finger trembles; allow more while waiting for the hold

const pointers = new Map();
const pinch = { startDistance: 1, startZoom: 1, midX: 0, midY: 0 };

function pinchGeometry() {
  const [a, b] = [...pointers.values()];
  return { distance: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1), midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 };
}

/** A second finger turns whatever was happening into a pinch. */
function beginPinch() {
  clearTimeout(touch.holdTimer);
  if (touch.kind === "drag") { touch.kind = "none"; endDrag(); }
  touch.kind = "pinch";
  spin.set(0, 0);
  const { distance, midX, midY } = pinchGeometry();
  Object.assign(pinch, { startDistance: distance, startZoom: zoomTarget, midX, midY });
}

function setZoom(value) {
  zoomTarget = Math.min(exploded ? MAX_ZOOM * 1.3 : MAX_ZOOM, Math.max(exploded ? 0.5 : 1, value));
  // The further in, the further the block may slide; at rest it is centred.
  // The exploded cloud is much larger, so it can be travelled end to end.
  const limitX = exploded ? Math.max(0, zoomTarget * 7 - 3.4) : (zoomTarget - 1) * 4.2;
  const limitY = exploded ? Math.max(0, zoomTarget * 5 - 2.4) : (zoomTarget - 1) * 2.4;
  panTarget.x = Math.min(limitX, Math.max(-limitX, panTarget.x));
  panTarget.y = Math.min(limitY, Math.max(-limitY, panTarget.y));
  idleTime = 0;
}

/** Drop whatever gesture was in flight. Used when its ending was never reported. */
function abandonTouch() {
  clearTimeout(touch.holdTimer);
  const wasDragging = touch.kind === "drag";
  touch.kind = "none";
  if (wasDragging) endDrag();
}

canvas.addEventListener("pointerdown", (event) => {
  // A first finger means no other touch is down. If an earlier touch never
  // reported its release, forget it, or every later touch would be ignored or
  // mistaken for a pinch.
  if (event.isPrimary) {
    pointers.clear();
    abandonTouch();
  }
  pointers.set(event.pointerId, localPoint(event));
  if (pointers.size === 2) {
    try { canvas.setPointerCapture(event.pointerId); } catch { /* not a live pointer */ }
    beginPinch();
    return;
  }
  if (touch.kind !== "none") return;
  try { canvas.setPointerCapture(event.pointerId); } catch { /* not a live pointer */ }
  const { x, y } = localPoint(event);
  Object.assign(touch, { startX: x, startY: y, lastX: x, lastY: y, lastTime: performance.now() });
  idleTime = 0;
  if (focus.cube >= 0) {
    touch.kind = "focus";   // while a cube is in focus, every touch belongs to it
    return;
  }
  const hit = hitTest(x, y);
  if (hit && cubes[hit.cube].inTray) {
    touch.kind = "tray";
    touch.cube = hit.cube;
    // Tap puts it back, a quick swipe rolls it, press-and-hold lifts it to move.
    clearTimeout(touch.holdTimer);
    touch.holdTimer = setTimeout(beginDrag, HOLD_MS);
  } else {
    touch.kind = "block";
    spin.set(0, 0);
  }
});

canvas.addEventListener("pointermove", (event) => {
  if (pointers.has(event.pointerId)) pointers.set(event.pointerId, localPoint(event));
  if (touch.kind === "pinch") {
    if (pointers.size < 2) return;
    const { distance, midX, midY } = pinchGeometry();
    const unitsPerPixel = (2 * view.halfW) / view.width;
    panTarget.x += (midX - pinch.midX) * unitsPerPixel;
    panTarget.y -= (midY - pinch.midY) * unitsPerPixel;
    Object.assign(pinch, { midX, midY });
    setZoom(pinch.startZoom * (distance / pinch.startDistance));
    return;
  }
  if (touch.kind === "focus") {
    // Turn the focused cube freely under the finger.
    const { x, y } = localPoint(event);
    const cube = cubes[focus.cube];
    const turn = mul(new THREE.Quaternion().setFromAxisAngle(Y, (x - touch.lastX) * 0.012),
      new THREE.Quaternion().setFromAxisAngle(X, (y - touch.lastY) * 0.012));
    cube.rot = mul(turn, cube.rot).normalize();
    cube.targetRot = cube.rot.clone();
    Object.assign(touch, { lastX: x, lastY: y });
    return;
  }
  if (touch.kind === "tray" || touch.kind === "drag") {
    const { x, y } = localPoint(event);
    Object.assign(touch, { lastX: x, lastY: y });
    if (touch.kind === "drag") {
      dragTo(x, y);
    } else if (Math.hypot(x - touch.startX, y - touch.startY) > HOLD_SLOP) {
      clearTimeout(touch.holdTimer);   // moving early means a swipe, not a hold
    }
    return;
  }
  if (touch.kind !== "block") return;
  const { x, y } = localPoint(event);
  const dx = x - touch.lastX, dy = y - touch.lastY;
  const now = performance.now();
  const dt = Math.max((now - touch.lastTime) / 1000, 1 / 240);
  Object.assign(touch, { lastX: x, lastY: y, lastTime: now });

  const radiansPerPixel = 0.0085 * (402 / Math.min(view.width, 520));
  const yaw = dx * radiansPerPixel, pitch = dy * radiansPerPixel;
  blockRot = mul(mul(new THREE.Quaternion().setFromAxisAngle(Y, yaw),
    new THREE.Quaternion().setFromAxisAngle(X, pitch)), blockRot).normalize();
  spin.set(spin.x * 0.6 + (yaw / dt) * 0.4, spin.y * 0.6 + (pitch / dt) * 0.4);
});

function endTouch(event) {
  pointers.delete(event.pointerId);
  if (touch.kind === "pinch") {
    // Stay in the pinch until every finger is up, so lifting one does not pick a cube.
    if (pointers.size === 0) {
      touch.kind = "none";
      if (!exploded && zoomTarget < 1.06) setZoom(1);
    }
    return;
  }
  if (touch.kind === "none") return;
  const { x, y } = localPoint(event);
  const dx = x - touch.startX, dy = y - touch.startY;
  const moved = Math.hypot(dx, dy);
  const kind = touch.kind;
  touch.kind = "none";
  idleTime = 0;
  clearTimeout(touch.holdTimer);

  if (kind === "focus") {
    endFocusTouch(x, y, moved);
  } else if (kind === "drag") {
    endDrag();
  } else if (kind === "tray") {
    if (moved < 10) returnToBlock(touch.cube);
    else roll(touch.cube, dx, dy);
  } else {
    if (performance.now() - touch.lastTime > 80) spin.set(0, 0);
    if (spin.length() > 14) spin.setLength(14);
    if (moved < 10) {
      spin.set(0, 0);
      const hit = composing ? null : hitTest(x, y);
      if (hit && !cubes[hit.cube].inTray) focusCube(hit.cube, hit.face);
    }
  }
}
canvas.addEventListener("pointerup", endTouch);
canvas.addEventListener("pointercancel", endTouch);

// A long press must lift the cube, not open the browser's own menu.
canvas.addEventListener("contextmenu", (event) => event.preventDefault());

// Trackpad pinch (and ctrl + wheel) zooms on a computer.
canvas.addEventListener("wheel", (event) => {
  if (!event.ctrlKey) return;
  event.preventDefault();
  setZoom(zoomTarget * Math.exp(-event.deltaY * 0.01));
}, { passive: false });
// Safari would otherwise zoom the whole page on a pinch.
for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(type, (event) => event.preventDefault());
}

function localPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

// ------------------------------------------------------------------- actions

// ------------------------------------------------------------------- focus

const focusPosition = () => new THREE.Vector3(0, blockCenter.y - 0.3, FOCUS_Z);

/** The face of a cube that is currently turned most toward the viewer. */
function frontFaceOf(cube) {
  let front = 0, bestZ = -Infinity;
  FACE_NORMALS.forEach((normal, f) => {
    const z = act(cube.rot, normal).z;
    if (z > bestZ) { bestZ = z; front = f; }
  });
  return front;
}

/** Bring a block cube forward, large, showing the face that was tapped. */
function focusCube(index, face) {
  const cube = cubes[index];
  if (cube.inTray || cube.inFocus || composing) return;
  leaveBlock(cube);
  Object.assign(cube, { inFocus: true, delay: 0 });
  cube.targetPos = focusPosition();
  cube.targetScale = FOCUS_SCALE;
  cube.targetRot = frontRotation(face);
  focus.cube = index;
  buzz(6);
  sound.play("lift", { gain: 0.7 });
  publish();
}

/** After a touch on the focused cube: a turn settles on a face, a tap decides. */
function endFocusTouch(x, y, moved) {
  const index = focus.cube;
  const cube = cubes[index];
  if (moved >= SLOP) {
    cube.targetRot = frontRotation(frontFaceOf(cube));   // settle squarely on the nearest face
    buzz(4);
    return;
  }
  const hit = hitTest(x, y);
  if (hit && hit.cube === index) {
    pick(index, frontFaceOf(cube));   // place the word that is facing you
  } else {
    returnToBlock(index);             // tapped away: put it back
  }
}

/** Put a focused cube back, if there is one. */
function cancelFocus() {
  if (focus.cube >= 0) returnToBlock(focus.cube);
}

/** Re-parent a cube from the spinning block to the still world, keeping its pose. */
function leaveBlock(cube) {
  cube.pos = act(blockRot, cube.pos.multiplyScalar(zoom)).add(blockOrigin());
  cube.rot = mul(blockRot, cube.rot);
  cube.vel = act(blockRot, cube.vel).multiplyScalar(zoom);
  cube.scale *= zoom;
  scene.add(cube.group);
}

function pick(index, face, line = null) {
  const cube = cubes[index];
  if (cube.inTray) return;
  if (line !== null) {
    activeLine = line;
  } else {
    // Strict 5-7-5: a cube only lands on a line it fits. Try the active line,
    // then the ones after it; if it fits nowhere, it stays in the block.
    const weight = syllables(cube.faces[face]);
    const home = [0, 1, 2].map((step) => (activeLine + step) % 3).find((i) => hasRoom(i, weight));
    if (home === undefined) {
      // No line has room: a focused cube shakes, a block cube bulges outward.
      if (cube.inFocus) cube.vel.x += 5;
      else cube.vel.addScaledVector(cube.pos.clone().normalize(), 2.6);
      refuse(`“${cube.faces[face]}” has ${plural(weight, "syllable")} · no line has room for it`);
      return;
    }
    activeLine = home;
  }

  if (cube.inFocus) focus.cube = -1;   // already out of the block
  else leaveBlock(cube);
  Object.assign(cube, { inTray: true, inFocus: false, delay: 0, frontFace: face });
  cube.targetRot = mul(quat(Math.random() * 5 - 2.5, Z), frontRotation(face));
  lines[activeLine].push(index);
  layoutTray();
  buzz(8);
  // The cube takes about a third of a second to reach its place.
  sound.play("land", { delay: 0.34, gain: 0.9, pan: panOf(cube.targetPos.x) });

  // Move on once the line has its syllables.
  const count = lines[activeLine].reduce((sum, c) => sum + syllables(faceText(c)), 0);
  if (line === null && count >= TARGETS[activeLine] && activeLine < 2 && lines[activeLine + 1].length === 0) {
    activeLine += 1;
  }
  publish();
}

const lineSyllables = (i) => lines[i].reduce((sum, c) => sum + syllables(faceText(c)), 0);

/** Whether line `i` can take another cube worth `weight` syllables. */
function hasRoom(i, weight) {
  return lines[i].length < TARGETS[i] && lineSyllables(i) + weight <= TARGETS[i];
}

/** A cube that does not fit: a short buzz and a flash on the line counts. */
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Why a word cannot go on a line, in plain words. */
function whyNot(text, line) {
  const weight = syllables(text);
  const left = TARGETS[line] - lineSyllables(line);
  if (lines[line].length >= TARGETS[line] || left <= 0) return `line ${line + 1} is full`;
  return `“${text}” has ${plural(weight, "syllable")} · line ${line + 1} has room for ${left}`;
}

let noticeTimer = 0;
function refuse(message = "") {
  if (message) {
    notice.textContent = message;
    notice.classList.remove("hidden");
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => notice.classList.add("hidden"), 2600);
  }
  buzz([8, 50, 8]);
  sound.play("refuse", { gain: 0.8, vary: 0.05 });
  stage.classList.remove("refuse");
  void stage.offsetWidth;   // restart the flash if it is already running
  stage.classList.add("refuse");
}

function returnToBlock(index, delay = 0) {
  const cube = cubes[index];
  if (!cube.inTray && !cube.inFocus) return;
  if (focus.cube === index) focus.cube = -1;
  const inverse = blockRot.clone().invert();
  // A cube that sat out the explosion on a line needs a spot of its own to return to.
  if (exploded && !cube.chaos) unsettle(cube, cubes.filter((other) => other.chaos).map((other) => other.chaos.anchor));
  cube.pos = act(inverse, cube.pos.clone().sub(blockOrigin())).divideScalar(zoom);
  cube.rot = mul(inverse, cube.rot);
  cube.vel = act(inverse, cube.vel).divideScalar(zoom);
  cube.scale /= zoom;
  blockRoot.add(cube.group);
  Object.assign(cube, {
    inTray: false, inFocus: false, delay, targetPos: slotTarget(cube), targetRot: cube.homeRot.clone(), targetScale: 1,
  });
  lines.forEach((line, i) => { lines[i] = line.filter((c) => c !== index); });
  layoutTray();
  publish();
  sound.play("land", { delay: delay + 0.32, gain: 0.55, rate: 0.92 });
}

// ------------------------------------------------- moving a cube between lines

/** The held cube rides just above the finger, lifted toward the camera. */
function followFinger() {
  if (touch.kind !== "drag") return;
  const cube = cubes[touch.cube];
  const nx = (touch.lastX / view.width) * 2 - 1;
  const ny = 1 - (touch.lastY / view.height) * 2;
  cube.targetPos = new THREE.Vector3(nx * view.halfW, ny * view.halfH + 0.75, 1.6);
  cube.targetScale *= 1.14;
}

function beginDrag() {
  if (touch.kind !== "tray" || composing) return;
  if (Math.hypot(touch.lastX - touch.startX, touch.lastY - touch.startY) > HOLD_SLOP) return;
  touch.kind = "drag";
  touch.refused = "";
  cubes[touch.cube].dragging = true;
  buzz(10);
  layoutTray();
}

/** Re-seat the held cube in whichever line and position the finger is over. */
function dragTo(x, y) {
  const index = touch.cube;
  const worldX = ((x / view.width) * 2 - 1) * view.halfW;
  // Judge by where the finger is. The cube floats above it, and people aim with
  // the finger, often overshooting the top line.
  const fingerY = (1 - (y / view.height) * 2) * view.halfH;

  const spacing = Math.abs(rowY[1] - rowY[0]);
  let line = 0;
  for (let i = 1; i < 3; i++) if (Math.abs(fingerY - rowY[i]) < Math.abs(fingerY - rowY[line])) line = i;
  // Anywhere from well above the first line to a little below the third counts.
  const overLine = fingerY < rowY[0] + spacing * 2.2 && fingerY > rowY[2] - spacing * 1.1;

  const from = lines.findIndex((l) => l.includes(index));
  touch.refused = "";
  if (overLine) {
    const text = faceText(index);
    const fits = line === from || hasRoom(line, syllables(text));
    if (fits) {
      // Slot in among the cubes already there, by horizontal position.
      const others = lines[line].filter((c) => c !== index);
      const at = others.filter((c) => cubes[c].targetPos.x < worldX).length;
      const next = [...others.slice(0, at), index, ...others.slice(at)];
      const changed = line !== from || next.some((c, i) => c !== lines[line][i]);
      if (changed) {
        lines[from] = lines[from].filter((c) => c !== index);
        lines[line] = next;
        activeLine = line;
        buzz(4);
        publish();
      }
    } else {
      touch.refused = whyNot(text, line);   // the line is full, or the word is too long for it
    }
  }
  // Show which line is refusing while the cube is still held over it.
  guides.forEach((guide, i) => guide.classList.toggle("refusing", Boolean(touch.refused) && i === line));
  layoutTray();
}

function endDrag() {
  const cube = cubes[touch.cube];
  cube.dragging = false;
  guides.forEach((guide) => guide.classList.remove("refusing"));
  if (touch.refused) refuse(touch.refused);
  else sound.play("land", { delay: 0.1, gain: 0.8, pan: panOf(cube.targetPos.x) });
  layoutTray();
  buzz(6);
  publish();
}

/** Swipe a tray cube to turn it to a neighbouring face. */
function roll(index, dx, dy) {
  const cube = cubes[index];
  const turn = Math.abs(dx) > Math.abs(dy) ? quat(dx > 0 ? 90 : -90, Y) : quat(dy > 0 ? 90 : -90, X);
  const rolled = mul(turn, frontRotation(cube.frontFace));
  let front = 0, bestZ = -Infinity;
  FACE_NORMALS.forEach((normal, f) => {
    const z = act(rolled, normal).z;
    if (z > bestZ) { bestZ = z; front = f; }
  });
  // Turning to a longer word must not push the line past its count.
  const line = lines.findIndex((l) => l.includes(index));
  const change = syllables(cube.faces[front]) - syllables(cube.faces[cube.frontFace]);
  if (line >= 0 && lineSyllables(line) + change > TARGETS[line]) {
    cube.vel.x += Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) * 3 : 0;
    cube.vel.y -= Math.abs(dx) > Math.abs(dy) ? 0 : Math.sign(dy) * 3;
    refuse(`“${cube.faces[front]}” is too long for line ${line + 1}`);
    return;
  }
  cube.frontFace = front;
  cube.targetRot = frontRotation(front);
  buzz(5);
  sound.play("land", { delay: 0.12, gain: 0.4, rate: 1.25, pan: panOf(cube.targetPos.x) });
  publish();
}

function clearTray() {
  cancelFocus();
  let delay = 0;
  for (const line of lines.map((l) => [...l])) {
    for (const index of line) {
      returnToBlock(index, delay);
      delay += 0.035;
    }
  }
  activeLine = 0;
  publish();
}

function shuffle() {
  if (composing) return;
  cancelFocus();
  const inBlock = cubes.filter((cube) => !cube.inTray);
  const newSlots = inBlock.map((cube) => cube.slot).sort(() => Math.random() - 0.5);
  if (exploded) scatter();   // shuffling the debris throws it somewhere new
  inBlock.forEach((cube, n) => {
    // Loosen: drift outward, then spring into the new slot and facing.
    const outward = cube.pos.clone()
      .add(new THREE.Vector3(Math.random() * 0.6 - 0.3, Math.random() * 0.6 - 0.3, Math.random() * 0.6 - 0.3))
      .normalize();
    cube.vel.addScaledVector(outward, 3.5 + Math.random() * 3);
    cube.delay = 0.16 + Math.random() * 0.32;
    cube.slot = newSlots[n];
    cube.homeRot = randomHomeRotation();
    cube.targetPos = slotTarget(cube);
    cube.targetRot = cube.homeRot.clone();
  });
  spin.x += Math.random() < 0.5 ? 3.2 : -3.2;
  spin.y += Math.random() - 0.5;
  idleTime = 0;
  buzz(12);
  // The cubes are in motion for about 0.9 s and busiest half-way; the recording
  // is cut to match, with a few last clacks as the block closes up.
  sound.play("shuffle", { gain: 1, vary: 0.06 });
  sound.patter(5, { delay: 0.5, spread: 0.3, gain: 0.3 });
}

/** Blow the lattice apart, or draw it back together. */
function toggleExplode() {
  if (composing) return;
  cancelFocus();
  exploded = !exploded;
  if (exploded) scatter();
  for (const cube of cubes) {
    if (cube.inTray) continue;
    cube.targetPos = slotTarget(cube);
    cube.targetRot = cube.homeRot.clone();
    if (exploded) {
      // A blast: every cube is flung its own way at its own moment.
      cube.vel.add(new THREE.Vector3().randomDirection().multiplyScalar(6 + Math.random() * 12));
      cube.delay = Math.random() * 0.14;
    } else {
      cube.delay = Math.random() * 0.25;
    }
  }
  panTarget.set(0, 0, 0);
  setZoom(exploded ? EXPLODED_ZOOM : 1);
  spin.x += exploded ? 1.2 : -1.2;
  idleTime = 0;
  buzz(exploded ? [10, 30, 16] : 12);
  if (exploded) {
    sound.play("explode", { gain: 1, vary: 0.05 });
  } else {
    // The block closes in about half a second: a run of clacks as the cubes
    // arrive, then one firm knock as the last of them seat.
    sound.patter(12, { delay: 0.1, spread: 0.3, gain: 0.4 });
    sound.play("gather", { delay: 0.42, gain: 1, vary: 0.05 });
  }
  explodeButton.classList.toggle("on", exploded);
  explodeButton.setAttribute("aria-label", exploded ? "Reassemble the block" : "Explode the block");
  explodeButton.setAttribute("aria-pressed", String(exploded));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Compose a haiku automatically and fly its cubes out one by one. */
async function compose() {
  if (composing) return;
  composing = true;
  clearTray();
  idleTime = 0;
  publish();
  // Haiku come from the prewritten library, so there is nothing to wait for
  // beyond a beat for the cleared cubes to fly home. The rule-based composer
  // covers an empty or unusable library.
  const fromLibrary = validPlan(nextFromLibrary());
  const plan = fromLibrary ?? composeHaiku(cubes.map((cube) => cube.faces));
  lastComposer = fromLibrary ? "library" : "rules";
  await sleep(650);
  for (const [line, picks] of plan.entries()) {
    for (const item of picks) {
      pick(item.cube, item.face, line);
      await sleep(170);
    }
    await sleep(160);
  }
  composing = false;
  publish();
}

let lastComposer = "";

/** Accepts a server plan only if it names real, distinct cube faces. */
function validPlan(plan) {
  if (!Array.isArray(plan) || plan.length !== 3) return null;
  const seen = new Set();
  for (const [i, line] of plan.entries()) {
    if (!Array.isArray(line) || line.length === 0 || line.length > TARGETS[i]) return null;
    for (const item of line) {
      const ok = Number.isInteger(item?.cube) && Number.isInteger(item?.face)
        && cubes[item.cube] && item.face >= 0 && item.face < 6 && cubes[item.cube].faces[item.face];
      if (!ok || seen.has(item.cube)) return null;
      seen.add(item.cube);
    }
    // Only an exact 5-7-5 is shown.
    const count = line.reduce((sum, item) => sum + syllables(cubes[item.cube].faces[item.face]), 0);
    if (count !== TARGETS[i]) return null;
  }
  return plan;
}

/** Used when the reading service cannot be reached. */
function localReading(poem) {
  const words = poem.join(" ").toLowerCase().split(" ").filter((w) => w.length > 3 && /^[a-z]+$/.test(w));
  if (!words.length) return "A quiet beginning, waiting for its next word.";
  const standout = words.reduce((a, b) => (b.length > a.length ? b : a));
  const first = words[0], last = words.at(-1);
  const meaning = first === last
    ? `Everything here leans toward ${first}, and lets it stand alone.`
    : `It starts with ${first} and comes to rest on ${last}: a small moment, noticed before it passes.`;
  return `${meaning} Your choice of “${standout}” is what makes it yours.`;
}

/** Ask what the current haiku expresses and show it under the third line. */
async function unfold() {
  if (unfolding || reading || composing || pickedCount() < 2) return;
  const poem = lines.map((line) => line.map(faceText).filter(Boolean).join(" "));
  const askedFor = readingFor;
  unfolding = true;
  buzz(5);
  publish();
  const text = await callApi("/api/unfold", { lines: poem.filter(Boolean) })
    .then((data) => (typeof data.paragraph === "string" && data.paragraph ? data.paragraph : null))
    .catch(() => null) ?? localReading(poem);
  // Ignore the answer if the haiku changed while it was being read.
  if (!unfolding || readingFor !== askedFor) return;
  unfolding = false;
  reading = text;
  // Each word fades in a beat after the one before it.
  readingText.replaceChildren(...text.split(" ").flatMap((word, i) => {
    const span = document.createElement("span");
    span.textContent = word;
    span.style.animationDelay = `${i * 70}ms`;
    return [span, " "];
  }));
  readingText.setAttribute("aria-label", text);
  publish();
}

// --------------------------------------------------------------------- about

const about = document.getElementById("about");
const aboutButton = document.getElementById("about-button");
const aboutClose = document.getElementById("about-close");

function showAbout(open) {
  about.classList.toggle("hidden", !open);
  (open ? aboutClose : aboutButton).focus({ preventScroll: true });
}
aboutButton.addEventListener("click", () => showAbout(true));
aboutClose.addEventListener("click", () => showAbout(false));
// Tapping the dimmed surround, or pressing Escape, closes it too.
about.addEventListener("click", (event) => { if (event.target === about) showAbout(false); });
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !about.classList.contains("hidden")) showAbout(false);
});

// --------------------------------------------------------------------- sound

const soundButton = document.getElementById("sound");
function showSoundState() {
  soundButton.classList.toggle("off", sound.isMuted());
  soundButton.setAttribute("aria-label", sound.isMuted() ? "Turn sound on" : "Turn sound off");
  soundButton.setAttribute("aria-pressed", String(!sound.isMuted()));
}
soundButton.addEventListener("click", () => {
  sound.setMuted(!sound.isMuted());
  showSoundState();
  if (!sound.isMuted()) sound.play("land", { gain: 0.7 });
});
showSoundState();
// Browsers only allow sound once the page has been touched.
for (const type of ["pointerdown", "keydown"]) {
  window.addEventListener(type, () => sound.unlock(), { capture: true, passive: true });
}

// ---------------------------------------------------------------------- boot

guides.forEach((guide, i) => guide.addEventListener("click", () => { activeLine = i; publish(); }));
clearButton.addEventListener("click", clearTray);
shuffleButton.addEventListener("click", shuffle);
composeButton.addEventListener("click", compose);
explodeButton.addEventListener("click", toggleExplode);

// Thirty seconds in, if the block has never been burst, a small tip points at
// the button. It shows once, and never again once someone has tried it.
const explodeTip = document.getElementById("explode-tip");
const TRIED = "haikai.exploded";
const tried = () => { try { return localStorage.getItem(TRIED) === "1"; } catch { return false; } };
function hideExplodeTip() {
  explodeTip.classList.add("hidden");
  explodeButton.classList.remove("beckon");
}
explodeButton.addEventListener("click", () => {
  hideExplodeTip();
  try { localStorage.setItem(TRIED, "1"); } catch { /* private mode */ }
});
function offerExplodeTip() {
  if (exploded || tried()) return;
  // Not over the about page or mid-compose: wait a little and look again.
  if (composing || !document.getElementById("about").classList.contains("hidden")) {
    setTimeout(offerExplodeTip, 4000);
    return;
  }
  explodeTip.classList.remove("hidden");
  explodeButton.classList.add("beckon");
  setTimeout(hideExplodeTip, 8000);
}
if (!FILM && !tried()) setTimeout(offerExplodeTip, 30000);
unfoldButton.addEventListener("click", unfold);

// The cube faces are drawn to canvases, so the face font must be ready first.
try { await document.fonts.load('bold 40px HaikaiCondensed'); } catch { /* fall back to the next font */ }

buildCubes();
layout();
publish();
new ResizeObserver(layout).observe(canvas);

let last = performance.now();
function frame(now) {
  tick((now - last) / 1000);
  last = now;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
if (FILM) document.body.classList.add("film");
else requestAnimationFrame(frame);

// For tests and debugging from the console.
window.haikai = {
  cubes, lines, view, tick, pick, shuffle, compose, clearTray, unfold, setZoom, focusCube, focus, toggleExplode, exploded: () => exploded, sound,
  zoom: () => zoom,
  reading: () => reading, composer: () => lastComposer,
  render: () => renderer.render(scene, camera),
  text: () => lines.map((line) => line.map(faceText).filter(Boolean).join(" ")),
};

// --------------------------------------------------------------------- film

if (FILM) {
  const ripple = document.createElement("div");
  ripple.id = "film-tap";
  const curtain = document.createElement("div");
  curtain.id = "film-curtain";
  curtain.innerHTML = '<div><p class="mark">haikai</p><p class="kanji" lang="ja">俳諧</p><p class="soon">soon on the App Store</p></div>';
  stage.append(ripple);
  document.body.append(curtain);

  window.haikai.film = {
    camera, scene, spin, FACE_NORMALS,
    frontRotation, faceText, quat, X, Y, Z,
    get blockRot() { return blockRot; },
    set blockRot(q) { blockRot = q; },
    get blockOrigin() { return blockOrigin(); },
    /** Advance the world by dt seconds and draw it. */
    step(dt) {
      tick(dt);
      renderer.render(scene, camera);
    },
    /** Screen position, in CSS pixels, of a cube. */
    screenOf(index) {
      const v = cubes[index].group.getWorldPosition(new THREE.Vector3()).project(camera);
      return { x: (v.x + 1) / 2 * view.width, y: (1 - v.y) / 2 * view.height };
    },
    /** A soft ring where a finger touches. */
    tap(x, y) {
      ripple.style.left = `${x}px`;
      ripple.style.top = `${y}px`;
      ripple.classList.remove("on");
      void ripple.offsetWidth;
      ripple.classList.add("on");
    },
    hideInterface(hidden) { stage.classList.toggle("film-bare", hidden); },
    curtain(state) { curtain.className = state; },   // "", "black" or "card"
    /** Set the black curtain's opacity directly, frame by frame. */
    fade(value) { curtain.style.transition = "none"; curtain.style.opacity = String(value); },
    /** Set the end card's words directly, frame by frame: 0 hidden, 1 shown. */
    card(value) {
      const words = curtain.firstElementChild;
      words.style.transition = "none";
      words.style.opacity = String(value);
      words.style.transform = `translateY(${(1 - value) * 8}px)`;
    },
  };
}

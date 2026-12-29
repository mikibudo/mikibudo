import * as THREE from 'three';
import { SYSTEMS, SHIPS } from './data.js';
import * as S from './state.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { makeShip, makeStation, makeRocks, setThrust } from './models.js';
import { makePlanet, makeSky } from './planets.js';
import { makeFx, sprite } from './fx.js';
import { createUI } from './ui.js';
import { createWalk } from './walk.js';
import { createTouch } from './touch.js';
import { createNet, cleanName } from './net.js';
import { encodeBase } from './base.js';

const SAVE_KEY = 'starfarer-save-v1';
const DOCK_RANGE = 220;
const SAFE_RANGE = 350; // no player damage this close to a station
const ARENA_SIZE = 1500;
const PVP_BOUNTY = 2500;
const $ = (id) => document.getElementById(id);
const V = THREE.Vector3;
const FORWARD = new V(0, 0, -1);

// Phones get smaller textures and buffers so they stay fast and do not run out of memory.
const PHONE = matchMedia('(hover: none) and (pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, 1, 0.5, 40000);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: PHONE ? 2 : 4 }));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.6, 1);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
composer.addPass(bloom);
composer.addPass(new OutputPass());

let walk = null;
// Lowers the resolution, then the glow, if the computer cannot keep up.
const quality = { level: PHONE ? 1 : 0, slow: 0, locked: false };
// Widen the view on tall screens so the ship and its surroundings still fit.
const baseFov = () => Math.min(95, Math.max(65, (2 * Math.atan(Math.tan(0.46) / (innerWidth / innerHeight)) * 180) / Math.PI));
function resize() {
  const ratio = Math.min(devicePixelRatio, [2, 1.25, 1, 0.75][quality.level]);
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(ratio);
  composer.setSize(innerWidth, innerHeight);
  bloom.enabled = quality.level < 3;
  camera.aspect = innerWidth / innerHeight;
  camera.fov = baseFov();
  camera.updateProjectionMatrix();
  walk?.resize();
}
function watchSpeed(ms) {
  if (quality.locked || document.hidden || ms > 500) return;
  quality.slow = Math.max(0, quality.slow + (ms > 30 ? 1 : -1));
  if (quality.slow > 60 && quality.level < 3) { quality.level += 1; quality.slow = 0; resize(); }
}
addEventListener('resize', resize);
resize();

const SUN_POS = new V(600, 900, 7000);
const sunDir = SUN_POS.clone().normalize();
scene.add(new THREE.AmbientLight(0x8899bb, 0.12));
const sun = new THREE.DirectionalLight(0xffffff, 3.6);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(PHONE ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 10, far: 200 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);

// Stars follow the camera so they never get closer.
const starfield = new THREE.Group();
for (const [count, size, power] of [[5200, 1.1, 0.7], [900, 1.8, 1.4], [110, 2.8, 4]]) {
  const pos = [], col = [];
  for (let i = 0; i < count; i++) {
    const v = new V().randomDirection();
    pos.push(v.x * 15000, v.y * 15000, v.z * 15000);
    const c = new THREE.Color([0xffffff, 0xbfd4ff, 0xffe2bd, 0x9fc0ff][i % 4]).multiplyScalar(power * (0.35 + Math.random() * 0.65));
    col.push(c.r, c.g, c.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  starfield.add(new THREE.Points(geo, new THREE.PointsMaterial({ size: size * Math.min(devicePixelRatio, 2), sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false })));
}
scene.add(starfield);
const fx = makeFx(scene);
let sky = null;
let rocks = [];

let G;
let home;
let world = new THREE.Group();
let stations = [];
let enemies = [];
let bolts = [];
scene.add(world);

const player = { pos: new V(), quat: new THREE.Quaternion(), speed: 0, throttle: 0, hull: 1, shield: 1, cool: 0, lastHit: -99, mesh: null };
let mode = 'menu'; // menu | flight | docked | quantum | map | dead
let target = 0;
let quantum = null;
let clock = 0;
let ambush = 30;
let arena = null; // the ship you borrowed for the arena, or null
let shieldedUntil = 0;
let lastFoe = { id: null, name: '', at: -99 };
let lastSent = 0;
const remotes = new Map(); // pilot id -> ship on screen
const paidFor = new Map(); // pilot id -> when their last bounty was paid
const myShip = () => arena || S.activeShip(G);
const inFlight = () => mode === 'flight' || mode === 'map';
const keys = new Set();
const mouse = { x: 0, y: 0, down: false };

const touch = createTouch({
  steer: (x, y) => { mouse.x = x; mouse.y = y; },
  fire: (v) => { mouse.down = v; },
  boost: (v) => { if (v) keys.add('ShiftLeft'); else keys.delete('ShiftLeft'); },
  throttle: (v) => { player.throttle = v; },
  action: command,
});
const hint = (press, tap) => (touch.on ? tap : press);

const ui = createUI({
  touch: () => touch.on,
  game: () => G,
  changed: () => { save(); refreshShipMesh(); if (walk.place) walk.refreshShip(); },
  walking: () => Boolean(walk.place),
  walkStation: () => goWalk('station'),
  walkBase: () => goWalk('base'),
  visit: visitBase,
  visits: () => G.visits !== false,
  toggleVisits: () => { G.visits = G.visits === false; save(); },
  launch,
  travel: startQuantum,
  jump,
  shipImage,
  closeMap: () => { mode = 'flight'; },
  net: () => net,
  name: () => net.own.n,
  setName,
  enterArena,
  leaveArena,
  intercept,
  reset: () => { start(S.newGame()); save(); },
});

walk = createWalk({
  renderer, sunDir, phone: PHONE,
  sky: () => sky,
  sunColor: () => sun.color,
  seed: (i) => systemSeed(G.system) + i * 5.3,
  where: () => ({ system: G.system, index: G.station }),
  shipType: () => S.activeShip(G).type,
  base: () => G.base,
  walkers: () => { const key = placeKey(); return [...net.pilots.values()].filter((p) => p.walk?.key === key); },
  save,
  touch: () => touch.on,
  menuOpen: () => !$('panel').hidden,
  openTab: (tab) => ui.openStation(tab),
  goBase: () => goWalk('base'),
  goStation: () => goWalk('station'),
  leave: endWalk,
  launch: () => { stopWalk(); launch(); },
});

// Which place on foot you are in. Players with the same key see each other.
const placeKey = () => (walk.place === 'station' ? `s:${G.system}:${G.station}` : `b:${visiting ? visiting.id : net.me}`);

let visiting = null; // the player whose base you are in, or on the way to
function stopVisit() { const v = visiting; visiting = null; v?.leave?.(); }
function visitBase(id) {
  const p = net.pilots.get(id);
  if (!p || !['docked', 'walk'].includes(mode)) return;
  stopVisit();
  const v = { id, name: p.name, pieces: null, leave: null };
  visiting = v;
  ui.message(`Taking the shuttle to ${v.name}'s base…`);
  v.leave = net.visit(id, (list) => {
    if (visiting !== v) return;
    const first = !v.pieces;
    v.pieces = list;
    if (!first) walk.refreshBase();
    else if (['docked', 'walk'].includes(mode)) goWalk('base', v);
    else stopVisit();
  }, () => {
    if (visiting !== v) return;
    const inside = walk.host === v;
    stopVisit();
    if (!inside) { ui.message(`${v.name}'s base cannot be visited right now.`); return; }
    goWalk('station');
    walk.say(`${v.name}'s base has closed, so the shuttle brought you back.`);
  });
}

function goWalk(where, host = null) {
  if (visiting !== host) stopVisit();
  ui.close();
  mode = 'walk';
  walk.enter(where, host);
  renderPass.scene = walk.scene;
  renderPass.camera = walk.camera;
  bloom.strength = 0.18; // softer glow indoors
}
function stopWalk() {
  stopVisit();
  if (!walk.place) return;
  walk.exit();
  renderPass.scene = scene;
  renderPass.camera = camera;
  bloom.strength = 0.55;
  mode = 'docked';
}
function endWalk() { stopWalk(); ui.openStation(); }

const net = createNet({
  onChange: () => ui.pilotsChanged(),
  onDamage(pilot, amount) {
    if (!inFlight() || isSafe() || pilot.system !== G.system) return;
    lastFoe = { id: pilot.id, name: pilot.name, at: clock };
    fx.spark(player.pos, 9, player.shield > 0 ? 0x58b8ff : 0xff8a40);
    hitPlayer(amount);
  },
  onShots(pilot, count) {
    const m = remotes.get(pilot.id);
    if (!m) return;
    const guns = SHIPS[pilot.type].guns === 4 ? [-3.5, -1.8, 1.8, 3.5] : [-2.5, 2.5];
    for (let i = 0; i < count; i++) fire('pilot', m.mesh.position, m.mesh.quaternion, 0, guns);
  },
  onKill(pilot, killer, mine) {
    const m = remotes.get(pilot.id);
    if (m) fx.explode(m.mesh.position, 14);
    let extra = '';
    // One bounty per pilot every two minutes, so it cannot be farmed.
    if (mine && !arena && clock - (paidFor.get(pilot.id) ?? -999) > 120) {
      paidFor.set(pilot.id, clock);
      G.credits += PVP_BOUNTY;
      save();
      extra = ` Bounty: ${PVP_BOUNTY.toLocaleString('en-US')} cr`;
    }
    ui.message(`${killer} destroyed ${pilot.name}.${extra}`);
  },
  onLeft: dropRemote,
});
try { net.own.n = cleanName(localStorage.getItem('starfarer-name') || `Pilot ${100 + Math.floor(Math.random() * 900)}`); } catch { /* storage unavailable */ }

function setName(v) {
  net.own.n = cleanName(v);
  try { localStorage.setItem('starfarer-name', net.own.n); } catch { /* storage unavailable */ }
}

const isSafe = () => clock < shieldedUntil || (!arena && nearest().d < SAFE_RANGE);

function dropRemote(id) {
  const m = remotes.get(id);
  if (!m) return;
  scene.remove(m.mesh);
  disposeTree(m.mesh);
  remotes.delete(id);
}

const pilotsHere = () => [...net.pilots.values()].filter((p) => p.flying && p.system === G.system);

function updateRemotes(dt) {
  const here = new Set();
  if (!['docked', 'menu', 'walk'].includes(mode)) for (const p of pilotsHere()) {
    here.add(p.id);
    let m = remotes.get(p.id);
    if (m && m.type !== p.type) { dropRemote(p.id); m = null; }
    const quat = new THREE.Quaternion(...p.quat);
    // Carry the ship forward from its last report to hide network delay.
    const age = Math.min(0.6, (performance.now() - p.at) / 1000);
    const goal = new V(...p.pos).addScaledVector(FORWARD.clone().applyQuaternion(quat), p.speed * age);
    if (!m) {
      m = { type: p.type, mesh: makeShip(p.type, SHIPS[p.type].color) };
      m.mesh.position.copy(goal);
      m.mesh.quaternion.copy(quat);
      scene.add(m.mesh);
      remotes.set(p.id, m);
    }
    const k = 1 - Math.exp(-dt * 12);
    if (m.mesh.position.distanceTo(goal) > 200) m.mesh.position.copy(goal);
    else m.mesh.position.lerp(goal, k);
    m.mesh.quaternion.slerp(quat, k);
    m.pilot = p;
    setThrust(m.mesh, p.speed / SHIPS[p.type].speed, clock);
  }
  for (const id of [...remotes.keys()]) if (!here.has(id)) dropRemote(id);
}

function shareState(now) {
  if (now - lastSent < 66) return;
  lastSent = now;
  const st = S.stats(myShip());
  const round = (v, k) => Math.round(v * k) / k;
  net.send({
    s: G.system, t: myShip().type, m: (inFlight() || mode === 'quantum') && !document.hidden ? 1 : 0,
    p: player.pos.toArray().map((v) => round(v, 10)), q: player.quat.toArray().map((v) => round(v, 1000)),
    w: walk.place && !document.hidden ? { k: placeKey(), p: walk.me.pos.toArray().map((v) => round(v, 100)), y: round(walk.me.yaw, 100) } : null,
    v: mode === 'flight' ? Math.round(player.speed) : 0,
    hp: Math.max(0, Math.round((player.hull / st.hull) * 100)), sh: Math.round((player.shield / st.shield) * 100),
  });
}
document.addEventListener('visibilitychange', () => { lastSent = 0; shareState(performance.now()); });

function arenaSpawn() {
  player.pos.randomDirection().multiplyScalar(500 + Math.random() * 300);
  player.pos.y *= 0.3;
  player.pos.add(stations[0].pos);
  // Never start inside the planet.
  const away = player.pos.clone().sub(stations[0].center);
  if (away.length() < stations[0].radius + 150) player.pos.copy(stations[0].center).addScaledVector(away.normalize(), stations[0].radius + 150);
  player.quat.setFromUnitVectors(FORWARD, stations[0].pos.clone().sub(player.pos).normalize());
  player.speed = 0;
  player.throttle = 0.4;
  shieldedUntil = clock + 4;
  lastFoe = { id: null, name: '', at: -99 };
  mode = 'flight';
  ambush = 12;
  refreshShipMesh();
}

function enterArena(type) {
  if (!Object.hasOwn(SHIPS, type)) return;
  stopWalk();
  const fresh = !arena;
  arena = S.newShip(type);
  if (fresh) { net.resetScore(); G.system = 'arena'; loadSystem('arena'); }
  arenaSpawn();
  ui.message(`Welcome to the Arena. Destroy other pilots! ${hint('Press N', 'Tap Map')} for scores.`);
}

function leaveArena() {
  arena = null;
  start(G);
  save();
}

// Travel to another pilot in the same system.
function intercept(id) {
  const p = net.pilots.get(id);
  if (!p || !p.flying || p.system !== G.system) { mode = 'flight'; ui.message('That pilot is no longer in this system.'); return; }
  const at = new V(...p.pos);
  const back = player.pos.clone().sub(at).normalize();
  quantumTo(at.clone().addScaledVector(back, 450), at, p.name);
}

// Small pictures of each ship for the shipyard.
const pictures = {};
function shipImage(type) {
  if (pictures[type]) return pictures[type];
  const w = 320, h = 180;
  const rt = new THREE.WebGLRenderTarget(w, h, { samples: 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const studio = new THREE.Scene();
  studio.environment = scene.environment;
  studio.environmentIntensity = 1.5;
  const key = new THREE.DirectionalLight(0xffffff, 4);
  key.position.set(-3, 5, -4);
  studio.add(key, new THREE.AmbientLight(0xaabbdd, 0.8));
  const ship = makeShip(type, SHIPS[type].color);
  setThrust(ship, 0, 0);
  studio.add(ship);
  const size = new THREE.Box3().setFromObject(ship).getSize(new V()).length();
  const cam = new THREE.PerspectiveCamera(28, w / h, 0.1, 500);
  cam.position.set(-0.75, 0.55, -1).normalize().multiplyScalar(size * 1.75);
  cam.lookAt(0, 0, 0);
  const oldColor = renderer.getClearColor(new THREE.Color()), oldAlpha = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);
  renderer.setRenderTarget(rt);
  renderer.clear();
  renderer.render(studio, cam);
  const data = new Uint8Array(w * h * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, w, h, data);
  renderer.setRenderTarget(null);
  renderer.setClearColor(oldColor, oldAlpha);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const img = new ImageData(w, h);
  // Pixels arrive bottom row first, in linear light.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const from = ((h - 1 - y) * w + x) * 4, to = (y * w + x) * 4;
    for (let k = 0; k < 3; k++) img.data[to + k] = 255 * (data[from + k] / 255) ** (1 / 2.2);
    img.data[to + 3] = data[from + 3];
  }
  c.getContext('2d').putImageData(img, 0, 0);
  rt.dispose();
  disposeTree(ship);
  return (pictures[type] = c.toDataURL());
}

function save() {
  net.shareBase(G.visits === false ? null : encodeBase(G.base));
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(G)); } catch { /* storage unavailable */ }
}

function refreshShipMesh() {
  if (player.mesh) { scene.remove(player.mesh); disposeTree(player.mesh); }
  const type = myShip().type;
  player.mesh = makeShip(type, SHIPS[type].color);
  scene.add(player.mesh);
  const st = S.stats(myShip());
  player.hull = st.hull;
  player.shield = st.shield;
}

function disposeTree(root) {
  root.traverse((o) => {
    if (!o.isMesh || o.geometry.userData.shared) return;
    o.geometry.dispose();
    o.material.dispose();
  });
}

const systemSeed = (id) => 1 + Object.keys(SYSTEMS).indexOf(id) * 13.7;
function loadSystem(id) {
  scene.remove(world);
  for (const st of stations) st.model.userData.dispose();
  disposeTree(world);
  world = new THREE.Group();
  scene.add(world);
  clearCombat();
  const sys = SYSTEMS[id];
  const seed = systemSeed(id);
  sky?.dispose();
  sky = makeSky(renderer, sys, seed, sunDir, PHONE ? 512 : 1024);
  scene.background = sky.background;
  scene.environment = sky.environment;
  const star = new THREE.Mesh(new THREE.SphereGeometry(330, 48, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(sys.star).lerp(new THREE.Color(0xffffff), 0.5).multiplyScalar(9) }));
  star.position.copy(SUN_POS);
  const halo = sprite(sys.star, 0.9, 5200);
  halo.position.copy(SUN_POS);
  world.add(star, halo);
  sun.color.set(sys.star).lerp(new THREE.Color(0xffffff), 0.6);
  stations = sys.planets.map((p, i) => {
    const center = new V(...p.pos);
    const planet = makePlanet(renderer, p, seed + i * 5.3, sunDir, PHONE ? 1024 : 2048);
    planet.position.copy(center);
    world.add(planet);
    const mesh = makeStation();
    // Put the station on the side of the planet facing the system centre.
    mesh.position.copy(center).addScaledVector(center.clone().normalize(), -(p.radius + 170));
    world.add(mesh);
    return { index: i, name: p.station.name, planet: p.name, mesh, model: planet, pos: mesh.position, center, radius: p.radius };
  });
  // An asteroid belt around the last planet.
  let s = seed * 1000;
  const rnd = () => { s = (s * 16807 + 11) % 2147483647; return s / 2147483647; };
  const last = stations.at(-1);
  const belt = makeRocks(420, last.center, last.radius + 520, rnd);
  // Leave the docking area clear.
  rocks = belt.rocks.filter((k, i) => {
    if (k.pos.distanceTo(last.pos) > 330) return true;
    belt.mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    return false;
  });
  world.add(belt.mesh);
}

function placeAtStation(i) {
  const st = stations[i];
  const out = st.pos.clone().sub(st.center).normalize();
  player.pos.copy(st.pos).addScaledVector(out, 110);
  player.quat.setFromUnitVectors(FORWARD, out);
  player.speed = 0;
  player.throttle = 0;
}

function dock() {
  G.station = nearest().st.index;
  G.day += 1;
  home = { system: G.system, station: G.station };
  G.home = home;
  clearCombat();
  placeAtStation(G.station);
  mode = 'docked';
  refreshShipMesh();
  save();
  ui.openStation();
}

function launch() {
  stopWalk();
  mode = 'flight';
  player.throttle = 0.3;
  target = (G.station + 1) % stations.length;
  ambush = 25;
  ui.message(`Launched from ${stations[G.station].name}. ${hint('Press N', 'Tap Map')} for the star map.`);
}

function nearest() {
  let best = null;
  for (const st of stations) {
    const d = st.pos.distanceTo(player.pos);
    if (!best || d < best.d) best = { st, d };
  }
  return best;
}

const threatened = () => enemies.some((e) => e.pos.distanceTo(player.pos) < 900);

function startQuantum(i) {
  const st = stations[i];
  const out = st.pos.clone().sub(st.center).normalize();
  const end = st.pos.clone().addScaledVector(out, 180);
  target = i;
  quantumTo(end, st.pos, st.name);
}

function quantumTo(end, look, label) {
  if (threatened()) { ui.message('Quantum drive blocked: pirates are too close.'); mode = 'flight'; return; }
  if (end.distanceTo(player.pos) < 400) { ui.message(`${label} is already close.`); mode = 'flight'; return; }
  clearCombat();
  quantum = { label, start: player.pos.clone(), end, t: 0, face: new THREE.Quaternion().setFromUnitVectors(FORWARD, look.clone().sub(end).normalize()) };
  player.quat.setFromUnitVectors(FORWARD, end.clone().sub(player.pos).normalize());
  mode = 'quantum';
  ui.message(`Quantum travel to ${label}…`);
}

function jump(id) {
  if (!SYSTEMS[G.system].links.includes(id)) return;
  if (threatened()) { ui.message('Jump drive blocked: pirates are too close.'); mode = 'flight'; return; }
  G.system = id;
  loadSystem(id);
  player.pos.set(0, 0, 0);
  player.quat.setFromUnitVectors(FORWARD, stations[0].pos.clone().normalize());
  player.speed = 0;
  target = 0;
  mode = 'flight';
  ambush = 8;
  ui.message(`Arrived in ${SYSTEMS[id].name}. ${hint('Press J', 'Tap Travel')} to go to a station.`);
}

function clearCombat() {
  for (const e of enemies) { scene.remove(e.mesh); disposeTree(e.mesh); }
  for (const b of bolts) scene.remove(b.mesh);
  fx.clear();
  enemies = []; bolts = [];
}

function spawnPirates() {
  const danger = SYSTEMS[G.system].danger;
  const count = 1 + Math.floor(Math.random() * Math.min(danger, 3));
  const types = ['sparrow', 'sparrow', 'kestrel', 'kestrel', 'warden'];
  for (let i = 0; i < count; i++) {
    const type = types[Math.floor(Math.random() * (danger + 1))];
    const base = SHIPS[type];
    const scale = 0.55 + danger * 0.1;
    const mesh = makeShip(type, 0x9c1c14, true);
    const pos = new V().randomDirection().multiplyScalar(500 + Math.random() * 200).add(player.pos);
    scene.add(mesh);
    enemies.push({
      mesh, pos, quat: new THREE.Quaternion().setFromUnitVectors(FORWARD, player.pos.clone().sub(pos).normalize()),
      hp: (base.hull + base.shield) * scale * 0.6, max: (base.hull + base.shield) * scale * 0.6,
      speed: base.speed * 0.55, turn: base.turn * 0.55, damage: base.damage * scale,
      cool: 2, breaking: false, name: `Pirate ${base.name}`, bounty: Math.round((arena ? 0 : 300 + base.price * 0.015) * danger),
    });
  }
  ui.message(`Warning: ${count} pirate ship${count > 1 ? 's' : ''} incoming!`);
}

const boltGeo = new THREE.CapsuleGeometry(0.16, 9, 4, 8).rotateX(Math.PI / 2);
const boltMats = { player: new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3dff9a).multiplyScalar(5) }), pilot: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa020).multiplyScalar(5) }), enemy: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3a20).multiplyScalar(6) }) };
function fire(owner, pos, quat, damage, offsets) {
  for (const x of offsets) {
    const mesh = new THREE.Mesh(boltGeo, boltMats[owner]);
    mesh.position.set(x, -0.5, -4).applyQuaternion(quat).add(pos);
    mesh.quaternion.copy(quat);
    scene.add(mesh);
    bolts.push({ owner, mesh, vel: FORWARD.clone().applyQuaternion(quat).multiplyScalar(700), damage, life: 1.4 });
  }
}

function hitPlayer(amount) {
  player.lastHit = clock;
  const soaked = Math.min(player.shield, amount);
  player.shield -= soaked;
  player.hull -= amount - soaked;
  $('flash').style.opacity = 0.35;
  if (player.hull <= 0 && mode !== 'dead') {
    mode = 'dead';
    fx.explode(player.pos, 16);
    player.mesh.visible = false;
    const by = clock - lastFoe.at < 10 ? lastFoe : null;
    if (by) net.died(by.id);
    if (arena) {
      ui.arenaDeath(by?.name, () => arenaSpawn());
      return;
    }
    const fee = S.destroyed(G, home);
    save();
    ui.dead(fee, stationName(home), by?.name, () => {
      loadSystem(G.system);
      placeAtStation(G.station);
      mode = 'docked';
      refreshShipMesh();
      save();
      ui.openStation();
    });
  }
}
const stationName = (h) => SYSTEMS[h.system].planets[h.station].station.name;

// Segment-to-point test so fast bolts cannot skip through a ship.
const seg = new THREE.Line3();
const closest = new V();
function crosses(from, to, center, radius) {
  seg.set(from, to);
  seg.closestPointToPoint(center, true, closest);
  return closest.distanceTo(center) < radius;
}

// A thumb is less exact than a mouse, so touch shots bend slightly to a target near the crosshair.
function assistedAim() {
  const ahead = FORWARD.clone().applyQuaternion(player.quat);
  let best = null, small = 0.09;
  const foes = [...enemies.map((e) => [e.pos, e.quat, e.speed]), ...[...remotes.values()].map((m) => [m.mesh.position, m.mesh.quaternion, m.pilot.speed])];
  for (const [pos, quat, speed] of foes) {
    const dist = pos.distanceTo(player.pos);
    if (dist > 800) continue;
    const to = FORWARD.clone().applyQuaternion(quat).multiplyScalar((speed * dist) / 700).add(pos).sub(player.pos).normalize();
    const angle = to.angleTo(ahead);
    if (angle < small) { small = angle; best = to; }
  }
  return best ? new THREE.Quaternion().setFromUnitVectors(ahead, best).multiply(player.quat) : player.quat;
}

function updateFlight(dt) {
  const st = S.stats(myShip());
  const turn = st.turn * dt;
  const dead = touch.on ? 0.015 : 0.06;
  const axis = (v) => (Math.abs(v) < dead ? 0 : v);
  let yaw = -axis(mouse.x);
  let pitch = -axis(mouse.y);
  if (keys.has('ArrowLeft')) yaw = 1;
  if (keys.has('ArrowRight')) yaw = -1;
  if (keys.has('ArrowUp')) pitch = 1;
  if (keys.has('ArrowDown')) pitch = -1;
  const roll = (keys.has('KeyA') ? 1 : 0) - (keys.has('KeyD') ? 1 : 0);
  player.quat.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch * turn, yaw * turn, roll * turn * 1.4, 'YXZ'))).normalize();

  if (keys.has('KeyW')) player.throttle = Math.min(1, player.throttle + dt * 0.8);
  if (keys.has('KeyS')) player.throttle = Math.max(0, player.throttle - dt * 0.8);
  const boost = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 2 : 1;
  player.speed += (player.throttle * st.speed * boost - player.speed) * Math.min(1, dt * 1.8);
  player.pos.addScaledVector(FORWARD.clone().applyQuaternion(player.quat), player.speed * dt);

  // Keep ships out of planets.
  for (const s of stations) {
    const away = player.pos.clone().sub(s.center);
    if (away.length() < s.radius + 8) {
      player.pos.copy(s.center).addScaledVector(away.normalize(), s.radius + 8);
      hitPlayer(40 * dt);
    }
  }

  for (const k of rocks) {
    const away = player.pos.clone().sub(k.pos);
    if (away.length() < k.r + 4) {
      player.pos.copy(k.pos).addScaledVector(away.normalize(), k.r + 4);
      player.speed *= 0.5;
      hitPlayer(30 * dt);
    }
  }

  player.cool -= dt;
  if ((keys.has('Space') || mouse.down) && player.cool <= 0) {
    player.cool = st.cooldown;
    net.shot();
    fire('player', player.pos, touch.on ? assistedAim() : player.quat, st.damage, st.guns === 4 ? [-3.5, -1.8, 1.8, 3.5] : [-2.5, 2.5]);
  }
  if (clock - player.lastHit > 5) player.shield = Math.min(st.shield, player.shield + st.shield * 0.12 * dt);

  if (arena) {
    const off = player.pos.clone().sub(stations[0].pos);
    if (off.length() > ARENA_SIZE) {
      player.pos.copy(stations[0].pos).addScaledVector(off.normalize(), ARENA_SIZE);
      ui.message('Arena edge. Turn back!');
    }
  }

  // In the arena, pirates are only for practice while you are alone.
  ambush -= dt;
  if (arena && pilotsHere().length) ambush = 20;
  if (ambush <= 0 && !enemies.length) {
    ambush = 50 + Math.random() * 40 - SYSTEMS[G.system].danger * 6;
    if (arena || nearest().d > 500) spawnPirates();
  }
}

function updateEnemies(dt) {
  for (const e of enemies) {
    const dist = e.pos.distanceTo(player.pos);
    // Attack runs: close in, break away, then come round again.
    if (dist < 80) e.breaking = true;
    else if (dist > 320) e.breaking = false;
    // Aim where the player will be when the shot arrives.
    const lead = FORWARD.clone().applyQuaternion(player.quat).multiplyScalar((player.speed * dist) / 700).add(player.pos);
    const aim = lead.sub(e.pos).normalize();
    if (e.breaking) {
      const side = new V(0, 1, 0).applyQuaternion(e.quat);
      aim.negate().addScaledVector(side, 0.5).normalize();
    }
    const want = new THREE.Quaternion().setFromUnitVectors(FORWARD, aim);
    e.quat.rotateTowards(want, e.turn * dt);
    const dir = FORWARD.clone().applyQuaternion(e.quat);
    e.pos.addScaledVector(dir, e.speed * dt);
    e.cool -= dt;
    if (e.cool <= 0 && !e.breaking && dist < 550 && dir.angleTo(aim) < Math.min(0.12, 6 / dist)) {
      e.cool = 0.55 + Math.random() * 0.4;
      fire('enemy', e.pos, e.quat, e.damage, [-2, 2]);
    }
    setThrust(e.mesh, 0.8, clock);
    e.mesh.position.copy(e.pos);
    e.mesh.quaternion.copy(e.quat);
  }
  // Pirates give up if you get far away.
  enemies = enemies.filter((e) => {
    if (e.pos.distanceTo(player.pos) < 2500) return true;
    scene.remove(e.mesh);
    return false;
  });
}

function updateBolts(dt) {
  bolts = bolts.filter((b) => {
    const from = b.mesh.position.clone();
    b.mesh.position.addScaledVector(b.vel, dt);
    b.life -= dt;
    let hit = false;
    if (b.owner === 'pilot') {
      hit = inFlight() && crosses(from, b.mesh.position, player.pos, 6);
    } else if (b.owner === 'enemy') {
      if (inFlight() && crosses(from, b.mesh.position, player.pos, myShip().type === 'atlas' ? 11 : 6)) {
        hit = true;
        fx.spark(b.mesh.position, 9, player.shield > 0 ? 0x58b8ff : 0xff8a40);
        hitPlayer(b.damage);
      }
    } else {
      const e = enemies.find((x) => crosses(from, b.mesh.position, x.pos, 9));
      const m = e ? null : [...remotes.values()].find((x) => crosses(from, b.mesh.position, x.mesh.position, x.type === 'atlas' ? 14 : 9));
      if (m) {
        hit = true;
        fx.spark(b.mesh.position, 8, m.pilot.shield > 0 ? 0x58b8ff : 0xffb060);
        net.hit(m.pilot.id, b.damage);
      }
      if (e) {
        hit = true;
        e.hp -= b.damage;
        fx.spark(b.mesh.position, 7);
        if (e.hp <= 0) {
          fx.explode(e.pos, 13);
          scene.remove(e.mesh);
          enemies.splice(enemies.indexOf(e), 1);
          G.credits += e.bounty;
          G.kills += 1;
          save();
          ui.message(`${e.name} destroyed.${e.bounty ? ` Bounty: ${e.bounty.toLocaleString('en-US')} cr` : ''}`);
        }
      }
    }
    if (hit || b.life <= 0) { scene.remove(b.mesh); return false; }
    return true;
  });
  fx.update(dt);
}

function updateCamera(dt) {
  player.mesh.position.copy(player.pos);
  player.mesh.quaternion.copy(player.quat);
  const big = { atlas: 1.9, warden: 1.25 }[myShip().type] || 1;
  const resting = mode === 'docked' || mode === 'menu';
  // While docked the menu sits on the left, so move the ship to the right.
  const shift = resting && innerWidth > 1000 ? -0.21 * innerWidth : 0;
  if (shift) camera.setViewOffset(innerWidth, innerHeight, shift, 0, innerWidth, innerHeight);
  else if (camera.view?.enabled) camera.clearViewOffset();
  if (resting) {
    // Look back past the ship at the station and its planet.
    const out = FORWARD.clone().applyQuaternion(player.quat);
    out.applyAxisAngle(new V(0, 1, 0), 0.5 + Math.sin(clock * 0.12) * 0.3);
    camera.position.copy(player.pos).addScaledVector(out, 19 * big);
    camera.position.y += 5 * big;
    camera.up.set(0, 1, 0);
    camera.lookAt(player.pos);
  } else {
    const want = new V(0, 4.6 * big, 17 * big).applyQuaternion(player.quat).add(player.pos);
    if (mode === 'quantum' || camera.position.distanceTo(want) > 150) camera.position.copy(want);
    else camera.position.lerp(want, Math.min(1, dt * 12));
    camera.up.set(0, 1, 0).applyQuaternion(player.quat);
    camera.lookAt(new V(0, 1, -40).applyQuaternion(player.quat).add(player.pos));
  }
  starfield.position.copy(camera.position);
  const quick = mode === 'quantum';
  const thrust = resting ? 0 : quick ? 2 : player.speed / S.stats(myShip()).speed;
  setThrust(player.mesh, thrust, clock);
  const heading = FORWARD.clone().applyQuaternion(player.quat);
  fx.dust(camera.position, heading.multiplyScalar(quick ? 200 + 1300 * Math.sin(quantum.t * Math.PI) : player.speed), quick);
  sun.target.position.copy(player.pos);
  sun.position.copy(player.pos).addScaledVector(sunDir, 100);
}

function marker(el, pos, label) {
  const v = pos.clone().project(camera);
  const behind = pos.clone().applyMatrix4(camera.matrixWorldInverse).z > 0;
  let { x, y } = v;
  if (behind) { x = -x; y = -y; }
  const off = behind || Math.abs(x) > 0.84 || Math.abs(y) > 0.88;
  if (off) {
    const k = Math.max(Math.abs(x) / 0.84, Math.abs(y) / 0.88, 0.001);
    x /= k; y /= k;
  }
  el.style.display = '';
  el.style.left = `${(x + 1) * 50}%`;
  el.style.top = `${(1 - y) * 50}%`;
  el.classList.toggle('off', off);
  el.textContent = label;
}

const foeEls = [];
function foeEl(i) {
  if (!foeEls[i]) {
    foeEls[i] = document.createElement('div');
    $('hud').append(foeEls[i]);
  }
  return foeEls[i];
}

function updateHud() {
  const flying = mode === 'flight' || mode === 'quantum';
  touch.update({ flying: mode === 'flight', power: player.throttle, dock: !arena && nearest().d < DOCK_RANGE, arena: Boolean(arena) });
  $('hud').hidden = !flying;
  if (!flying) return;
  const st = S.stats(myShip());
  $('hull').style.width = `${Math.max(0, (player.hull / st.hull) * 100)}%`;
  $('shield').style.width = `${(player.shield / st.shield) * 100}%`;
  $('throttle').style.width = `${player.throttle * 100}%`;
  $('speed').textContent = mode === 'quantum' ? 'QUANTUM' : `${Math.round(player.speed)} m/s`;
  $('where').textContent = arena ? 'Arena' : `${SYSTEMS[G.system].name} system`;
  $('money').textContent = arena ? `Destroyed ${net.own.k} · Lost ${net.own.d.n}` : `${G.credits.toLocaleString('en-US')} cr · cargo ${S.cargoUsed(G)}/${st.cargo}`;
  const t = stations[target];
  marker($('nav'), t.pos, `◇ ${t.name} ${Math.round(t.pos.distanceTo(player.pos))} m`);
  const n = nearest();
  $('prompt').textContent = mode === 'flight' && !touch.on && !arena && n.d < DOCK_RANGE ? `Press F to dock at ${n.st.name}` : '';
  $('nav').hidden = Boolean(arena);
  const foes = [
    ...enemies.map((e) => ({ cls: 'mark foe', pos: e.pos, label: `▣ ${e.name} ${Math.ceil((e.hp / e.max) * 100)}%` })),
    ...[...remotes.values()].map(({ mesh, pilot: p }) => ({ cls: 'mark pilot', pos: mesh.position, label: `◈ ${p.name} · ${Math.round(mesh.position.distanceTo(player.pos))} m · ${p.shield > 0 ? `shield ${p.shield}%` : `hull ${p.hull}%`}` })),
  ];
  foes.forEach((f, i) => { const el = foeEl(i); el.className = f.cls; marker(el, f.pos, f.label); });
  for (let i = foes.length; i < foeEls.length; i++) foeEls[i].style.display = 'none';
  $('safe').textContent = net.pilots.size && isSafe() ? 'SAFE: other pilots cannot hurt you here' : '';
}

function step(dt) {
  // The map pauses the game only when no other pilot is around.
  if (mode === 'map' && !pilotsHere().length) return;
  clock += dt;
  updateRemotes(dt);
  if (mode === 'walk') { walk.update(dt); return; }
  if (mode === 'flight') {
    updateFlight(dt);
    if (mode === 'flight') { updateEnemies(dt); updateBolts(dt); }
  } else if (mode === 'map') {
    updateEnemies(dt);
    updateBolts(dt);
  } else if (mode === 'quantum') {
    quantum.t = Math.min(1, quantum.t + dt / 3.5);
    const k = quantum.t * quantum.t * (3 - 2 * quantum.t);
    player.pos.lerpVectors(quantum.start, quantum.end, k);
    camera.fov = baseFov() + Math.sin(quantum.t * Math.PI) * 35;
    camera.updateProjectionMatrix();
    if (quantum.t === 1) {
      mode = 'flight';
      player.quat.copy(quantum.face);
      player.speed = 30;
      player.throttle = 0.3;
      ambush = 30;
      ui.message(`Arrived at ${quantum.label}.`);
    }
  } else {
    updateBolts(dt);
  }
  for (const s of stations) { s.mesh.rotation.y += dt * 0.03; s.model.userData.spin(dt); }
  $('flash').style.opacity = Math.max(0, $('flash').style.opacity - dt);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  watchSpeed(now - last);
  last = now;
  step(dt);
  shareState(now);
  if (mode !== 'walk') updateCamera(dt);
  updateHud();
  composer.render(dt);
  requestAnimationFrame(frame);
}

// Everything a key or an on-screen button can ask for.
function command(what) {
  if (mode === 'map' && what === 'map') { ui.close(); mode = 'flight'; return; }
  if (mode !== 'flight') return;
  if (what === 'map') {
    mode = 'map';
    keys.clear();
    if (arena) ui.openArena();
    else ui.openMap(stations.map((s) => ({ name: s.name, planet: s.planet, dist: Math.round(s.pos.distanceTo(player.pos)) })));
    return;
  }
  if (arena) return;
  if (what === 'dock' && nearest().d < DOCK_RANGE) dock();
  if (what === 'next') target = (target + 1) % stations.length;
  if (what === 'travel') startQuantum(target);
}

addEventListener('keydown', (e) => {
  if (mode === 'walk' || e.target.closest?.('input')) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (mode === 'map' && e.code === 'Escape') command('map');
  const act = { KeyN: 'map', KeyF: 'dock', KeyT: 'next', KeyJ: 'travel' }[e.code];
  if (act) command(act);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouse.down = false; });
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || touch.on) return;
  const r = Math.min(innerWidth, innerHeight) * 0.4;
  mouse.x = Math.max(-1, Math.min(1, (e.clientX - innerWidth / 2) / r));
  mouse.y = Math.max(-1, Math.min(1, (e.clientY - innerHeight / 2) / r));
});
$('view').addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) mouse.down = true; });
addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') mouse.down = false; });

function start(saved) {
  stopWalk();
  arena = null;
  G = saved || S.newGame();
  home = G.home || { system: G.system, station: G.station };
  if (SYSTEMS[home.system].arena) home = { system: 'solace', station: 0 };
  G.home = home;
  // A game saved in flight resumes at the last station you docked at.
  G.system = home.system;
  G.station = home.station;
  loadSystem(G.system);
  placeAtStation(G.station);
  refreshShipMesh();
  mode = 'docked';
  ui.openStation();
  net.shareBase(G.visits === false ? null : encodeBase(G.base));
}

let stored = null;
try { stored = S.loadGame(localStorage.getItem(SAVE_KEY)); } catch { /* storage unavailable */ }
window.claude?.hot?.snapshot(() => G);
const boot = (data) => {
  start(S.loadGame(data) || stored);
  requestAnimationFrame(frame);
};
if (window.claude?.hot?.ready) window.claude.hot.ready(boot);
else boot(window.claude?.hot?.data);

// Used by the automated browser test.
window.game = { visitBase, walk, goWalk, keys, mouse, net, remotes, enterArena, quality, camera, fx, get state() { return G; }, get mode() { return mode; }, get enemies() { return enemies; }, player, spawnPirates, step, loadSystem, dock, get stations() { return stations; } };

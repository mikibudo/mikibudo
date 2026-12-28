import * as THREE from 'three';
import { SYSTEMS, SHIPS } from './data.js';
import * as S from './state.js';
import { makeShip, makeStation } from './models.js';
import { createUI } from './ui.js';

const SAVE_KEY = 'starfarer-save-v1';
const DOCK_RANGE = 220;
const $ = (id) => document.getElementById(id);
const V = THREE.Vector3;
const FORWARD = new V(0, 0, -1);

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, logarithmicDepthBuffer: true });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.5, 40000);
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

scene.add(new THREE.AmbientLight(0x8899bb, 0.7));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(0, 0.4, 1);
scene.add(sun);

// Stars follow the camera so they never get closer.
const starPos = [];
for (let i = 0; i < 2500; i++) {
  const v = new V().randomDirection().multiplyScalar(15000);
  starPos.push(v.x, v.y, v.z);
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
const starfield = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdde6ff, size: 1.6, sizeAttenuation: false }));
scene.add(starfield);

let G;
let home;
let world = new THREE.Group();
let stations = [];
let enemies = [];
let bolts = [];
let puffs = [];
scene.add(world);

const player = { pos: new V(), quat: new THREE.Quaternion(), speed: 0, throttle: 0, hull: 1, shield: 1, cool: 0, lastHit: -99, mesh: null };
let mode = 'menu'; // menu | flight | docked | quantum | map | dead
let target = 0;
let quantum = null;
let clock = 0;
let ambush = 30;
const keys = new Set();
const mouse = { x: 0, y: 0, down: false };

const ui = createUI({
  game: () => G,
  changed: () => { save(); refreshShipMesh(); },
  launch,
  travel: startQuantum,
  jump,
  closeMap: () => { mode = 'flight'; },
});

function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(G)); } catch { /* storage unavailable */ }
}

function refreshShipMesh() {
  if (player.mesh) scene.remove(player.mesh);
  const type = S.activeShip(G).type;
  player.mesh = makeShip(type, SHIPS[type].color);
  scene.add(player.mesh);
  const st = S.stats(S.activeShip(G));
  player.hull = st.hull;
  player.shield = st.shield;
}

function loadSystem(id) {
  scene.remove(world);
  world.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  world = new THREE.Group();
  scene.add(world);
  clearCombat();
  const sys = SYSTEMS[id];
  const star = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 24), new THREE.MeshBasicMaterial({ color: sys.star }));
  star.position.set(600, 900, 7000);
  world.add(star);
  sun.color.set(sys.star).lerp(new THREE.Color(0xffffff), 0.6);
  stations = sys.planets.map((p, i) => {
    const center = new V(...p.pos);
    const planet = new THREE.Mesh(
      new THREE.IcosahedronGeometry(p.radius, 4),
      new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.95, flatShading: true }),
    );
    planet.position.copy(center);
    world.add(planet);
    const mesh = makeStation();
    // Put the station on the side of the planet facing the system centre.
    mesh.position.copy(center).addScaledVector(center.clone().normalize(), -(p.radius + 170));
    world.add(mesh);
    return { index: i, name: p.station.name, planet: p.name, mesh, pos: mesh.position, center, radius: p.radius };
  });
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
  mode = 'flight';
  player.throttle = 0.3;
  target = (G.station + 1) % stations.length;
  ambush = 25;
  ui.message(`Launched from ${stations[G.station].name}. Press N for the star map.`);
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
  if (threatened()) { ui.message('Quantum drive blocked: pirates are too close.'); mode = 'flight'; return; }
  const st = stations[i];
  const out = st.pos.clone().sub(st.center).normalize();
  const end = st.pos.clone().addScaledVector(out, 180);
  if (end.distanceTo(player.pos) < 400) { ui.message(`${st.name} is already close. Fly there and press F.`); mode = 'flight'; return; }
  clearCombat();
  target = i;
  quantum = { start: player.pos.clone(), end, t: 0, face: new THREE.Quaternion().setFromUnitVectors(FORWARD, st.pos.clone().sub(end).normalize()) };
  player.quat.setFromUnitVectors(FORWARD, end.clone().sub(player.pos).normalize());
  mode = 'quantum';
  ui.message(`Quantum travel to ${st.name}…`);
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
  ui.message(`Arrived in ${SYSTEMS[id].name}. Press J to travel to a station.`);
}

function clearCombat() {
  for (const e of enemies) scene.remove(e.mesh);
  for (const b of bolts) scene.remove(b.mesh);
  for (const p of puffs) scene.remove(p.mesh);
  enemies = []; bolts = []; puffs = [];
}

function spawnPirates() {
  const danger = SYSTEMS[G.system].danger;
  const count = 1 + Math.floor(Math.random() * Math.min(danger, 3));
  const types = ['sparrow', 'sparrow', 'kestrel', 'kestrel', 'warden'];
  for (let i = 0; i < count; i++) {
    const type = types[Math.floor(Math.random() * (danger + 1))];
    const base = SHIPS[type];
    const scale = 0.55 + danger * 0.1;
    const mesh = makeShip(type, 0x6d2a2a);
    const pos = new V().randomDirection().multiplyScalar(500 + Math.random() * 200).add(player.pos);
    scene.add(mesh);
    enemies.push({
      mesh, pos, quat: new THREE.Quaternion().setFromUnitVectors(FORWARD, player.pos.clone().sub(pos).normalize()),
      hp: (base.hull + base.shield) * scale * 0.6, max: (base.hull + base.shield) * scale * 0.6,
      speed: base.speed * 0.55, turn: base.turn * 0.55, damage: base.damage * scale * 0.6,
      cool: 2, name: `Pirate ${base.name}`, bounty: Math.round((300 + base.price * 0.015) * danger),
    });
  }
  ui.message(`Warning: ${count} pirate ship${count > 1 ? 's' : ''} incoming!`);
}

const boltGeo = new THREE.BoxGeometry(0.4, 0.4, 7);
const boltMats = { player: new THREE.MeshBasicMaterial({ color: 0x7dffb0 }), enemy: new THREE.MeshBasicMaterial({ color: 0xff5a4a }) };
function fire(owner, pos, quat, damage, offsets) {
  for (const x of offsets) {
    const mesh = new THREE.Mesh(boltGeo, boltMats[owner]);
    mesh.position.set(x, -0.5, -4).applyQuaternion(quat).add(pos);
    mesh.quaternion.copy(quat);
    scene.add(mesh);
    bolts.push({ owner, mesh, vel: FORWARD.clone().applyQuaternion(quat).multiplyScalar(700), damage, life: 1.4 });
  }
}

const puffGeo = new THREE.IcosahedronGeometry(1, 1);
function puff(pos, size, color = 0xffaa44) {
  const mesh = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color, transparent: true }));
  mesh.position.copy(pos);
  scene.add(mesh);
  puffs.push({ mesh, size, age: 0 });
}

function hitPlayer(amount) {
  player.lastHit = clock;
  const soaked = Math.min(player.shield, amount);
  player.shield -= soaked;
  player.hull -= amount - soaked;
  $('flash').style.opacity = 0.35;
  if (player.hull <= 0 && mode !== 'dead') {
    mode = 'dead';
    puff(player.pos, 30);
    player.mesh.visible = false;
    const fee = S.destroyed(G, home);
    save();
    ui.dead(fee, stationName(home), () => {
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

function updateFlight(dt) {
  const st = S.stats(S.activeShip(G));
  const turn = st.turn * dt;
  const dead = 0.06;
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

  player.cool -= dt;
  if ((keys.has('Space') || mouse.down) && player.cool <= 0) {
    player.cool = st.cooldown;
    fire('player', player.pos, player.quat, st.damage, st.guns === 4 ? [-3.5, -1.8, 1.8, 3.5] : [-2.5, 2.5]);
  }
  if (clock - player.lastHit > 5) player.shield = Math.min(st.shield, player.shield + st.shield * 0.12 * dt);

  ambush -= dt;
  if (ambush <= 0 && !enemies.length) {
    ambush = 50 + Math.random() * 40 - SYSTEMS[G.system].danger * 6;
    if (nearest().d > 500) spawnPirates();
  }
}

function updateEnemies(dt) {
  for (const e of enemies) {
    const to = player.pos.clone().sub(e.pos);
    const dist = to.length();
    // Break away when very close, otherwise chase.
    const aim = dist < 90 ? to.clone().negate() : to;
    const want = new THREE.Quaternion().setFromUnitVectors(FORWARD, aim.normalize());
    e.quat.rotateTowards(want, e.turn * dt);
    const dir = FORWARD.clone().applyQuaternion(e.quat);
    e.pos.addScaledVector(dir, e.speed * dt);
    e.cool -= dt;
    if (e.cool <= 0 && dist < 550 && dir.dot(to.clone().normalize()) > 0.985) {
      e.cool = 0.7 + Math.random() * 0.5;
      fire('enemy', e.pos, e.quat, e.damage, [-2, 2]);
    }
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
    if (b.owner === 'enemy') {
      if (mode === 'flight' && crosses(from, b.mesh.position, player.pos, S.activeShip(G).type === 'atlas' ? 11 : 6)) {
        hit = true;
        hitPlayer(b.damage);
      }
    } else {
      const e = enemies.find((x) => crosses(from, b.mesh.position, x.pos, 9));
      if (e) {
        hit = true;
        e.hp -= b.damage;
        puff(b.mesh.position, 2.5);
        if (e.hp <= 0) {
          puff(e.pos, 25);
          scene.remove(e.mesh);
          enemies.splice(enemies.indexOf(e), 1);
          G.credits += e.bounty;
          G.kills += 1;
          save();
          ui.message(`${e.name} destroyed. Bounty: ${e.bounty.toLocaleString('en-US')} cr`);
        }
      }
    }
    if (hit || b.life <= 0) { scene.remove(b.mesh); return false; }
    return true;
  });
  puffs = puffs.filter((p) => {
    p.age += dt;
    p.mesh.scale.setScalar(1 + p.size * Math.min(1, p.age * 2));
    p.mesh.material.opacity = Math.max(0, 1 - p.age * 1.6);
    if (p.age < 0.65) return true;
    scene.remove(p.mesh);
    p.mesh.material.dispose();
    return false;
  });
}

function updateCamera(dt) {
  player.mesh.position.copy(player.pos);
  player.mesh.quaternion.copy(player.quat);
  const big = S.activeShip(G).type === 'atlas' ? 2 : 1;
  if (mode === 'docked' || mode === 'menu') {
    const a = clock * 0.15;
    camera.position.set(Math.sin(a) * 22 * big, 7 * big, Math.cos(a) * 22 * big).add(player.pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(player.pos);
  } else {
    const want = new V(0, 6 * big, 20 * big).applyQuaternion(player.quat).add(player.pos);
    if (mode === 'quantum' || camera.position.distanceTo(want) > 150) camera.position.copy(want);
    else camera.position.lerp(want, Math.min(1, dt * 12));
    camera.up.set(0, 1, 0).applyQuaternion(player.quat);
    camera.lookAt(new V(0, 1, -40).applyQuaternion(player.quat).add(player.pos));
  }
  starfield.position.copy(camera.position);
}

function marker(el, pos, label) {
  const v = pos.clone().project(camera);
  const behind = pos.clone().applyMatrix4(camera.matrixWorldInverse).z > 0;
  let { x, y } = v;
  if (behind) { x = -x; y = -y; }
  const off = behind || Math.abs(x) > 0.92 || Math.abs(y) > 0.88;
  if (off) {
    const k = Math.max(Math.abs(x) / 0.92, Math.abs(y) / 0.88, 0.001);
    x /= k; y /= k;
  }
  el.style.display = '';
  el.style.left = `${(x + 1) * 50}%`;
  el.style.top = `${(1 - y) * 50}%`;
  el.classList.toggle('off', off);
  el.textContent = label;
}

const foeEls = [0, 1, 2].map(() => {
  const el = document.createElement('div');
  el.className = 'mark foe';
  $('hud').append(el);
  return el;
});

function updateHud() {
  const flying = mode === 'flight' || mode === 'quantum';
  $('hud').hidden = !flying;
  if (!flying) return;
  const st = S.stats(S.activeShip(G));
  $('hull').style.width = `${Math.max(0, (player.hull / st.hull) * 100)}%`;
  $('shield').style.width = `${(player.shield / st.shield) * 100}%`;
  $('throttle').style.width = `${player.throttle * 100}%`;
  $('speed').textContent = mode === 'quantum' ? 'QUANTUM' : `${Math.round(player.speed)} m/s`;
  $('where').textContent = `${SYSTEMS[G.system].name} system`;
  $('money').textContent = `${G.credits.toLocaleString('en-US')} cr · cargo ${S.cargoUsed(G)}/${st.cargo}`;
  const t = stations[target];
  marker($('nav'), t.pos, `◇ ${t.name} ${Math.round(t.pos.distanceTo(player.pos))} m`);
  const n = nearest();
  $('prompt').textContent = mode === 'flight' && n.d < DOCK_RANGE ? `Press F to dock at ${n.st.name}` : '';
  foeEls.forEach((el, i) => {
    const e = enemies[i];
    if (!e) { el.style.display = 'none'; return; }
    marker(el, e.pos, `▣ ${e.name} ${Math.ceil((e.hp / e.max) * 100)}%`);
  });
}

function step(dt) {
  if (mode === 'map') return;
  clock += dt;
  if (mode === 'flight') {
    updateFlight(dt);
    if (mode === 'flight') { updateEnemies(dt); updateBolts(dt); }
  } else if (mode === 'quantum') {
    quantum.t = Math.min(1, quantum.t + dt / 3.5);
    const k = quantum.t * quantum.t * (3 - 2 * quantum.t);
    player.pos.lerpVectors(quantum.start, quantum.end, k);
    camera.fov = 70 + Math.sin(quantum.t * Math.PI) * 35;
    camera.updateProjectionMatrix();
    if (quantum.t === 1) {
      mode = 'flight';
      player.quat.copy(quantum.face);
      player.speed = 30;
      player.throttle = 0.3;
      ambush = 30;
      ui.message(`Arrived at ${stations[target].name}.`);
    }
  } else {
    updateBolts(dt);
  }
  for (const s of stations) s.mesh.rotation.y += dt * 0.05;
  $('flash').style.opacity = Math.max(0, $('flash').style.opacity - dt);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  step(dt);
  updateCamera(dt);
  updateHud();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (mode === 'map' && (e.code === 'KeyN' || e.code === 'Escape')) { ui.close(); mode = 'flight'; return; }
  if (mode !== 'flight') return;
  if (e.code === 'KeyN') { mode = 'map'; keys.clear(); ui.openMap(stations.map((s) => ({ name: s.name, planet: s.planet, dist: Math.round(s.pos.distanceTo(player.pos)) }))); }
  if (e.code === 'KeyF' && nearest().d < DOCK_RANGE) dock();
  if (e.code === 'KeyT') target = (target + 1) % stations.length;
  if (e.code === 'KeyJ') startQuantum(target);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouse.down = false; });
addEventListener('mousemove', (e) => {
  const r = Math.min(innerWidth, innerHeight) * 0.4;
  mouse.x = Math.max(-1, Math.min(1, (e.clientX - innerWidth / 2) / r));
  mouse.y = Math.max(-1, Math.min(1, (e.clientY - innerHeight / 2) / r));
});
$('view').addEventListener('mousedown', (e) => { if (e.button === 0) mouse.down = true; });
addEventListener('mouseup', () => { mouse.down = false; });

function start(saved) {
  G = saved || S.newGame();
  home = G.home || { system: G.system, station: G.station };
  // A game saved in flight resumes at the last station you docked at.
  G.system = home.system;
  G.station = home.station;
  loadSystem(G.system);
  placeAtStation(G.station);
  refreshShipMesh();
  mode = 'docked';
  ui.openStation();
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
window.game = { get state() { return G; }, get mode() { return mode; }, get enemies() { return enemies; }, player, spawnPirates, step };

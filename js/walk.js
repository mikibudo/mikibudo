// Walking on foot: station interiors and the player's own base.
import * as THREE from 'three';
import { SYSTEMS, SHIPS, COMMODITIES } from './data.js';
import { Builder, paint, loft, hdr, roomPlates, shipPlates, makeShip, setThrust } from './models.js';
import { makePlanet } from './planets.js';
import { hold, makeStick } from './touch.js';
import { PIECES, LEVEL, SLAB, MAX_PIECES, PLOT, pieceBoxes, sameSpot } from './base.js';

const V = THREE.Vector3;
const $ = (id) => document.getElementById(id);
const EYE = 1.65, TALL = 1.8, WIDE = 0.35, STEP = 0.46;
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r1, r2, h, n = 20) => new THREE.CylinderGeometry(r1, r2, h, n);

// Rows of made-up readouts for computer screens.
let screenTex = null;
function screenMap() {
  if (screenTex) return screenTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#0a2136'; x.fillRect(0, 0, 256, 256);
  for (let y = 10; y < 250; y += 20) {
    x.fillStyle = ['#8fe0ff', '#4aa8d8', '#ffd08a'][(y / 10) % 3 | 0];
    for (let k = 8, i = 0; k < 230; i++) { const w = 14 + ((y * 7 + i * 31) % 46); x.fillRect(k, y, w, 8); k += w + 10; }
  }
  screenTex = new THREE.CanvasTexture(c);
  screenTex.wrapS = screenTex.wrapT = THREE.RepeatWrapping;
  screenTex.repeat.set(9, 9);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  return screenTex;
}

const materials = (accent) => ({
  hull: paint(0xc4cad2, roomPlates, { metalness: 0.25, roughness: 0.6 }),
  floor: paint(0x525b69, roomPlates, { metalness: 0.4, roughness: 0.5 }),
  dark: paint(0x353b46, roomPlates, { metalness: 0.6, roughness: 0.5 }),
  accent: paint(accent, roomPlates, { metalness: 0.25, roughness: 0.55 }),
  trim: new THREE.MeshStandardMaterial({ color: 0x9aa2ad, metalness: 0.9, roughness: 0.3 }),
  soft: new THREE.MeshStandardMaterial({ color: 0x35506e, roughness: 0.95 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x3f8a48, roughness: 0.9, flatShading: true }),
  panel: new THREE.MeshStandardMaterial({ color: 0x16306a, metalness: 0.8, roughness: 0.2 }),
  screen: new THREE.MeshBasicMaterial({ map: screenMap(), color: hdr(0x7fd0ff, 1.25) }),
  lamp: new THREE.MeshBasicMaterial({ color: hdr(0xffe6c4, 1.25) }),
  glass: new THREE.MeshBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: 0.06, depthWrite: false }),
});

function sign(text, color, w = 4) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const x = c.getContext('2d');
  x.font = '600 56px system-ui, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#fff';
  x.fillText(text, 256, 50, 500);
  const map = new THREE.CanvasTexture(c);
  return new THREE.Mesh(new THREE.PlaneGeometry(w, w * 96 / 512), new THREE.MeshBasicMaterial({ map, color: hdr(color, 1.8), transparent: true, depthWrite: false }));
}

// A suited figure with swinging legs.
function person(color, seed) {
  const g = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23272f, roughness: 0.6 });
  const visor = new THREE.MeshStandardMaterial({ color: [0xe0a040, 0x40b0e0, 0x70d090][seed % 3], metalness: 0.9, roughness: 0.15 });
  const add = (geo, mat, x, y, z, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  add(new THREE.CapsuleGeometry(0.21, 0.42, 6, 14), suit, 0, 1.15, 0);
  add(box(0.3, 0.4, 0.16), dark, 0, 1.2, 0.22);
  add(new THREE.SphereGeometry(0.17, 18, 14), dark, 0, 1.63, 0);
  add(new THREE.SphereGeometry(0.15, 18, 12, 0, Math.PI, 0.6, 1.4), visor, 0, 1.63, -0.045).rotation.y = Math.PI;
  const limbs = [-1, 1].flatMap((s) => {
    const leg = new THREE.Group(); leg.position.set(s * 0.11, 0.85, 0); g.add(leg);
    add(new THREE.CapsuleGeometry(0.085, 0.6, 4, 10), dark, 0, -0.38, 0, leg);
    const arm = new THREE.Group(); arm.position.set(s * 0.27, 1.38, 0); g.add(arm);
    add(new THREE.CapsuleGeometry(0.065, 0.48, 4, 10), suit, 0, -0.28, 0, arm);
    return [[leg, s], [arm, -s]];
  });
  g.userData.swing = (t, amount) => limbs.forEach(([l, s]) => { l.rotation.x = Math.sin(t * 7) * 0.55 * s * amount; });
  return g;
}

function nameTag(text) {
  const c = document.createElement('canvas');
  c.width = 384; c.height = 72;
  const x = c.getContext('2d');
  x.font = '600 40px system-ui, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 8; x.strokeStyle = 'rgba(0,0,0,.7)'; x.fillStyle = '#ffd59a';
  x.strokeText(text, 192, 36, 370); x.fillText(text, 192, 36, 370);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  tag.scale.set(1.6, 0.3, 1);
  tag.position.y = 2.1;
  return tag;
}

export function createWalk(app) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 6000);
  camera.rotation.order = 'YXZ';
  const me = { pos: new V(), yaw: 0, pitch: 0, vy: 0, ground: true, bob: 0 };
  const keys = new Set();
  const stick = { x: 0, y: 0 };
  let place = null; // 'station' | 'base'
  let solids = [], uses = [], people = [], ticks = [], cleanup = [], lights = [];
  let host = null; // whose base this is, when visiting
  const pieces = () => (host ? host.pieces : app.base());
  let near = null, locked = false, noLock = false, line = '', lineUntil = 0, time = 0;
  let build = null;

  // ---------- movement ----------
  const touching = (b, x, y, z) => x + WIDE > b[0] && x - WIDE < b[3] && z + WIDE > b[2] && z - WIDE < b[5] && y + TALL > b[1] && y < b[4];
  const blocked = (x, y, z) => solids.some((b) => touching(b, x, y, z));
  function tryMove(dx, dz) {
    const x = me.pos.x + dx, z = me.pos.z + dz;
    // Ignore anything built on top of you, so you can always walk out.
    const hits = solids.filter((b) => touching(b, x, me.pos.y + 0.001, z) && !touching(b, me.pos.x, me.pos.y + 0.001, me.pos.z));
    if (hits.length) {
      const top = Math.max(...hits.map((b) => b[4]));
      if (!me.ground || top - me.pos.y > STEP || blocked(x, top + 0.001, z)) return;
      me.pos.y = top;
    }
    me.pos.x = x; me.pos.z = z;
  }
  function fall(dt) {
    me.vy -= 14 * dt;
    let y = me.pos.y + me.vy * dt;
    me.ground = false;
    for (const b of solids) {
      if (!touching(b, me.pos.x, Math.min(y, me.pos.y), me.pos.z)) continue;
      if (me.vy <= 0 && b[4] <= me.pos.y + 0.05) { y = Math.max(y, b[4]); me.vy = 0; me.ground = true; }
      else if (me.vy > 0 && b[1] >= me.pos.y + TALL - 0.1) { y = Math.min(y, b[1] - TALL - 0.001); me.vy = 0; }
    }
    if (y <= 0) { y = 0; me.vy = 0; me.ground = true; }
    me.pos.y = y;
  }

  // ---------- other players on foot ----------
  const avatars = new Map();
  function dropAvatar(id) {
    const a = avatars.get(id);
    a.tag.material.map.dispose(); a.tag.material.dispose();
    a.body.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    scene.remove(a.body);
    avatars.delete(id);
  }
  function updateAvatars(dt) {
    const here = app.walkers().slice(0, 24);
    for (const p of here) {
      let a = avatars.get(p.id);
      if (a && a.name !== p.name) { dropAvatar(p.id); a = null; }
      const goal = new V(...p.walk.pos);
      if (!a) {
        const seed = [...p.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
        const body = person(new THREE.Color().setHSL((seed % 36) / 36, 0.6, 0.5), seed);
        const tag = nameTag(p.name);
        body.add(tag);
        body.position.copy(goal);
        scene.add(body);
        a = { body, tag, name: p.name, pace: 0 };
        avatars.set(p.id, a);
      }
      const before = a.body.position.clone();
      if (before.distanceTo(goal) > 6) a.body.position.copy(goal); else a.body.position.lerp(goal, 1 - Math.exp(-dt * 10));
      const moved = Math.hypot(a.body.position.x - before.x, a.body.position.z - before.z) / Math.max(dt, 0.001);
      a.pace += (Math.min(1, moved / 3) - a.pace) * Math.min(1, dt * 8);
      const turn = Math.atan2(Math.sin(p.walk.yaw - a.body.rotation.y), Math.cos(p.walk.yaw - a.body.rotation.y));
      a.body.rotation.y += turn * Math.min(1, dt * 10);
      a.body.userData.swing(time * 1.3, a.pace);
    }
    for (const id of [...avatars.keys()]) if (!here.some((p) => p.id === id)) dropAvatar(id);
  }

  // ---------- shared scene helpers ----------
  function clear() {
    for (const id of [...avatars.keys()]) dropAvatar(id);
    scene.traverse((o) => {
      if (o.isInstancedMesh) { o.dispose(); if (o.userData.shared) return; }
      if (!o.isMesh || o.geometry.userData.shared) return;
      o.geometry.dispose();
      for (const m of [o.material].flat()) { if (m.map?.isCanvasTexture && ![shipPlates.map, roomPlates.map, screenTex].includes(m.map)) m.map.dispose(); m.dispose(); }
    });
    scene.clear();
    cleanup.forEach((f) => f());
    solids = []; uses = []; people = []; ticks = []; cleanup = []; lights = []; near = null; build = null; ship = null;
  }
  function light(color, power, reach, x, y, z) {
    const l = new THREE.PointLight(color, power, reach, 1.6);
    l.position.set(x, y, z);
    scene.add(l);
    return l;
  }
  function sunlight(size, center) {
    const sun = new THREE.DirectionalLight(app.sunColor(), 3);
    sun.position.copy(center).addScaledVector(app.sunDir, 120);
    sun.target.position.copy(center);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(app.phone ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 1, far: 260 });
    sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.06;
    sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true;
    scene.add(sun, sun.target);
    cleanup.push(() => sun.shadow.dispose());
    return sun;
  }
  function skyPlanet(planet, seed, pos, radius) {
    const p = makePlanet(app.renderer, { ...planet, radius }, seed, app.sunDir, app.phone ? 512 : 1024);
    p.position.copy(pos);
    scene.add(p);
    ticks.push((dt) => p.userData.spin(dt));
    cleanup.push(() => p.userData.dispose());
  }

  const boarding = { at: new V(), r: 7 };
  let ship = null, shipSpot = null, sun = null;
  function parkShip() {
    if (!shipSpot) return;
    if (ship) {
      scene.remove(ship.model);
      ship.model.traverse((o) => { if (o.isMesh && !o.geometry.userData.shared) { o.geometry.dispose(); o.material.dispose(); } });
      solids = solids.filter((b) => b !== ship.solid);
    }
    const type = app.shipType();
    const model = makeShip(type, SHIPS[type].color);
    setThrust(model, 0, 0);
    model.userData.plumes.forEach((p) => { p.visible = false; });
    model.rotation.y = Math.PI;
    const b = new THREE.Box3().setFromObject(model);
    const lift = 1 - b.min.y;
    model.position.set(shipSpot.x, shipSpot.y + lift, shipSpot.z - (b.min.z + b.max.z) / 2);
    for (const [x, z] of [[-1, -2], [1, -2], [0, 2.4]]) {
      const leg = new THREE.Mesh(cyl(0.1, 0.18, 1.9, 10), new THREE.MeshStandardMaterial({ color: 0x4a505a, metalness: 0.8, roughness: 0.4 }));
      leg.position.set(x, 0.95 - lift, z);
      model.add(leg);
    }
    scene.add(model);
    const w = Math.min(2.4, (b.max.x - b.min.x) / 2), d = (b.max.z - b.min.z) / 2;
    const solid = [shipSpot.x - w, shipSpot.y, shipSpot.z - d, shipSpot.x + w, shipSpot.y + lift + 2, shipSpot.z + d];
    solids.push(solid);
    ship = { model, solid };
    boarding.r = Math.max(w, d) + 2.6; // reach the hatch from anywhere around the hull
    if (sun) sun.shadow.needsUpdate = true;
  }

  // ---------- station ----------
  function tradeTip(system, index) {
    const here = SYSTEMS[system].planets[index].station;
    const cheap = COMMODITIES.filter((c) => (here.mod[c.id] ?? 1) < 0.85);
    const tips = [];
    for (const c of cheap) for (const sys of Object.values(SYSTEMS)) for (const p of sys.planets) {
      if ((p.station.mod[c.id] ?? 1) > 1.25) tips.push(`${c.name} is cheap here. ${p.station.name} in ${sys.name} pays well for it.`);
    }
    return tips.length ? tips[Math.floor(Math.random() * tips.length)] : 'Nothing is made cheaply here. Bring us something to sell!';
  }

  function openStation() {
    const { system, index } = app.where();
    const world = SYSTEMS[system].planets[index];
    const accent = new THREE.Color(world.color).lerp(new THREE.Color(0xffffff), 0.12).getHex();
    const b = new Builder(materials(accent), 0.16);
    const block = (mat, x0, x1, y0, y1, z0, z1, solid = true) => {
      b.add(mat, box(x1 - x0, y1 - y0, z1 - z0), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      if (solid) solids.push([x0, y0, z0, x1, y1, z1]);
    };
    const T = 0.3;
    block('floor', -16.3, 16.3, -T, 0, -15.3, 15, false);
    block('floor', -14.3, 14.3, -T, 0, 15, 46, false);
    block('hull', -8, 8, 6, 6 + T, -15.3, 15); // ceilings
    block('dark', -14.3, 14.3, 12, 12 + T, 15, 46);
    for (const s of [-1, 1]) {
      const wall = (a, c, y0, y1, z0, z1, mat = 'hull') => block(mat, Math.min(s * a, s * c), Math.max(s * a, s * c), y0, y1, z0, z1);
      for (const [z0, z1] of [[-15, -9], [-5, 5], [9, 15]]) wall(8, 8 + T, 0, 6, z0, z1);
      for (const c of [-7, 7]) {
        wall(8, 8 + T, 3.2, 6, c - 2, c + 2);
        wall(16, 16 + T, 0, 4.3, c - 5, c + 5); // back of each room
        wall(8, 16.3, 0, 4.3, c - 5 - T, c - 5); wall(8, 16.3, 0, 4.3, c + 5, c + 5 + T);
        wall(8, 16.3, 4, 4.3, c - 5, c + 5, 'dark');
        for (const e of [-2.1, 2.1]) wall(7.75, 8, 0, 3.4, c + e - 0.12, c + e + 0.12, 'accent');
        wall(7.75, 8, 3.2, 3.45, c - 2.2, c + 2.2, 'accent');
        b.add('lamp', box(5, 0.08, 0.3), s * 12, 3.95, c - 2.5); b.add('lamp', box(5, 0.08, 0.3), s * 12, 3.95, c + 2.5);
      }
      wall(14, 14 + T, 0, 12, 15, 46, 'dark'); // hangar
      wall(3, 14, 0, 12, 14.7, 15);
      wall(11, 14.3, 0, 12, 45, 46);
      for (let z = 18; z < 45; z += 6) { wall(13.4, 14, 0, 12, z, z + 0.7, 'accent'); b.add('lamp', box(0.12, 5, 0.25), s * 13.3, 5, z + 0.35); }
      for (const z of [-12, -2.5, 2.5, 12]) { wall(7.3, 8, 0, 6, z - 0.35, z + 0.35, 'dark'); b.add('lamp', box(0.06, 3.4, 0.16), s * 7.27, 2.6, z); }
      b.add('lamp', box(0.35, 0.08, 27), s * 4.5, 5.97, 0);
      b.add('accent', box(0.3, 0.02, 29), s * 3, 0.01, 0);
    }
    block('hull', -3, 3, 4.2, 12, 14.7, 15);
    block('accent', -3.2, 3.2, 4, 4.25, 14.6, 15.1);
    block('dark', -11, 11, 10.5, 12, 45, 46);
    // Panorama window over the planet.
    block('dark', -8, 8, 0, 0.7, -15.3, -14.9); block('dark', -8, 8, 5.4, 6, -15.3, -14.9);
    for (const x of [-7.8, -4, 0, 4, 7.8]) block('trim', x - 0.1, x + 0.1, 0.7, 5.4, -15.3, -15);
    solids.push([-8, 0, -15.3, 8, 6, -14.9], [-11, 0, 45, 11, 12, 46]);
    b.add('glass', box(16, 4.7, 0.05), 0, 3.05, -15.1);
    // Landing pad markings
    for (const x of [-6.5, 6.5]) b.add('lamp', box(0.15, 0.03, 24), x, 0.015, 30);
    b.add('accent', new THREE.RingGeometry(5.2, 5.6, 48), 0, 0.02, 30, -Math.PI / 2);

    // Furniture
    const crate = (x, y, z, k = 1, mat = 'accent') => { block(mat, x - 0.6 * k, x + 0.6 * k, y, y + 1.1 * k, z - 0.6 * k, z + 0.6 * k); b.add('trim', box(1.25 * k, 0.1, 1.25 * k), x, y + 0.55 * k, z); };
    const desk = (x, z, side) => { // counter facing the hall
      block('dark', x - 0.5, x + 0.5, 0, 1.05, z - 2, z + 2);
      b.add('trim', box(1.2, 0.08, 4.2), x, 1.08, z);
      for (const o of [-1.1, 1.1]) b.add('screen', box(0.05, 0.6, 0.95), x - side * 0.25, 1.5, z + o, 0, 0, side * 0.25);
      b.add('lamp', box(0.04, 0.06, 3.8), x - side * 0.52, 0.2, z);
    };
    const planter = (x, z) => {
      block('hull', x - 0.9, x + 0.9, 0, 0.6, z - 0.9, z + 0.9);
      for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.2 + (i % 3) * 0.22; b.add('leaf', new THREE.ConeGeometry(0.16, 1 + (i % 4) * 0.35, 5), x + Math.cos(a) * r, 1 + (i % 4) * 0.12, z + Math.sin(a) * r, Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); }
    };
    planter(-5.8, -9.8); planter(5.8, -9.8); planter(-5.8, 11.4); planter(5.8, 11.4);
    for (const s of [-1, 1]) block('soft', s * 5.5 - 1.4, s * 5.5 + 1.4, 0, 0.45, -13.6, -12.9);
    desk(12.5, -7, 1); desk(-13, 7, -1); desk(12.5, 7, 1); desk(-13.2, -7, -1);
    crate(15, 0, -11, 1); crate(15, 1.1, -11, 0.8, 'hull'); crate(13.4, 0, -11.2, 0.8, 'dark'); crate(15.1, 0, -3, 1, 'hull');
    crate(-12, 0, 16.6, 1.3); crate(-10.2, 0, 16.4, 1, 'hull'); crate(-12, 1.43, 16.6, 0.9, 'dark'); crate(12, 0, 17, 1.4, 'hull'); crate(12, 0, 43, 1.3); crate(-12, 0, 42, 1.3, 'dark');
    for (const z of [-10.2, -4.2]) { // lounge tables
      b.add('trim', cyl(0.75, 0.75, 0.07), -10.3, 0.95, z); b.add('dark', cyl(0.08, 0.3, 0.95), -10.3, 0.47, z);
      solids.push([-10.9, 0, z - 0.6, -9.7, 1, z + 0.6]);
      for (const a of [0.8, 2.9, 5]) b.add('soft', cyl(0.25, 0.22, 0.5), -10.3 + Math.cos(a) * 1.15, 0.25, z + Math.sin(a) * 1.05);
    }
    for (let i = 0; i < 12; i++) b.add(['screen', 'accent', 'leaf'][i % 3], cyl(0.05, 0.07, 0.32, 8), -15.8, 1.75 + (i % 2) * 0.7, -10 + i * 0.52);
    for (const y of [1.55, 2.25]) b.add('trim', box(0.35, 0.05, 7), -15.8, y, -7);
    for (let i = 0; i < 4; i++) { b.add('trim', new THREE.TorusGeometry(0.5, 0.12, 8, 20), -15.7, 2, 3.4 + i * 2.2, 0, Math.PI / 2); b.add('dark', cyl(0.3, 0.42, 0.6, 16), -15.6, 2, 3.4 + i * 2.2, 0, 0, Math.PI / 2); }
    // Star globe in the middle of the hall
    block('dark', -1.1, 1.1, 0, 0.9, -1.1, 1.1);
    b.add('trim', new THREE.TorusGeometry(1.05, 0.06, 8, 40), 0, 0.95, 0, Math.PI / 2);
    // Base shuttle console in the hangar
    block('dark', -8.6, -7.4, 0, 1.1, 17.4, 18.2); b.add('screen', box(0.95, 0.55, 0.05), -8, 1.45, 17.75, -0.3);
    scene.add(b.done());

    const globe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 3), new THREE.MeshBasicMaterial({ color: hdr(accent, 1.1), wireframe: true, transparent: true, opacity: 0.55 }));
    globe.position.set(0, 2.2, 0);
    scene.add(globe);
    const field = new THREE.Mesh(new THREE.PlaneGeometry(22, 10.5), new THREE.MeshBasicMaterial({ color: 0x3f9fff, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    field.position.set(0, 5.25, 45);
    scene.add(field);
    ticks.push((dt) => { globe.rotation.y += dt * 0.3; field.material.opacity = 0.08 + 0.02 * Math.sin(time * 2); });
    const put = (text, x, y, z, ry, w) => { const m = sign(text, 0x9fdcff, w); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); };
    const Q = Math.PI / 2;
    put('MARKET', 7.7, 3.85, -7, -Q); put('SHIPYARD', 7.7, 3.85, 7, -Q); put('LOUNGE', -7.7, 3.85, -7, Q); put('WORKSHOP', -7.7, 3.85, 7, Q);
    put(world.station.name.toUpperCase(), 0, 5, 14.6, Math.PI, 5.6); put('HANGAR', 0, 4.5, 14.55, Math.PI, 2.6); put('CONCOURSE', 0, 4.9, 15.1, 0, 5);

    // Models of the ships this yard sells
    world.station.ships.forEach((type, i) => {
      const m = makeShip(type, SHIPS[type].color);
      m.userData.plumes.forEach((p) => { p.visible = false; });
      const size = new THREE.Box3().setFromObject(m).getSize(new V());
      m.scale.setScalar(1.7 / Math.max(size.x, size.z));
      m.position.set(15, 1.7, 4 + i * 3);
      scene.add(m);
      ticks.push((dt) => { m.rotation.y += dt * 0.5; });
    });

    const lit = app.phone ? 1.5 : 1;
    scene.add(new THREE.HemisphereLight(0xdfeaff, 0x3a3540, 0.75 * lit));
    light(0xfff0d8, 16, 22, 0, 3.6, -7); light(0xfff0d8, 16, 22, 0, 3.6, 7); light(0xcfe2ff, 60, 38, 0, 8, 26);
    if (!app.phone) for (const [x, z, c] of [[12, -7, 0xffd9a0], [12, 7, 0xa8d4ff], [-12, -7, 0xff9fb8], [-12, 7, 0xffc890]]) light(c, 7, 11, x, 2.7, z);
    sun = sunlight(52, new V(0, 5, 15));
    skyPlanet(world, app.seed(index), new V(-130, -70, -560), 300);
    shipSpot = new V(0, 0, 30);
    parkShip();

    // People: some stand at counters, some stroll.
    const stand = (x, z, yaw, seed) => { const p = person([0xa85a3c, 0x4c7a9a, 0x7a8a4c, 0x8a5a9a][seed % 4], seed); p.position.set(x, 0, z); p.rotation.y = yaw; scene.add(p); people.push({ p, seed }); return p; };
    stand(14, -7, Q, 0); stand(14, 7, Q, 1); stand(-14.5, 7, -Q, 2); stand(-14.8, -7, -Q, 3); stand(-10.3, -11.3, Math.PI, 5);
    [[[-4, -11], [-4, 12]], [[4, 12], [4, -11]], [[-9, 21], [-9, 40]], [[2, 9], [10, 22]]].forEach(([a, c], i) => {
      const p = stand(...a, 0, i + 6);
      people.at(-1).path = [new V(a[0], 0, a[1]), new V(c[0], 0, c[1])];
      people.at(-1).t = i * 0.3;
      p.userData.walks = true;
    });

    const tab = (name) => () => app.openTab(name);
    const say = (lines) => () => speak(typeof lines === 'function' ? lines() : lines[Math.floor(Math.random() * lines.length)]);
    uses = [
      { at: new V(11.6, 1.2, -7), r: 2.8, label: 'Open the market', act: tab('market') },
      { at: new V(11.6, 1.2, 7), r: 2.8, label: 'Open the shipyard', act: tab('shipyard') },
      { at: new V(-12, 1.2, 7), r: 2.8, label: 'Upgrade your ship', act: tab('upgrades') },
      { at: new V(-12.2, 1.2, -7), r: 2.8, label: 'Ask the bartender for a trade tip', act: say(() => tradeTip(system, index)) },
      { at: new V(0, 1.2, 0), r: 2.6, label: 'Find other pilots', act: tab('multiplayer') },
      { at: new V(-8, 1.2, 17.8), r: 2.4, label: 'Take the shuttle to your base', act: () => app.goBase() },
      Object.assign(boarding, { at: new V(0, 1.2, 30), label: 'Board your ship and launch', act: () => app.launch() }),
    ];
    const chat = say([
      `Welcome to ${world.station.name}. Mind the cargo loaders.`, `Best view of ${world.name} is from the big window.`,
      'Pirates never travel alone in Orison. Upgrade your shields first.', 'I am saving up for an Atlas. Only a few thousand crates to go.',
      'They say the building supplies on Haven are free. Free!', 'The Arena is where pilots settle arguments.',
    ]);
    for (const who of people) if (who.p.userData.walks) uses.push({ at: who.p.position, r: 2, label: 'Talk', act: chat });
    me.pos.set(0, 0, 19);
    me.yaw = 0; me.pitch = 0;
    if (ship.solid[2] < 19.6) me.pos.z = 16.4;
  }

  // ---------- base ----------
  const S = Math.sin;
  const hill = (x, z) => {
    const d = Math.hypot(x, z), k = Math.min(1, Math.max(0, (d - PLOT - 6) / 90));
    return k * k * (34 + 26 * S(x * 0.021 + 1) * S(z * 0.017) + 12 * S(x * 0.06 + z * 0.05) + 3 * S(x * 0.21) * S(z * 0.19 + 2));
  };
  let templates = null;
  function shapes() {
    if (templates) return templates;
    const mats = materials(0xc9803a);
    templates = {};
    for (const [id, make] of Object.entries(LOOKS)) {
      const b = new Builder(mats, 0.2);
      make(b);
      templates[id] = b.done().children.map((m) => { m.geometry.userData.shared = true; return m; });
    }
    return templates;
  }
  let placed = [];
  const pose = (p, m = new THREE.Matrix4()) => m.makeRotationY((p[4] * Math.PI) / 2).setPosition(p[1], p[2] * LEVEL + (PIECES[p[0]].floor ? 0 : lift(p)), p[3]);
  // Things stand on the slab if there is one below, otherwise on the ground.
  const lift = (p) => (p[2] > 0 || pieces().some((q) => (q[0] === 'floor' || q[0] === 'pad') && q[2] === p[2] && Math.abs(q[1] - p[1]) <= (q[0] === 'pad' ? 4 : 2) && Math.abs(q[3] - p[3]) <= (q[0] === 'pad' ? 4 : 2)) ? SLAB : 0);

  let fixed = [];
  function rebuild() {
    placed.forEach((m) => { scene.remove(m); m.dispose(); });
    placed = [];
    const groups = {};
    solids = [...fixed];
    for (const p of pieces()) {
      (groups[p[0]] ??= []).push(p);
      solids.push(...pieceBoxes(p, PIECES[p[0]].floor ? 0 : lift(p)));
    }
    const m4 = new THREE.Matrix4();
    for (const [type, list] of Object.entries(groups)) for (const part of shapes()[type]) {
      const inst = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      inst.userData.shared = true;
      inst.castShadow = part.castShadow; inst.receiveShadow = true;
      list.forEach((p, i) => inst.setMatrixAt(i, pose(p, m4)));
      inst.frustumCulled = false;
      scene.add(inst);
      placed.push(inst);
    }
    sun.shadow.needsUpdate = true;
    if (build) $('count').textContent = `${pieces().length}/${MAX_PIECES}`;
  }

  function openBase() {
    // Ground
    const geo = new THREE.PlaneGeometry(900, 900, 150, 150).rotateX(-Math.PI / 2);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, hill(x, z));
      const k = 0.75 + 0.12 * S(x * 0.13 + 2 * S(z * 0.07)) + 0.1 * S(z * 0.31 + x * 0.17);
      col.set([0.42 * k, 0.36 * k, 0.33 * k], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'); x.fillStyle = '#999'; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { const v = 90 + Math.random() * 130; x.fillStyle = `rgba(${v},${v},${v},.5)`; x.beginPath(); x.arc(Math.random() * 256, Math.random() * 256, Math.random() ** 3 * 7 + 0.6, 0, 7); x.fill(); }
    const grit = new THREE.CanvasTexture(c); grit.wrapS = grit.wrapT = THREE.RepeatWrapping; grit.repeat.set(130, 130); grit.anisotropy = 8;
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: grit, bumpMap: grit, bumpScale: 2, roughness: 1, envMapIntensity: 0.4 }));
    ground.receiveShadow = true;
    scene.add(ground);
    const rock = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x6b5c54, roughness: 1, flatShading: true }), 160);
    for (let i = 0; i < 160; i++) {
      const a = i * 2.39996, d = PLOT + 5 + (i / 160) * 190, rx = Math.cos(a) * d, rz = S(a) * d, k = 0.5 + ((i * 37) % 17) / 6;
      rock.setMatrixAt(i, new THREE.Matrix4().compose(new V(rx, hill(rx, rz), rz), new THREE.Quaternion().setFromEuler(new THREE.Euler(i, i * 2, i * 3)), new V(k * 1.3, k, k)));
    }
    scene.add(rock);

    const b = new Builder(materials(0x3f8fc9), 0.16);
    b.add('floor', cyl(7, 7.3, 0.2, 40), 0, 0.1, 26); b.add('accent', new THREE.RingGeometry(5.6, 6, 48), 0, 0.215, 26, -Math.PI / 2);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.add('lamp', box(0.3, 0.12, 0.3), Math.cos(a) * 6.7, 0.24, 26 + S(a) * 6.7); }
    b.add('dark', box(1.2, 1.1, 0.8), 5, 0.75, 19); b.add('screen', box(0.95, 0.55, 0.05), 5, 1.6, 18.8, 0.3);
    // Posts mark the edge of the building area.
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; b.add('dark', cyl(0.08, 0.1, 1.2, 8), Math.cos(a) * PLOT, 0.6, S(a) * PLOT); b.add('screen', box(0.2, 0.12, 0.2), Math.cos(a) * PLOT, 1.25, S(a) * PLOT); }
    scene.add(b.done());
    fixed = [[-6.4, 0, 20.5, 6.4, 0.2, 31.5], [4.4, 0, 18.6, 5.6, 1.3, 19.4]];
    scene.add(new THREE.HemisphereLight(0x9fb6dd, 0x5a4a40, 0.7));
    sun = sunlight(42, new V(0, 0, 0));
    // A higher sun than in space, so walls cast short shadows.
    sun.position.set(45, 80, 60); sun.target.position.set(0, 0, 0); sun.shadow.needsUpdate = true;
    lights = [0, 1, 2, 3].map(() => light(0xffe2b8, 0, 11, 0, -50, 0));
    skyPlanet({ kind: 'gas', color: 0x4f86b8, air: 0x70b0ff, ring: 0xc8d4e8 }, 31, new V(-700, 620, -1900), 520);
    solids = [...fixed];
    shipSpot = new V(0, 0.2, 26);
    parkShip();
    fixed = [...solids];
    rebuild();
    uses = [
      { at: new V(5, 1.2, 19), r: 2.6, label: 'Take the shuttle back to the station', act: () => app.goStation() },
      Object.assign(boarding, { at: new V(0, 1.2, 26), label: 'Fly back to the station and launch', act: () => app.launch() }),
    ];
    me.pos.set(0, 0, 15); me.yaw = 0; me.pitch = 0;
    if (host) speak(`Welcome to ${host.name}'s base!`, 7);
    else if (!pieces().length) speak(app.touch() ? 'This land is yours. Tap Build to start. Everything is free!' : 'This land is yours. Press B to start building. Everything is free!', 9);
  }

  // Building: aim at the ground plane of the chosen floor, snap to the grid.
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0x5fe0a0, transparent: true, opacity: 0.4, depthWrite: false });
  const ghost = new THREE.Group();
  const marked = new THREE.Box3Helper(new THREE.Box3(), 0xff5040);
  const ids = Object.keys(PIECES);
  function setBuild(on) {
    if (place !== 'base' || (on && host)) return;
    line = '';
    build = on ? { type: build?.type || 'floor', turn: 0, level: 0, spot: null, aimed: null } : null;
    if (on) { scene.add(ghost, marked); drawGhost(); } else scene.remove(ghost, marked);
    marked.visible = false;
    showUi();
    rebuild();
  }
  function drawGhost() {
    ghost.clear();
    for (const part of shapes()[build.type]) ghost.add(new THREE.Mesh(part.geometry, ghostMat));
  }
  function pick(type) {
    if (!build) return;
    build.type = type;
    drawGhost();
    for (const el of $('pieces').children) { el.classList.toggle('on', el.dataset.piece === type); if (el.dataset.piece === type) el.scrollIntoView({ block: 'nearest', inline: 'center' }); }
  }
  const ray = new THREE.Ray();
  function aim() {
    ray.origin.copy(camera.position);
    camera.getWorldDirection(ray.direction);
    const def = PIECES[build.type], y = build.level * LEVEL + SLAB;
    const t = (y - ray.origin.y) / ray.direction.y;
    const flat = new V(ray.direction.x, 0, ray.direction.z).normalize();
    const hit = t > 0 && t < 14 ? ray.at(t, new V()) : ray.origin.clone().addScaledVector(flat, 6);
    let x, z, r = build.turn;
    if (def.edge) { // walls go on the nearest side of the square you look at
      const cx = Math.round(hit.x / 4) * 4, cz = Math.round(hit.z / 4) * 4, dx = hit.x - cx, dz = hit.z - cz;
      if (Math.abs(dx) > Math.abs(dz)) { x = cx + Math.sign(dx) * 2; z = cz; r = 1; } else { x = cx; z = cz + (Math.sign(dz) || 1) * 2; r = 0; }
    } else { x = Math.round(hit.x / def.snap) * def.snap; z = Math.round(hit.z / def.snap) * def.snap; }
    const p = [build.type, x, build.level, z, r];
    build.spot = p;
    build.ok = Math.hypot(x, z) < PLOT - 2 && !(Math.hypot(x, z - 26) < 9.5) && !pieces().some((q) => sameSpot(p, q)) && pieces().length < MAX_PIECES;
    pose(p).decompose(ghost.position, ghost.quaternion, ghost.scale);
    ghost.visible = !pieces().some((q) => sameSpot(p, q));
    ghostMat.color.set(build.ok ? 0x5fe0a0 : 0xff5040);
    // What the crosshair points at, for removing.
    let best = 12, found = null;
    const b3 = new THREE.Box3(), at = new V();
    pieces().forEach((q) => {
      for (const s of pieceBoxes(q, PIECES[q[0]].floor ? 0 : lift(q))) {
        b3.min.set(s[0], s[1], s[2]); b3.max.set(s[3], s[4], s[5]);
        if (ray.intersectBox(b3, at)) { const d = at.distanceTo(ray.origin); if (d < best) { best = d; found = q; } }
      }
    });
    build.aimed = found;
    marked.visible = Boolean(found);
    if (found) {
      marked.box.makeEmpty();
      for (const s of pieceBoxes(found, PIECES[found[0]].floor ? 0 : lift(found))) marked.box.expandByPoint(at.set(s[0], s[1], s[2])).expandByPoint(at.set(s[3], s[4], s[5]));
    }
  }
  function putPiece() {
    if (!build?.spot) return;
    aim();
    if (!build.ok) { speak(pieces().length >= MAX_PIECES ? `Your base is full (${MAX_PIECES} pieces).` : 'That spot is taken or outside your land.', 2); return; }
    // Do not wall yourself in.
    const at = me.pos;
    if (pieceBoxes(build.spot, PIECES[build.type].floor ? 0 : lift(build.spot)).some((s) => touching(s, at.x, at.y + 0.3, at.z))) { speak('You are standing there. Step back first.', 2); return; }
    pieces().push([...build.spot]);
    rebuild();
    app.save();
  }
  function takePiece() {
    if (!build?.aimed) return;
    pieces().splice(pieces().indexOf(build.aimed), 1);
    rebuild();
    app.save();
  }
  function level(d) { if (build) { build.level = Math.min(4, Math.max(0, build.level + d)); $('floorno').textContent = `Floor ${build.level + 1}`; } }

  // ---------- controls ----------
  function speak(text, seconds = 6) { line = text; lineUntil = time + seconds; }
  const active = () => place && !app.menuOpen();
  const look = (dx, dy, k) => { me.yaw -= dx * k; me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - dy * k)); };
  function command(what) {
    if (!active()) return;
    if (what === 'use' && near) near.act();
    if (what === 'jump' && me.ground) { me.vy = 5.4; me.ground = false; }
    if (what === 'menu') app.leave();
    if (what === 'build') setBuild(!build);
    if (what === 'place') putPiece();
    if (what === 'remove') takePiece();
    if (what === 'turn' && build) build.turn = (build.turn + 1) % 4;
    if (what === 'up') level(1);
    if (what === 'down') level(-1);
  }
  const KEYS = { KeyE: 'use', KeyF: 'use', Space: 'jump', KeyM: 'menu', KeyB: 'build', KeyR: 'turn', KeyX: 'remove', KeyT: 'up', KeyG: 'down' };
  addEventListener('keydown', (e) => {
    if (!active() || e.target.closest?.('input')) return;
    keys.add(e.code);
    if (e.repeat || !KEYS[e.code]) return;
    e.preventDefault();
    command(KEYS[e.code]);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  const view = app.renderer.domElement;
  let drag = null;
  const lock = () => {
    try { view.requestPointerLock()?.catch?.(() => { noLock = true; }); } catch { noLock = true; }
  };
  document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === view; });
  document.addEventListener('pointerlockerror', () => { noLock = true; });
  view.addEventListener('pointerdown', (e) => {
    if (!active() || e.pointerType !== 'mouse') return;
    if (locked) { if (build) command(e.button === 2 ? 'remove' : 'place'); return; }
    drag = { far: 0, button: e.button };
    if (!noLock) lock();
  });
  view.addEventListener('contextmenu', (e) => { if (place) e.preventDefault(); });
  addEventListener('pointermove', (e) => {
    if (!active() || e.pointerType !== 'mouse') return;
    if (locked) look(e.movementX, e.movementY, 0.0022);
    else if (drag) { drag.far += Math.abs(e.movementX) + Math.abs(e.movementY); look(e.movementX, e.movementY, 0.004); }
  });
  addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse') return;
    // Where the browser refuses to capture the mouse: drag to look, click to build.
    if (drag && noLock && active() && build && drag.far < 6) command(drag.button === 2 ? 'remove' : 'place');
    drag = null;
  });
  view.addEventListener('wheel', (e) => { if (active() && build) pick(ids[(ids.indexOf(build.type) + (e.deltaY > 0 ? 1 : -1) + ids.length) % ids.length]); }, { passive: true });

  const rest = makeStick($('walkstick'), (x, y) => { stick.x = x; stick.y = y; });
  let last = null;
  hold($('lookzone'), {
    down: (e) => { last = e; },
    move: (e) => { look(e.clientX - last.clientX, e.clientY - last.clientY, 0.0055); last = e; },
  });
  $('walkui').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    b.blur();
    if (b.dataset.piece) pick(b.dataset.piece); else command(b.dataset.walk);
  });
  for (const [id, p] of Object.entries(PIECES)) {
    const el = document.createElement('button');
    el.dataset.piece = id; el.textContent = p.name;
    $('pieces').append(el);
  }

  function showUi() {
    $('walkui').hidden = !place;
    $('walkui').classList.toggle('building', Boolean(build));
    $('buildbtn').hidden = place !== 'base' || Boolean(host);
    $('buildbtn').textContent = build ? 'Done' : 'Build';
    if (build) { pick(build.type); level(0); }
  }

  function updateUi() {
    const busy = app.menuOpen();
    $('walkui').hidden = busy;
    if (busy) { if (locked) document.exitPointerLock(); keys.clear(); if (stick.x || stick.y) rest(); return; }
    const t = app.touch();
    $('usebtn').hidden = !near || Boolean(build);
    $('usebtn').textContent = near ? (t ? near.label : `E: ${near.label}`) : '';
    $('walkline').textContent = time < lineUntil ? line : '';
    $('walkhelp').textContent = t ? '' : build
      ? 'Click: place · X or right click: remove · Wheel: change piece · R: turn · T/G: floor up/down · B: done'
      : `${locked || noLock ? '' : 'Click to look around · '}WASD: walk · Shift: run · Space: jump · E: use · ${place === 'base' && !host ? 'B: build · ' : ''}M: menu`;
  }

  return {
    scene, camera, me, command, pick,
    get place() { return place; },
    get build() { return build; },
    get near() { return near; },
    say: speak,
    get host() { return host; },
    get avatars() { return avatars; },
    refreshBase() { if (place === 'base') rebuild(); },
    enter(where, visit = null) {
      this.exit();
      host = visit;
      place = where;
      line = '';
      scene.background = app.sky().background;
      scene.environment = app.sky().environment;
      scene.environmentIntensity = where === 'base' ? 0.5 : 0.35;
      if (where === 'base') openBase(); else openStation();
      me.vy = 0;
      showUi();
      this.resize();
    },
    exit() {
      if (!place) return;
      if (locked) document.exitPointerLock();
      if (place === 'base') setBuild(false);
      placed = [];
      shipSpot = null;
      clear();
      place = null;
      host = null;
      keys.clear(); rest();
      showUi();
    },
    refreshShip: parkShip,
    resize() { camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 88 : 72; camera.updateProjectionMatrix(); },
    update(dt) {
      time += dt;
      if (!app.menuOpen()) {
        const on = (...c) => c.some((k) => keys.has(k));
        let x = (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0) + stick.x;
        let z = (on('KeyS', 'ArrowDown') ? 1 : 0) - (on('KeyW', 'ArrowUp') ? 1 : 0) + stick.y;
        const len = Math.hypot(x, z);
        if (len > 1) { x /= len; z /= len; }
        const speed = (on('ShiftLeft', 'ShiftRight') ? 7.5 : 4.4) * dt, s = Math.sin(me.yaw), c = Math.cos(me.yaw);
        const dx = (x * c + z * s) * speed, dz = (z * c - x * s) * speed;
        // Small steps, so nobody runs through a wall on a slow computer.
        for (let i = 0; i < 2; i++) { tryMove(dx / 2, 0); tryMove(0, dz / 2); }
        if (place === 'base') { const d = Math.hypot(me.pos.x, me.pos.z); if (d > PLOT) { me.pos.x *= PLOT / d; me.pos.z *= PLOT / d; } }
        fall(dt);
        me.bob += Math.min(1, len) * dt * 9;
      }
      for (const w of people) {
        if (!w.path) { w.p.userData.swing(time * 0.2 + w.seed, 0.08); continue; }
        const [a, b] = w.path, stop = w.p.position.distanceTo(me.pos) < 1.7;
        if (!stop) w.t += (dt * 1.3) / a.distanceTo(b);
        const k = w.t % 2, going = k < 1;
        w.p.position.lerpVectors(a, b, going ? k : 2 - k);
        const to = stop ? me.pos.clone().sub(w.p.position) : (going ? b : a).clone().sub(going ? a : b);
        w.p.rotation.y = Math.atan2(-to.x, -to.z);
        w.p.userData.swing(time + w.seed, stop ? 0 : 1);
      }
      for (const f of ticks) f(dt);
      updateAvatars(dt);
      camera.position.set(me.pos.x, me.pos.y + EYE + Math.sin(me.bob) * 0.035, me.pos.z);
      camera.rotation.set(me.pitch, me.yaw, 0);
      camera.updateMatrixWorld();
      // Nearest thing in front of you
      near = null;
      let best = -Infinity;
      const dir = camera.getWorldDirection(new V()).setY(0).normalize();
      for (const u of uses) {
        const to = u.at.clone().sub(me.pos).setY(0), d = to.length();
        if (d > u.r) continue;
        const score = dir.dot(to.normalize()) - d / u.r * 0.6;
        if (d > 0.6 && dir.dot(to) < 0.35) continue;
        if (score > best) { best = score; near = u; }
      }
      if (lights.length) {
        const lamps = pieces().filter((p) => p[0] === 'lamp').map((p) => ({ p, d: Math.hypot(p[1] - me.pos.x, p[3] - me.pos.z) + Math.abs(p[2] * LEVEL - me.pos.y) })).sort((a, b) => a.d - b.d);
        lights.forEach((l, i) => { const q = lamps[i]?.p; l.intensity = q ? 9 : 0; if (q) l.position.set(q[1], q[2] * LEVEL + 2.5, q[3]); });
      }
      if (build && !app.menuOpen()) aim();
      updateUi();
    },
  };
}

// How each building piece looks. Origin: middle of the piece, at its base.
const LOOKS = {
  floor(b) { b.add('floor', box(3.98, SLAB, 3.98), 0, SLAB / 2, 0); b.add('trim', box(4, 0.06, 4), 0, 0.08, 0); },
  wall(b) { b.add('hull', box(4, 3, 0.2), 0, 1.5, 0); b.add('dark', box(4.02, 0.25, 0.26), 0, 0.125, 0); b.add('accent', box(4.02, 0.12, 0.24), 0, 2.7, 0); },
  window(b) {
    b.add('hull', box(4, 0.9, 0.2), 0, 0.45, 0); b.add('hull', box(4, 0.6, 0.2), 0, 2.7, 0);
    for (const x of [-1.85, 1.85]) b.add('hull', box(0.3, 1.5, 0.2), x, 1.65, 0);
    b.add('trim', box(0.08, 1.5, 0.12), 0, 1.65, 0); b.add('dark', box(4.02, 0.25, 0.26), 0, 0.125, 0); b.add('glass', box(3.4, 1.5, 0.04), 0, 1.65, 0);
  },
  door(b) {
    for (const x of [-1.4, 1.4]) { b.add('hull', box(1.2, 3, 0.2), x, 1.5, 0); b.add('accent', box(0.12, 2.4, 0.32), Math.sign(x) * 0.82, 1.2, 0); }
    b.add('hull', box(1.6, 0.6, 0.2), 0, 2.7, 0); b.add('accent', box(1.76, 0.12, 0.32), 0, 2.4, 0); b.add('lamp', box(0.8, 0.06, 0.34), 0, 2.55, 0);
  },
  stairs(b) { for (let i = 0; i < 8; i++) { b.add('floor', box(1.96, 0.12, 0.52), 0, (i + 1) * LEVEL / 8 - 0.06, 1.75 - i * 0.5); b.add('trim', box(1.98, 0.04, 0.05), 0, (i + 1) * LEVEL / 8, 2 - i * 0.5); } for (const s of [-1, 1]) b.add('dark', box(0.1, 0.3, 5.1), s * 0.95, LEVEL / 2 - 0.1, 0, Math.atan2(LEVEL, 4)); },
  rail(b) { for (const x of [-1.9, -0.65, 0.65, 1.9]) b.add('dark', cyl(0.04, 0.04, 1.05, 8), x, 0.52, 0); b.add('trim', box(4, 0.08, 0.1), 0, 1.06, 0); b.add('trim', box(4, 0.04, 0.05), 0, 0.55, 0); },
  pillar(b) { b.add('hull', cyl(0.22, 0.22, 3, 16), 0, 1.5, 0); b.add('dark', cyl(0.32, 0.36, 0.3, 16), 0, 0.15, 0); b.add('dark', cyl(0.36, 0.32, 0.3, 16), 0, 2.85, 0); },
  lamp(b) { b.add('dark', cyl(0.18, 0.24, 0.12, 16), 0, 0.06, 0); b.add('trim', cyl(0.035, 0.035, 2.2, 8), 0, 1.15, 0); b.add('lamp', new THREE.SphereGeometry(0.2, 16, 12), 0, 2.35, 0); },
  bed(b) { b.add('hull', box(1.1, 0.4, 2.1), 0, 0.2, 0); b.add('soft', loft([[-1, 0.42, 0.08, 0, 5], [-0.9, 0.5, 0.12, 0, 5], [0.9, 0.5, 0.12, 0, 5], [1, 0.42, 0.08, 0, 5]]), 0, 0.5, 0); b.add('hull', box(0.7, 0.14, 0.4), 0, 0.66, -0.75); b.add('accent', box(1.14, 0.9, 0.1), 0, 0.45, -1.06); },
  table(b) { b.add('trim', box(1.6, 0.07, 0.9), 0, 0.77, 0); for (const x of [-0.7, 0.7]) b.add('dark', box(0.08, 0.74, 0.7), x, 0.37, 0); },
  chair(b) { b.add('soft', box(0.5, 0.1, 0.5), 0, 0.46, 0); b.add('soft', box(0.5, 0.6, 0.09), 0, 0.84, 0.23, 0.12); b.add('dark', cyl(0.05, 0.22, 0.42, 12), 0, 0.21, 0); },
  plant(b) { b.add('hull', cyl(0.32, 0.25, 0.45, 16), 0, 0.22, 0); for (let i = 0; i < 8; i++) { const a = i * 2.4, r = 0.1 + (i % 3) * 0.08; b.add('leaf', new THREE.ConeGeometry(0.12, 0.8 + (i % 3) * 0.25, 5), Math.cos(a) * r, 0.8 + (i % 3) * 0.1, Math.sin(a) * r, Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45); } },
  crate(b) { b.add('accent', box(0.95, 0.95, 0.95), 0, 0.48, 0); b.add('trim', box(1, 0.08, 1), 0, 0.2, 0); b.add('trim', box(1, 0.08, 1), 0, 0.76, 0); },
  console(b) { b.add('dark', box(1.4, 0.9, 0.6), 0, 0.45, 0); b.add('trim', box(1.45, 0.05, 0.65), 0, 0.92, 0); b.add('screen', box(1.2, 0.6, 0.04), 0, 1.35, -0.15, -0.2); },
  solar(b) { b.add('dark', cyl(0.08, 0.14, 1.5, 10), 0, 0.75, 0); b.add('panel', box(3, 0.06, 1.8), 0, 1.6, 0, 0.5); for (const x of [-1, 0, 1]) b.add('trim', box(0.04, 0.08, 1.82), x, 1.6, 0, 0.5); b.add('trim', box(3.02, 0.08, 0.04), 0, 1.6, 0, 0.5); },
  antenna(b) { b.add('dark', cyl(0.3, 0.4, 0.4, 12), 0, 0.2, 0); b.add('trim', cyl(0.05, 0.09, 4.4, 8), 0, 2.4, 0); b.add('hull', new THREE.SphereGeometry(0.75, 20, 8, 0, Math.PI * 2, 0, 1), 0, 3.6, 0.45, -1.1); b.add('lamp', new THREE.SphereGeometry(0.08, 8, 6), 0, 4.65, 0); },
  tank(b) { b.add('hull', new THREE.CapsuleGeometry(0.8, 1.4, 8, 24), 0, 1.6, 0); b.add('accent', cyl(0.83, 0.83, 0.25, 24), 0, 1.6, 0); b.add('dark', cyl(0.65, 0.8, 0.3, 24), 0, 0.15, 0); b.add('trim', cyl(0.07, 0.07, 1.8, 8), 0.85, 0.9, 0); },
  dome(b) { b.add('dark', cyl(2, 2, 0.3, 32), 0, 0.15, 0); b.add('glass', new THREE.SphereGeometry(1.9, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), 0, 0.3, 0); b.add('trim', new THREE.TorusGeometry(1.9, 0.06, 8, 40), 0, 0.32, 0, Math.PI / 2); for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 0.35 + (i % 4) * 0.33; b.add('leaf', new THREE.ConeGeometry(0.22, 0.7 + (i % 3) * 0.3, 6), Math.cos(a) * r, 0.7, Math.sin(a) * r); } },
  pad(b) { b.add('floor', box(8, SLAB, 8), 0, SLAB / 2, 0); b.add('accent', new THREE.RingGeometry(2.8, 3.1, 40), 0, SLAB + 0.012, 0, -Math.PI / 2); for (const x of [-3.7, 3.7]) for (const z of [-3.7, 3.7]) b.add('lamp', box(0.25, 0.12, 0.25), x, SLAB + 0.06, z); },
};

// Procedural 3D models, all original designs. Every ship points along -Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const HALF = Math.PI / 2;

// Hull plating: panel lines, rivets and wear, drawn once and shared by all models.
function plating(seed, lit, calm = false) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const N = 512;
  const make = (bg) => { const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, N, N); return [c, x]; };
  const [cc, col] = make('#d4d4d4');
  const [bc, bump] = make('#999');
  const [ec, glow] = make('#000');
  const split = (x, y, w, h, depth) => {
    if (depth && (calm ? w > 200 || h > 200 : w > 48 || h > 48)) {
      const k = Math.round((0.3 + rnd() * 0.4) * 8) / 8;
      if (w > h) { split(x, y, w * k, h, depth - 1); split(x + w * k, y, w * (1 - k), h, depth - 1); }
      else { split(x, y, w, h * k, depth - 1); split(x, y + h * k, w, h * (1 - k), depth - 1); }
      return;
    }
    const v = Math.round(calm ? 212 + rnd() * 16 : 178 + rnd() * 62);
    col.fillStyle = `rgb(${v},${v},${v})`; col.fillRect(x, y, w, h);
    const b = calm ? 150 : Math.round(130 + rnd() * 50);
    bump.fillStyle = `rgb(${b},${b},${b})`; bump.fillRect(x, y, w, h);
    col.strokeStyle = calm ? 'rgba(40,46,56,.4)' : 'rgba(30,32,38,.75)'; col.lineWidth = 1.5; col.strokeRect(x, y, w, h);
    bump.strokeStyle = '#222'; bump.lineWidth = 2.5; bump.strokeRect(x, y, w, h);
    if (!calm && rnd() < 0.22 && w > 24 && h > 14) {
      col.fillStyle = 'rgba(35,38,46,.8)'; bump.fillStyle = '#444';
      for (let i = 0; i < 4; i++) { col.fillRect(x + 5, y + 4 + i * 5, w - 10, 2); bump.fillRect(x + 5, y + 4 + i * 5, w - 10, 2); }
    }
    if (lit) for (let i = 8; i < w - 8; i += 11) if (rnd() < 0.34) {
      glow.fillStyle = ['#ffd9a0', '#ffe9c8', '#a8d8ff'][Math.floor(rnd() * 3)];
      glow.fillRect(x + i, y + h * 0.5, 5, 3);
    }
  };
  split(0, 0, N, N, 9);
  if (!calm) for (let i = 0; i < 260; i++) { col.fillStyle = `rgba(25,22,20,${rnd() * 0.12})`; col.fillRect(rnd() * N, rnd() * N, 1 + rnd() * 3, 10 + rnd() * 60); }
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { map: tex(cc, true), bumpMap: tex(bc), glow: tex(ec, true) };
}
export const shipPlates = plating(77, false);
export const stationPlates = plating(4242, true);
export const roomPlates = plating(909, false, true); // large, clean panels for interiors

export const hdr = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
export const paint = (color, plates = shipPlates, extra = {}) => new THREE.MeshStandardMaterial({
  color, map: plates.map, bumpMap: plates.bumpMap, bumpScale: 1.2, metalness: 0.55, roughness: 0.42, ...extra,
});

// Map the plating onto any shape by projecting it along each triangle's main axis.
function plateUV(geo, scale) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    b.cross(c);
    const x = Math.abs(b.x), y = Math.abs(b.y), z = Math.abs(b.z);
    const [u, v] = x > y && x > z ? ['z', 'y'] : y > z ? ['z', 'x'] : ['x', 'y'];
    for (let j = 0; j < 3; j++) {
      a.fromBufferAttribute(p, i + j);
      uv[(i + j) * 2] = a[u] * scale; uv[(i + j) * 2 + 1] = a[v] * scale;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// Collects shapes per material and merges them, so a detailed model is only a few draws.
export class Builder {
  constructor(mats, uvScale) { this.mats = mats; this.uvScale = uvScale; this.bins = {}; this.group = new THREE.Group(); this.plumes = []; }
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    (this.bins[mat] ??= []).push(plateUV(geo, this.uvScale));
    return this;
  }
  engine(x, y, z, r) {
    this.add('dark', new THREE.CylinderGeometry(r * 1.05, r * 0.82, r * 1.5, 20, 1, true), x, y, z, HALF);
    this.add('trim', new THREE.TorusGeometry(r * 1.05, r * 0.1, 8, 24), x, y, z + r * 0.75);
    this.add('dark', new THREE.CylinderGeometry(r * 0.8, r * 0.95, r * 0.8, 20), x, y, z - r * 0.9, HALF);
    this.add('glow', new THREE.CircleGeometry(r * 0.8, 20), x, y, z + r * 0.1);
    const plume = new THREE.Mesh(plumeGeo, plumeMat);
    plume.position.set(x, y, z + r * 0.2);
    plume.scale.set(r, r, r * 4);
    plume.userData.r = r;
    this.plumes.push(plume);
    this.group.add(plume);
  }
  gun(x, y, z, len) {
    this.add('dark', new THREE.BoxGeometry(0.42, 0.42, len * 0.45), x, y, z + len * 0.2);
    this.add('trim', new THREE.CylinderGeometry(0.09, 0.12, len, 10), x, y, z - len * 0.35, HALF);
  }
  light(mat, x, y, z) { this.add(mat, new THREE.SphereGeometry(0.13, 8, 6), x, y, z); }
  done() {
    for (const [mat, list] of Object.entries(this.bins)) {
      const mesh = new THREE.Mesh(mergeGeometries(list), this.mats[mat]);
      mesh.castShadow = mesh.receiveShadow = !['glow', 'red', 'green', 'lamp', 'glass', 'screen'].includes(mat);
      this.group.add(mesh);
    }
    this.group.userData.plumes = this.plumes;
    return this.group;
  }
}

const plumeGeo = new THREE.ConeGeometry(0.78, 1, 20, 6, true).rotateX(HALF).translate(0, 0, 0.5);
const plumeMat = new THREE.ShaderMaterial({
  vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
varying float vT; varying float vF; void main(){ vT = position.z; vec4 mv = modelViewMatrix*vec4(position,1.); vF = abs(dot(normalize(normalMatrix*normal), normalize(-mv.xyz))); gl_Position = projectionMatrix*mv;
#include <logdepthbuf_vertex>
}`,
  fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
varying float vT; varying float vF; void main(){
#include <logdepthbuf_fragment>
float k = pow(1.-vT,2.)*(.25+vF); gl_FragColor = vec4(mix(vec3(.1,.35,1.),vec3(.7,.95,1.),k)*k*.9,1.); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
});
plumeMat.userData.shared = true;
plumeGeo.userData.shared = true;

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// Smooth body through cross-sections: [z, halfWidth, halfHeight, y, squareness 2 (round) .. 8 (boxy)]
export function loft(sections, sides = 32) {
  const pos = [], idx = [];
  for (const [z, w, h, y = 0, sq = 2.5] of sections) {
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pos.push(Math.sign(c) * Math.abs(c) ** (2 / sq) * w, y + Math.sign(s) * Math.abs(s) ** (2 / sq) * h, z);
    }
  }
  for (let r = 0; r < sections.length - 1; r++) for (let i = 0; i < sides; i++) {
    const a = r * sides + i, b = r * sides + ((i + 1) % sides), c = a + sides, d = b + sides;
    idx.push(a, c, b, b, c, d);
  }
  for (const [ring, flip] of [[0, false], [sections.length - 1, true]]) {
    const start = pos.length / 3;
    for (let i = 0; i < sides; i++) pos.push(...pos.slice((ring * sides + i) * 3, (ring * sides + i) * 3 + 3));
    for (let i = 1; i < sides - 1; i++) idx.push(start, start + (flip ? i : i + 1), start + (flip ? i + 1 : i));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  // Reverse winding so faces point outwards.
  for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Flat bevelled plate from an outline of [x, z] points.
export function plate(points, thick) {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelSize: 0.1, bevelThickness: thick * 0.4, bevelSegments: 2, steps: 1 });
  return g.translate(0, 0, -thick / 2).rotateX(HALF);
}
const mirror = (pts, s) => (s > 0 ? pts : pts.map(([x, z]) => [-x, z]).reverse());

const SHAPES = {
  sparrow(b) {
    b.add('hull', loft([[-5.4, 0.12, 0.1, -0.15], [-4, 0.62, 0.42, -0.1], [-1.5, 1.15, 0.8], [1.5, 1.35, 0.95, 0, 3], [3, 1.15, 0.8, 0, 3.5]]));
    b.add('glass', loft([[-3, 0.1, 0.05, 0.42], [-2, 0.5, 0.42, 0.62], [-0.6, 0.6, 0.55, 0.78], [0.8, 0.3, 0.2, 0.9]]));
    for (const s of [-1, 1]) {
      b.add('hull', plate(mirror([[1, -0.8], [4.9, 1.7], [4.9, 2.9], [1, 2.8]], s), 0.18), 0, -0.15, 0, 0, 0, s * -0.08);
      b.add('accent', plate(mirror([[3.7, 0.95], [4.3, 1.33], [4.3, 2.95], [3.7, 2.95]], s), 0.22), 0, -0.15, 0, 0, 0, s * -0.08);
      b.add('hull', loft([[-0.6, 0.35, 0.35], [0.4, 0.62, 0.6, 0, 3], [3, 0.6, 0.6, 0, 3]]), s * 1.35, 0.1, 0.3);
      b.add('dark', box(0.5, 0.5, 0.3), s * 1.35, 0.1, -0.35);
      b.engine(s * 1.35, 0.1, 3.9, 0.55);
      b.gun(s * 2.5, -0.4, 0.4, 2.4);
      b.light(s > 0 ? 'green' : 'red', s * 5, -0.52, 2.3);
    }
    b.add('accent', plate([[0, 0], [1.7, 1.2], [1.7, 1.9], [0, 2.2]], 0.12), 0, 0.8, 1.2, 0, 0, HALF);
  },
  mule(b) {
    b.add('hull', loft([[-6.6, 1.1, 0.7, -0.3, 4], [-5.8, 1.7, 1.25, 0, 5], [-3, 1.8, 1.5, 0.1, 6], [-2.4, 1.4, 1.2, 0, 6]]));
    b.add('glass', loft([[-6.45, 0.95, 0.12, 0.45, 5], [-5.6, 1.35, 0.42, 0.8, 5], [-4.7, 1.2, 0.35, 1.25, 5]]));
    b.add('dark', box(1.1, 1.1, 9), 0, 0, 1.6);
    for (const s of [-1, 1]) for (const z of [-0.6, 2.5]) {
      b.add('accent', loft([[-1.4, 1.1, 1.1, 0, 9], [-1.25, 1.25, 1.25, 0, 9], [1.25, 1.25, 1.25, 0, 9], [1.4, 1.1, 1.1, 0, 9]]), s * 1.95, 0, z);
      b.add('trim', box(2.62, 2.62, 0.18), s * 1.95, 0, z - 0.6);
      b.add('trim', box(2.62, 2.62, 0.18), s * 1.95, 0, z + 0.6);
    }
    b.add('hull', loft([[4.2, 2.3, 1.1, 0, 5], [5, 2.7, 1.3, 0, 5], [6, 2.4, 1.1, 0, 5]]));
    b.add('trim', new THREE.CylinderGeometry(0.05, 0.05, 1.8, 6), 0.8, 2.2, -3.4);
    for (const s of [-1, 1]) { b.engine(s * 1.35, 0, 6.8, 0.8); b.gun(s * 1.6, -1.15, -4.6, 2); b.light(s > 0 ? 'green' : 'red', s * 2.75, 0.4, 5); }
  },
  kestrel(b) {
    b.add('hull', loft([[-7.5, 0.06, 0.05, -0.2], [-5, 0.5, 0.32, -0.12], [-2, 0.95, 0.68], [1, 1.25, 0.8, 0, 3], [3.6, 0.95, 0.62, 0, 3]]));
    b.add('glass', loft([[-4, 0.06, 0.04, 0.22], [-2.9, 0.4, 0.36, 0.45], [-1.3, 0.5, 0.48, 0.6], [0.4, 0.2, 0.15, 0.78]]));
    for (const s of [-1, 1]) {
      // Forward-swept wings with split tips.
      b.add('hull', plate(mirror([[0.9, -0.2], [2.6, 0.4], [5.8, -2.6], [6, -1.7], [3.4, 2.4], [0.9, 2.9]], s), 0.16), 0, -0.05, 0, 0, 0, s * 0.1);
      b.add('accent', plate(mirror([[4.5, -1.45], [5.8, -2.65], [6, -1.7], [4.8, 0.22]], s), 0.2), 0, -0.05, 0, 0, 0, s * 0.1);
      b.add('accent', plate([[0, 0], [2, 1.5], [2, 2.2], [0, 2.4]], 0.1), s * 0.85, 0.45, 1.2, 0, 0, HALF - s * 0.45);
      b.add('dark', loft([[-1.2, 0.3, 0.42, 0, 5], [1.8, 0.45, 0.45, 0, 4]]), s * 1.15, -0.15, 0);
      b.gun(s * 3.4, 0.05, -0.8, 3.6);
      b.engine(s * 0.62, 0, 4.1, 0.55);
      b.light(s > 0 ? 'green' : 'red', s * 5.95, 0.55, -1.9);
    }
  },
  pathfinder(b) {
    b.add('hull', loft([[-6.2, 0.7, 0.55, -0.1], [-4.6, 1.35, 1.05], [-1, 1.6, 1.35, 0, 2.6], [3.4, 1.45, 1.2, 0, 3], [4.6, 1.05, 0.95, 0, 3]]));
    b.add('glass', loft([[-6.6, 0.25, 0.2, -0.05], [-6, 0.78, 0.6, 0], [-5, 1.2, 0.86, 0.15], [-3.9, 0.8, 0.5, 0.75]]));
    // Broken ring that carries the sensors.
    for (const s of [-1, 1]) {
      b.add('hull', new THREE.TorusGeometry(3.9, 0.36, 10, 40, 2.3), 0, 0, 0.9, 0, 0, s > 0 ? -1.15 : Math.PI - 1.15);
      b.add('accent', new THREE.TorusGeometry(3.9, 0.42, 10, 20, 0.7), 0, 0, 0.9, 0, 0, s > 0 ? -0.35 : Math.PI - 0.35);
      b.add('dark', loft([[-0.8, 0.95, 0.16, 0, 4], [0.9, 0.95, 0.16, 0, 4]]), s * 2.5, 0, 0.9);
      b.engine(s * 3.9, 0, 2.1, 0.55);
      b.add('hull', loft([[-1.2, 0.2, 0.2], [0, 0.62, 0.62], [1.4, 0.6, 0.6]]), s * 3.9, 0, 0.3);
      b.gun(s * 1.1, -1.15, -2.6, 2.4);
      b.light(s > 0 ? 'green' : 'red', s * 4.4, 0.5, 0.9);
    }
    b.add('trim', new THREE.SphereGeometry(0.8, 20, 10, 0, Math.PI * 2, 0, 1.1), 0, 2.4, 1.6, 2.6);
    b.add('dark', new THREE.CylinderGeometry(0.08, 0.14, 1.2, 8), 0, 1.7, 1.7);
    b.engine(0, 0, 5.5, 0.95);
  },
  warden(b) {
    b.add('hull', loft([[-9, 0.5, 0.3, -0.4, 4], [-7.4, 1.3, 0.75, -0.25, 4], [-3.5, 2, 1.25, 0, 4], [2.5, 2.2, 1.45, 0, 5], [5, 1.8, 1.2, 0, 5]]));
    b.add('accent', loft([[-6.6, 0.5, 0.2, 0.6, 4], [-3, 0.95, 0.4, 1.15, 4], [2, 0.95, 0.4, 1.35, 4], [3.6, 0.6, 0.2, 1.3, 4]]));
    b.add('glass', loft([[-3.6, 0.4, 0.1, 1.5, 4], [-2.8, 0.75, 0.4, 1.7, 4], [-1.2, 0.75, 0.45, 1.85, 4], [-0.6, 0.5, 0.3, 1.8, 4]]));
    for (const s of [-1, 1]) {
      b.add('hull', loft([[-3.6, 0.5, 0.45, 0, 4], [-2.4, 1.05, 0.85, 0, 4], [3.2, 1.15, 0.95, 0, 4], [4.6, 0.95, 0.8, 0, 4]]), s * 3.7, -0.35, 0.9);
      b.add('dark', box(2.2, 0.7, 3.4), s * 2.4, -0.25, 1.2);
      b.add('accent', plate(mirror([[4.4, -0.6], [6.3, 1.6], [6.3, 3.6], [4.4, 3.4]], s), 0.2), 0, -0.3, 0.4, 0, 0, s * -0.12);
      b.gun(s * 3.3, 0.55, -2.9, 4.2); b.gun(s * 4.1, 0.55, -2.9, 4.2);
      b.engine(s * 3.7, -0.35, 6, 0.8);
      b.light(s > 0 ? 'green' : 'red', s * 6.35, -1.05, 3);
    }
    b.add('dark', new THREE.CylinderGeometry(0.7, 0.85, 0.5, 20), 0, 1.85, 1.4);
    b.gun(-0.25, 2.2, 0.7, 2.2); b.gun(0.25, 2.2, 0.7, 2.2);
    b.engine(0, 0, 6.2, 1.15);
  },
  atlas(b) {
    b.add('hull', loft([[-14, 1.6, 0.8, -0.6, 5], [-12.8, 2.3, 1.7, -0.1, 5], [-9.4, 2.4, 2, 0, 6], [-8.6, 1.7, 1.4, 0, 6]]));
    b.add('glass', loft([[-13.7, 1.35, 0.1, 0.35, 6], [-12.6, 1.8, 0.4, 1, 6], [-11.4, 1.6, 0.35, 1.8, 6]]));
    b.add('dark', box(1.8, 1.8, 20), 0, 0, 1);
    b.add('hull', box(1.1, 0.5, 18), 0, 2.15, 0.6);
    for (const s of [-1, 1]) for (const z of [-5.4, -0.4, 4.6]) {
      b.add(z === -0.4 ? 'accent' : 'hull', loft([[-2.2, 1.85, 1.75, 0, 9], [-2, 2.05, 1.95, 0, 9], [2, 2.05, 1.95, 0, 9], [2.2, 1.85, 1.75, 0, 9]]), s * 3.05, 0, z);
      for (const o of [-1.2, 0, 1.2]) b.add('trim', box(4.28, 4.08, 0.16), s * 3.05, 0, z + o);
    }
    b.add('hull', loft([[7.6, 3, 1.7, 0, 5], [8.8, 4.7, 2.3, 0, 5], [11, 4.5, 2.2, 0, 5], [11.8, 3.9, 1.8, 0, 5]]));
    b.add('accent', box(9.6, 0.35, 1.3), 0, 0, 9.9);
    for (const x of [-2.9, 0, 2.9]) b.engine(x, 0, 12.8, 1.2);
    for (const s of [-1, 1]) {
      b.gun(s * 2.2, -1.5, -11, 2.8);
      b.add('trim', new THREE.CylinderGeometry(0.06, 0.06, 3, 6), s * 1.1, 3, -10);
      b.light(s > 0 ? 'green' : 'red', s * 4.85, 0.8, 9.8);
    }
  },
};

export function makeShip(type, color, pirate = false) {
  const main = pirate ? 0x33302f : 0xb4bbc4;
  const b = new Builder({
    hull: paint(main),
    accent: paint(color, shipPlates, { metalness: 0.35 }),
    dark: paint(0x3a3f49, shipPlates, { metalness: 0.8, roughness: 0.5 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x8d949e, metalness: 0.95, roughness: 0.28 }),
    glass: new THREE.MeshStandardMaterial({ color: pirate ? 0x2a0c06 : 0x071724, metalness: 0.9, roughness: 0.06, envMapIntensity: 2.2 }),
    glow: new THREE.MeshBasicMaterial({ color: hdr(0x5fc0ff, 1.5) }),
    red: new THREE.MeshBasicMaterial({ color: hdr(0xff2a20, 5) }),
    green: new THREE.MeshBasicMaterial({ color: hdr(0x2aff6a, 4) }),
  }, 0.11);
  (SHAPES[type] || SHAPES.sparrow)(b);
  return b.done();
}

// Lengthen the engine flames with power (0 to 2).
export function setThrust(ship, power, time) {
  for (const p of ship.userData.plumes) p.scale.z = p.userData.r * (0.6 + power * 6) * (0.94 + 0.06 * Math.sin(time * 55 + p.position.x));
}

export function makeStation() {
  const b = new Builder({
    hull: paint(0xb9c0ca, stationPlates, { emissive: 0xffffff, emissiveMap: stationPlates.glow, emissiveIntensity: 1.3 }),
    dark: paint(0x4a505c, stationPlates, { metalness: 0.75 }),
    accent: paint(0xc9803a, shipPlates),
    trim: new THREE.MeshStandardMaterial({ color: 0x8d949e, metalness: 0.95, roughness: 0.3 }),
    panel: new THREE.MeshStandardMaterial({ color: 0x142a5c, metalness: 0.85, roughness: 0.22 }),
    lamp: new THREE.MeshBasicMaterial({ color: hdr(0xffc56a, 4) }),
    red: new THREE.MeshBasicMaterial({ color: hdr(0xff2a20, 6) }),
  }, 0.028);
  const tube = (mat, r1, r2, h, y, n = 32) => b.add(mat, new THREE.CylinderGeometry(r1, r2, h, n), 0, y, 0);
  tube('hull', 8, 8, 34, 0); tube('dark', 9, 9, 3, 11); tube('dark', 9, 9, 3, -11);
  tube('hull', 4.5, 8, 7, 20.5); tube('accent', 8.2, 8.2, 1.4, 5); tube('hull', 8, 5, 8, -21);
  tube('trim', 2.4, 2.4, 14, 30, 16); tube('dark', 5, 5, 5, -27, 6);
  b.add('trim', new THREE.CylinderGeometry(0.2, 0.4, 20, 8), 0, 46, 0);
  b.add('red', new THREE.SphereGeometry(0.7, 10, 8), 0, 56, 0);
  // Habitat ring built from segments, with gaps lit between them.
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, x = Math.sin(a) * 44, z = Math.cos(a) * 44;
    b.add(i % 6 === 0 ? 'accent' : 'hull', loft([[-5, 3.6, 3.2, 0, 6], [-4.6, 4.4, 4, 0, 6], [4.6, 4.4, 4, 0, 6], [5, 3.6, 3.2, 0, 6]]), x, 0, z, 0, a + HALF, 0);
    if (i % 3 === 0) b.add('lamp', box(0.8, 0.5, 5), Math.sin(a) * 48.6, 0, Math.cos(a) * 48.6, 0, a + HALF, 0);
  }
  b.add('dark', new THREE.TorusGeometry(44, 2.6, 12, 96), 0, 0, 0, HALF);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.add('hull', new THREE.CylinderGeometry(1.7, 1.7, 34, 14), Math.sin(a) * 25, 0, Math.cos(a) * 25, HALF, 0, -a);
    b.add('trim', new THREE.TorusGeometry(2, 0.3, 8, 20), Math.sin(a) * 25, 0, Math.cos(a) * 25, 0, a, 0);
  }
  for (const s of [-1, 1]) {
    b.add('trim', new THREE.CylinderGeometry(0.5, 0.5, 74, 8), 0, 32 * s, 0, 0, 0, HALF);
    for (const x of [-30, -20, 20, 30]) {
      b.add('panel', box(9, 0.3, 24), x, 32 * s, 0);
      for (const k of [-8, 0, 8]) b.add('trim', box(9.1, 0.42, 0.25), x, 32 * s, k);
    }
  }
  return b.done();
}

export function makeRocks(count, center, spread, rnd) {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 0.8 + 0.22 * Math.sin(v.x * 3.1 + 1) * Math.cos(v.y * 2.7) + 0.12 * Math.sin(v.z * 7 + v.x * 5) + 0.05 * Math.sin(v.y * 17 + v.z * 13);
    p.setXYZ(i, v.x * k, v.y * k * 0.8, v.z * k);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x7d7166, roughness: 0.95, metalness: 0.1, flatShading: true, envMapIntensity: 0.4 }), count);
  const rocks = [];
  const m = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2, d = spread * (0.55 + rnd() * 0.6);
    const pos = new THREE.Vector3(Math.cos(a) * d, (rnd() - 0.5) * 160, Math.sin(a) * d).add(center);
    const r = 2 + rnd() ** 4 * 34;
    m.compose(pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6)), new THREE.Vector3(r, r * (0.7 + rnd() * 0.4), r));
    mesh.setMatrixAt(i, m);
    rocks.push({ pos, r: r * 0.9 });
  }
  mesh.frustumCulled = false;
  return { mesh, rocks };
}

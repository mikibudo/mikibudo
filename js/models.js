// Procedural 3D models. Every ship points along -Z.
import * as THREE from 'three';

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.55, flatShading: true, ...extra });

function part(group, geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  group.add(m);
  return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n);
const cyl = (r, h, n = 8) => new THREE.CylinderGeometry(r, r, h, n);

export function makeShip(type, color) {
  const g = new THREE.Group();
  const hull = mat(color);
  const dark = mat(0x2a2f3a);
  const glass = mat(0x66ccff, { emissive: 0x1d5f88 });
  const glow = new THREE.MeshBasicMaterial({ color: 0x6fd6ff });
  const nozzle = (x, y, z, r) => {
    part(g, cyl(r, 1.4), dark, x, y, z, Math.PI / 2);
    part(g, new THREE.CircleGeometry(r * 0.8, 10), glow, x, y, z + 0.75);
  };
  const HALF = Math.PI / 2;

  if (type === 'mule') {
    part(g, box(3, 2.4, 3), hull, 0, 0, -4);
    part(g, box(2.2, 0.8, 1), glass, 0, 0.8, -5.4);
    part(g, box(1, 1, 8), dark, 0, 0, 1);
    for (const x of [-2, 2]) for (const z of [-0.5, 3]) part(g, box(2.4, 2.4, 3), hull, x, 0, z);
    nozzle(-1.2, 0, 5.4, 0.9); nozzle(1.2, 0, 5.4, 0.9);
  } else if (type === 'kestrel') {
    part(g, cone(1.1, 9, 4), hull, 0, 0, -1, -HALF);
    part(g, box(0.9, 0.6, 1.8), glass, 0, 0.7, -0.5);
    for (const s of [-1, 1]) {
      part(g, box(5, 0.2, 1.8), hull, s * 2.6, 0, 1.6, 0, s * 0.55);
      part(g, box(0.25, 0.25, 4), dark, s * 4.4, 0, 1);
      part(g, box(0.15, 2, 1.4), hull, s * 1, 1, 3, 0, 0, -s * 0.4);
    }
    nozzle(0, 0, 3.8, 0.9);
  } else if (type === 'pathfinder') {
    part(g, cyl(1.5, 7), hull, 0, 0, 0, HALF);
    part(g, new THREE.SphereGeometry(1.5, 10, 8), glass, 0, 0, -3.6);
    part(g, new THREE.TorusGeometry(3.4, 0.35, 6, 24), hull, 0, 0, 0.5);
    part(g, box(6.8, 0.25, 0.6), dark, 0, 0, 0.5);
    part(g, box(0.1, 3, 0.1), dark, 0, 2.4, 1.5);
    nozzle(0, 0, 4.2, 1.2);
  } else if (type === 'warden') {
    part(g, box(3.6, 2.2, 9), hull, 0, 0, 0);
    part(g, cone(2.2, 3.5, 4), hull, 0, 0, -6, -HALF, 0, 0);
    part(g, box(2, 1, 2.4), glass, 0, 1.5, -1.5);
    for (const s of [-1, 1]) {
      part(g, box(2.6, 1.4, 5), dark, s * 3, -0.2, 1.5);
      for (const y of [0.3, -0.7]) part(g, cyl(0.2, 4), hull, s * 3.4, y, -2.5, HALF);
      nozzle(s * 3, -0.2, 4.7, 0.8);
    }
    nozzle(0, 0, 5.2, 1.3);
  } else if (type === 'atlas') {
    part(g, box(4, 3.4, 4), hull, 0, 0, -10);
    part(g, box(3, 1, 1), glass, 0, 1.2, -12);
    part(g, box(1.6, 1.6, 20), dark, 0, 0, 2);
    for (const x of [-3, 3]) for (const z of [-5, 0, 5]) part(g, box(4, 3.6, 4.4), hull, x, 0, z);
    part(g, box(8, 4, 2.5), dark, 0, 0, 10);
    for (const x of [-2.5, 0, 2.5]) nozzle(x, 0, 11.8, 1.1);
  } else { // sparrow
    part(g, cone(1.4, 7, 5), hull, 0, 0, -0.5, -HALF);
    part(g, box(1.1, 0.7, 1.4), glass, 0, 0.8, 0.2);
    part(g, box(8, 0.25, 1.6), hull, 0, -0.2, 1.8);
    part(g, box(0.2, 1.6, 1.2), dark, 0, 1, 2.6);
    nozzle(-0.9, 0, 3.2, 0.6); nozzle(0.9, 0, 3.2, 0.6);
  }
  return g;
}

export function makeStation() {
  const g = new THREE.Group();
  const body = mat(0xaab2c0);
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffcf5a });
  part(g, cyl(10, 46, 10), body);
  part(g, new THREE.TorusGeometry(42, 5, 8, 40), body, 0, 0, 0, Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    part(g, box(2, 2, 40), body, Math.sin(a) * 22, 0, Math.cos(a) * 22, 0, a);
    part(g, box(3, 3, 3), lamp, Math.sin(a) * 48, 0, Math.cos(a) * 48);
  }
  part(g, new THREE.SphereGeometry(3, 8, 8), lamp, 0, 27, 0);
  return g;
}

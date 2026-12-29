// Rules for base building, with no rendering, so they can be tested in Node.
// A placed piece is [type, x, level, z, quarter turns]. Everything is free.
export const LEVEL = 3.25; // height of one storey
export const SLAB = 0.25; // thickness of a floor
export const MAX_PIECES = 600;
export const PLOT = 40; // radius of the building area in metres

// solid: boxes [centre x, bottom y, centre z, width, height, depth]
const steps = Array.from({ length: 8 }, (_, i) => [0, 0, 1.75 - i * 0.5, 2, ((i + 1) * LEVEL) / 8, 0.5]);
export const PIECES = {
  floor:   { name: 'Floor / roof', snap: 4, floor: true, solid: [[0, 0, 0, 4, SLAB, 4]] },
  wall:    { name: 'Wall', edge: true, solid: [[0, 0, 0, 4, 3, 0.2]] },
  window:  { name: 'Window', edge: true, solid: [[0, 0, 0, 4, 3, 0.2]] },
  door:    { name: 'Doorway', edge: true, solid: [[-1.4, 0, 0, 1.2, 3, 0.2], [1.4, 0, 0, 1.2, 3, 0.2], [0, 2.4, 0, 1.6, 0.6, 0.2]] },
  stairs:  { name: 'Stairs', snap: 1, solid: steps },
  rail:    { name: 'Railing', edge: true, solid: [[0, 0, 0, 4, 1.1, 0.12]] },
  pillar:  { name: 'Pillar', snap: 1, solid: [[0, 0, 0, 0.5, 3, 0.5]] },
  lamp:    { name: 'Lamp', snap: 0.5, solid: [[0, 0, 0, 0.3, 2.5, 0.3]] },
  bed:     { name: 'Bed', snap: 0.5, solid: [[0, 0, 0, 1.1, 0.6, 2.1]] },
  table:   { name: 'Table', snap: 0.5, solid: [[0, 0, 0, 1.6, 0.8, 0.9]] },
  chair:   { name: 'Chair', snap: 0.5, solid: [[0, 0, 0, 0.5, 0.5, 0.5]] },
  plant:   { name: 'Plant', snap: 0.5, solid: [[0, 0, 0, 0.6, 1.2, 0.6]] },
  crate:   { name: 'Crate', snap: 0.5, solid: [[0, 0, 0, 1, 0.96, 1]] },
  console: { name: 'Computer', snap: 0.5, solid: [[0, 0, 0, 1.4, 1.6, 0.6]] },
  solar:   { name: 'Solar panel', snap: 1, solid: [[0, 0, 0, 0.4, 2, 0.4], [0, 1.1, 0, 3, 1, 1.6]] },
  antenna: { name: 'Antenna', snap: 1, solid: [[0, 0, 0, 0.8, 4.6, 0.8]] },
  tank:    { name: 'Tank', snap: 1, solid: [[0, 0, 0, 1.6, 3.1, 1.6]] },
  dome:    { name: 'Garden dome', snap: 1, solid: [[0, 0, 0, 3.8, 2.2, 3.8]] },
  pad:     { name: 'Landing pad', snap: 4, floor: true, solid: [[0, 0, 0, 8, SLAB, 8]] },
};

// World boxes [x0, y0, z0, x1, y1, z1] that block walking.
export function pieceBoxes([type, x, level, z, turn], lift = 0) {
  const y = level * LEVEL + lift;
  return PIECES[type].solid.map(([cx, by, cz, w, h, d]) => {
    const [ox, oz] = [[cx, cz], [cz, -cx], [-cx, -cz], [-cz, cx]][turn];
    const [hw, hd] = turn % 2 ? [d / 2, w / 2] : [w / 2, d / 2];
    return [x + ox - hw, y + by, z + oz - hd, x + ox + hw, y + by + h, z + oz + hd];
  });
}

// Two walls on one edge, or two of the same thing in one place, are not allowed.
export function sameSpot(a, b) {
  const kind = (p) => (PIECES[p[0]].edge ? 'edge' : p[0]);
  return kind(a) === kind(b) && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

// Keep only valid pieces from a save.
export function cleanBase(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((p) => Array.isArray(p) && Object.hasOwn(PIECES, p[0])
    && Number.isFinite(p[1]) && Number.isFinite(p[3]) && Math.hypot(p[1], p[3]) < PLOT
    && Number.isInteger(p[2]) && p[2] >= 0 && p[2] <= 4 && [0, 1, 2, 3].includes(p[4])).slice(0, MAX_PIECES);
}

// A whole base as short text, five characters per piece, so it can be shared live.
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const TYPES = Object.keys(PIECES); // new pieces go at the end, so older codes keep working
export function encodeBase(list) {
  return list.map(([type, x, level, z, turn]) => {
    let n = TYPES.indexOf(type) + 32 * (Math.round(x * 2) + 80) + 8192 * (Math.round(z * 2) + 80) + 2097152 * level + 16777216 * turn;
    let out = '';
    for (let i = 0; i < 5; i++) { out += ABC[n % 64]; n = Math.floor(n / 64); }
    return out;
  }).join('');
}
export function decodeBase(text) {
  if (typeof text !== 'string') return [];
  const list = [];
  for (let i = 0; i + 5 <= text.length && list.length < MAX_PIECES; i += 5) {
    let n = 0;
    for (let k = 4; k >= 0; k--) n = n * 64 + ABC.indexOf(text[i + k]);
    if (n < 0) continue;
    list.push([TYPES[n % 32], (Math.floor(n / 32) % 256 - 80) / 2, Math.floor(n / 2097152) % 8, (Math.floor(n / 8192) % 256 - 80) / 2, Math.floor(n / 16777216) % 4]);
  }
  return cleanBase(list);
}

// Static game content. All names are original.
export const COMMODITIES = [
  { id: 'water', name: 'Water', base: 20 },
  { id: 'food', name: 'Food', base: 35 },
  { id: 'ore', name: 'Ore', base: 60 },
  { id: 'parts', name: 'Machine parts', base: 140 },
  { id: 'meds', name: 'Medicine', base: 220 },
  { id: 'tech', name: 'Electronics', base: 320 },
  { id: 'crystal', name: 'Crystals', base: 600 },
];

export const SHIPS = {
  sparrow:    { name: 'Sparrow',    role: 'Starter',       price: 8000,   hull: 100, shield: 60,  cargo: 12,  speed: 90,  turn: 1.7, damage: 9,  cooldown: 0.22, guns: 2, color: 0x9fb4c8 },
  mule:       { name: 'Mule',       role: 'Light hauler',  price: 32000,  hull: 180, shield: 80,  cargo: 48,  speed: 70,  turn: 1.1, damage: 9,  cooldown: 0.28, guns: 2, color: 0xd7a94b },
  kestrel:    { name: 'Kestrel',    role: 'Fighter',       price: 55000,  hull: 150, shield: 130, cargo: 8,   speed: 140, turn: 2.5, damage: 13, cooldown: 0.16, guns: 2, color: 0xc8534a },
  pathfinder: { name: 'Pathfinder', role: 'Explorer',      price: 90000,  hull: 220, shield: 180, cargo: 40,  speed: 120, turn: 1.7, damage: 14, cooldown: 0.22, guns: 2, color: 0x5fb59a },
  warden:     { name: 'Warden',     role: 'Gunship',       price: 180000, hull: 420, shield: 320, cargo: 30,  speed: 95,  turn: 1.3, damage: 18, cooldown: 0.18, guns: 4, color: 0x7a6fb0 },
  atlas:      { name: 'Atlas',      role: 'Heavy freighter', price: 260000, hull: 500, shield: 260, cargo: 220, speed: 60, turn: 0.8, damage: 12, cooldown: 0.25, guns: 4, color: 0x8c9096 },
};

export const UPGRADES = {
  shield:  { name: 'Shields', stat: 'shield', step: 0.25, cost: 0.15 },
  weapons: { name: 'Weapons', stat: 'damage', step: 0.20, cost: 0.18 },
  engine:  { name: 'Engines', stat: 'speed',  step: 0.12, cost: 0.12 },
  cargo:   { name: 'Cargo bay', stat: 'cargo', step: 0.20, cost: 0.14 },
};
export const MAX_UPGRADE = 3;

// mod: price multiplier per commodity (below 1 = produced here, above 1 = wanted here).
// pos: [x, y, z] in the system. ships: what this shipyard sells.
export const SYSTEMS = {
  solace: {
    name: 'Solace', danger: 1, star: 0xffd27a, map: [20, 55], links: ['vanta', 'cinder'],
    planets: [
      { name: 'Verdis', color: 0x3f8f5a, radius: 260, pos: [1800, 0, -900],
        station: { name: 'Greenport', mod: { food: 0.6, water: 0.7, tech: 1.3, parts: 1.2 }, ships: ['sparrow', 'mule'] } },
      { name: 'Ambra', color: 0xc9954f, radius: 190, pos: [-1500, 100, -2200],
        station: { name: 'Dustwell Depot', mod: { ore: 0.65, water: 1.6, food: 1.35 }, ships: ['sparrow', 'mule', 'kestrel'] } },
      { name: 'Pale', color: 0xbcd4e6, radius: 120, pos: [-2400, -150, 1600],
        station: { name: 'Frostline', mod: { water: 0.5, meds: 1.35, food: 1.4 }, ships: [] } },
    ],
  },
  vanta: {
    name: 'Vanta', danger: 2, star: 0x9ec5ff, map: [45, 20], links: ['solace', 'orison'],
    planets: [
      { name: 'Korr', color: 0x6b6f7a, radius: 230, pos: [2000, -100, 800],
        station: { name: 'Anvil Yards', mod: { parts: 0.65, ore: 1.5, food: 1.3 }, ships: ['mule', 'pathfinder', 'atlas'] } },
      { name: 'Nyx', color: 0x513a78, radius: 300, pos: [-2200, 0, -1200],
        station: { name: 'Nyx Relay', mod: { tech: 0.7, meds: 1.2, crystal: 1.25 }, ships: ['sparrow', 'pathfinder'] } },
    ],
  },
  cinder: {
    name: 'Cinder', danger: 3, star: 0xff7a4a, map: [50, 80], links: ['solace', 'orison'],
    planets: [
      { name: 'Scoria', color: 0xa8432f, radius: 210, pos: [1400, 0, 1900],
        station: { name: 'Slagworks', mod: { ore: 0.5, crystal: 0.8, water: 1.8, meds: 1.45 }, ships: ['kestrel', 'warden'] } },
      { name: 'Umbra', color: 0x2e3a4f, radius: 160, pos: [-1900, 200, 400],
        station: { name: 'The Hollow', mod: { meds: 1.6, tech: 1.4, food: 1.5 }, ships: ['kestrel'] } },
    ],
  },
  orison: {
    name: 'Orison', danger: 4, star: 0xfff4e0, map: [80, 50], links: ['vanta', 'cinder'],
    planets: [
      { name: 'Halcyon', color: 0x3a7fc4, radius: 320, pos: [-1700, 0, -1900],
        station: { name: 'Halcyon Crown', mod: { crystal: 1.6, ore: 1.3, tech: 1.15, meds: 0.7 }, ships: ['pathfinder', 'warden', 'atlas'] } },
      { name: 'Shard', color: 0x8fe3df, radius: 140, pos: [2300, -200, -300],
        station: { name: 'Prism Outpost', mod: { crystal: 0.55, water: 1.5, parts: 1.45 }, ships: [] } },
      { name: 'Tern', color: 0xb9a27c, radius: 180, pos: [300, 100, 2500],
        station: { name: 'Tern Exchange', mod: { food: 0.75, tech: 1.35, parts: 1.3 }, ships: ['mule'] } },
    ],
  },
};

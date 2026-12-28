// Game rules with no rendering, so they can be tested in Node.
import { COMMODITIES, SHIPS, UPGRADES, MAX_UPGRADE, SYSTEMS } from './data.js';
import { cleanBase } from './base.js';

export const RESALE = 0.65;

export function newShip(type) {
  return { type, up: { shield: 0, weapons: 0, engine: 0, cargo: 0 } };
}

export function newGame() {
  return {
    credits: 3000, system: 'solace', station: 0, fleet: [newShip('sparrow')], active: 0,
    cargo: {}, paid: {}, kills: 0, day: 0, base: [],
  };
}

export function stats(ship) {
  const s = { ...SHIPS[ship.type] };
  for (const [key, u] of Object.entries(UPGRADES)) {
    s[u.stat] = Math.round(s[u.stat] * (1 + u.step * ship.up[key]));
  }
  return s;
}

export const activeShip = (g) => g.fleet[g.active];
export const cargoUsed = (g) => Object.values(g.cargo).reduce((a, b) => a + b, 0);
export const cargoFree = (g) => stats(activeShip(g)).cargo - cargoUsed(g);
export const stationAt = (systemId, index) => SYSTEMS[systemId].planets[index].station;

// Prices drift a little each time you dock, the same way for the same day.
export function price(g, systemId, index, id) {
  const c = COMMODITIES.find((x) => x.id === id);
  const mod = stationAt(systemId, index).mod[id] ?? 1;
  const seed = [...(systemId + index + id)].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const drift = 1 + 0.06 * Math.sin(seed + g.day * 0.9);
  const mid = c.base * mod * drift;
  return { buy: Math.ceil(mid * 1.04), sell: Math.floor(mid * 0.96) };
}

export function buyCargo(g, id, qty) {
  const p = price(g, g.system, g.station, id).buy;
  const n = Math.max(0, Math.min(qty, cargoFree(g), Math.floor(g.credits / p)));
  if (!n) return 0;
  g.credits -= n * p;
  g.cargo[id] = (g.cargo[id] || 0) + n;
  g.paid[id] = (g.paid[id] || 0) + n * p;
  return n;
}

export function sellCargo(g, id, qty) {
  const have = g.cargo[id] || 0;
  const n = Math.max(0, Math.min(qty, have));
  if (!n) return 0;
  g.credits += n * price(g, g.system, g.station, id).sell;
  g.paid[id] -= (g.paid[id] / have) * n;
  g.cargo[id] = have - n;
  if (!g.cargo[id]) { delete g.cargo[id]; delete g.paid[id]; }
  return n;
}

export function upgradeCost(ship, key) {
  return Math.round(SHIPS[ship.type].price * UPGRADES[key].cost * (ship.up[key] + 1));
}

export function buyUpgrade(g, key) {
  const ship = activeShip(g);
  if (ship.up[key] >= MAX_UPGRADE) return false;
  const cost = upgradeCost(ship, key);
  if (g.credits < cost) return false;
  g.credits -= cost;
  ship.up[key] += 1;
  return true;
}

export function shipValue(ship) {
  let total = SHIPS[ship.type].price;
  for (const key of Object.keys(UPGRADES)) {
    for (let lvl = 0; lvl < ship.up[key]; lvl++) {
      total += upgradeCost({ type: ship.type, up: { ...ship.up, [key]: lvl } }, key);
    }
  }
  return Math.round(total * RESALE);
}

export function buyShip(g, type) {
  if (!stationAt(g.system, g.station).ships.includes(type)) return false;
  if (g.credits < SHIPS[type].price) return false;
  g.credits -= SHIPS[type].price;
  g.fleet.push(newShip(type));
  return true;
}

export function switchShip(g, i) {
  if (!g.fleet[i] || i === g.active) return false;
  if (cargoUsed(g) > stats(g.fleet[i]).cargo) return false;
  g.active = i;
  return true;
}

// The ship you are flying cannot be sold, so you always keep one.
export function sellShip(g, i) {
  if (!g.fleet[i] || i === g.active) return false;
  g.credits += shipValue(g.fleet[i]);
  g.fleet.splice(i, 1);
  if (g.active > i) g.active -= 1;
  return true;
}

export function destroyed(g, home) {
  const fee = Math.min(g.credits, Math.round(SHIPS[activeShip(g).type].price * 0.05));
  g.credits -= fee;
  g.cargo = {};
  g.paid = {};
  g.system = home.system;
  g.station = home.station;
  return fee;
}

export function loadGame(raw) {
  try {
    const g = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (g && SYSTEMS[g.system]?.planets[g.station] && g.fleet?.[g.active] && g.fleet.every((s) => SHIPS[s.type])) {
      g.base = cleanBase(g.base);
      return g;
    }
  } catch { /* corrupt save: start over */ }
  return null;
}

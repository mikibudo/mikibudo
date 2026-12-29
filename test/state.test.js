import test from 'node:test';
import assert from 'node:assert/strict';
import { SYSTEMS, SHIPS } from '../js/data.js';
import * as S from '../js/state.js';
import { PIECES, pieceBoxes, sameSpot, cleanBase, LEVEL, PLOT, MAX_PIECES, encodeBase, decodeBase } from '../js/base.js';
import { readPilot, cleanName } from '../js/net.js';

test('every link goes both ways and every ship is sold somewhere', () => {
  for (const [id, sys] of Object.entries(SYSTEMS)) {
    for (const to of sys.links) assert.ok(SYSTEMS[to].links.includes(id), `${id}->${to}`);
  }
  const sold = new Set(Object.values(SYSTEMS).flatMap((s) => s.planets.flatMap((p) => p.station.ships)));
  assert.deepEqual([...sold].sort(), Object.keys(SHIPS).sort());
});

test('trading respects money and cargo space, and a route makes profit', () => {
  const g = S.newGame();
  assert.equal(S.buyCargo(g, 'food', 999), 12);
  assert.equal(S.cargoFree(g), 0);
  g.station = 2; // Frostline wants food
  assert.equal(S.sellCargo(g, 'food', 999), 12);
  assert.ok(g.credits > 3000);
  assert.deepEqual(g.cargo, {});
});

test('same-station buy then sell never makes money', () => {
  const g = S.newGame();
  S.buyCargo(g, 'water', 12);
  S.sellCargo(g, 'water', 12);
  assert.ok(g.credits < 3000);
});

test('buy, switch, upgrade and sell ships', () => {
  const g = S.newGame();
  assert.equal(S.buyShip(g, 'mule'), false);
  g.credits = 100000;
  assert.equal(S.buyShip(g, 'atlas'), false, 'not sold here');
  assert.equal(S.buyShip(g, 'mule'), true);
  assert.equal(S.sellShip(g, 0), false, 'cannot sell the ship you fly');
  assert.equal(S.switchShip(g, 1), true);
  S.buyCargo(g, 'water', 30);
  assert.equal(S.switchShip(g, 0), false, 'cargo does not fit');
  const before = S.shipValue(g.fleet[1]);
  assert.equal(S.buyUpgrade(g, 'cargo'), true);
  assert.ok(S.shipValue(g.fleet[1]) > before);
  const money = g.credits;
  assert.equal(S.sellShip(g, 0), true);
  assert.equal(g.active, 0);
  assert.equal(g.credits, money + Math.round(SHIPS.sparrow.price * S.RESALE));
});

test('destruction loses cargo but never leaves negative money', () => {
  const g = S.newGame();
  g.credits = 10;
  g.cargo = { ore: 2 };
  assert.equal(S.destroyed(g, { system: 'solace', station: 0 }), 10);
  assert.equal(g.credits, 0);
  assert.deepEqual(g.cargo, {});
});

test('bad saves are rejected', () => {
  assert.equal(S.loadGame('nope'), null);
  assert.equal(S.loadGame({ system: 'x' }), null);
  assert.ok(S.loadGame(JSON.stringify(S.newGame())));
});

test('data from other players is checked', () => {
  const ok = { t: 'kestrel', s: 'arena', p: [1, 2, 3], q: [0, 0, 0, 1], m: 1, n: '<b>Bo</b>', v: 1e9 };
  const p = readPilot({ peer: 'x', presence: ok });
  assert.equal(p.name, 'bBob');
  assert.equal(p.speed, 500);
  assert.equal(readPilot({ peer: 'x', presence: {} }), null);
  assert.equal(readPilot({ peer: 'x', presence: { ...ok, t: 'constructor' } }), null);
  assert.deepEqual(readPilot({ peer: 'x', presence: { ...ok, p: [NaN, 'a', 3] } }).pos, [0, 0, 3]);
  assert.equal(cleanName('   '), 'Pilot');
});

test('base pieces: turning, overlaps and saves', () => {
  const [w] = pieceBoxes(['wall', 2, 1, 0, 1]);
  assert.deepEqual([w[0], w[3], w[2], w[5]], [1.9, 2.1, -2, 2]);
  assert.equal(w[1], LEVEL);
  assert.ok(sameSpot(['wall', 2, 0, 0, 1], ['door', 2, 0, 0, 1]));
  assert.ok(!sameSpot(['wall', 2, 0, 0, 1], ['wall', 2, 1, 0, 1]));
  const good = ['floor', 4, 0, 8, 0];
  assert.deepEqual(cleanBase([good, ['toString', 0, 0, 0, 0], ['wall', 999, 0, 0, 0], ['wall', 0, 0, 0, 9], null]), [good]);
  assert.deepEqual(cleanBase('x'), []);
  for (const id of Object.keys(PIECES)) assert.ok(pieceBoxes([id, 0, 0, 0, 3]).length);
  const old = S.newGame(); delete old.base;
  assert.deepEqual(S.loadGame(old).base, []);
});

test('a full base survives sharing and fits in one 4 KiB message', () => {
  const types = Object.keys(PIECES);
  const list = Array.from({ length: MAX_PIECES }, (_, i) => [types[i % types.length], (i % 99) / 2 - 25, i % 5, 25 - (i % 101) / 2, i % 4]);
  assert.deepEqual(decodeBase(encodeBase(list)), list);
  assert.ok(JSON.stringify({ b: encodeBase(list) }).length < 4096);
  assert.deepEqual(decodeBase('!!!!!<b>x'), []);
  assert.deepEqual(decodeBase(42), []);
  assert.ok(decodeBase('_'.repeat(5000)).every((p) => Math.hypot(p[1], p[3]) < PLOT));
});

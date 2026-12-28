// Live multiplayer. Each player shares one small object; nothing here is stored.
// Everything received comes from other people's pages, so it is checked before use.
//
// Damage works without a server: a shooter publishes the running total of damage dealt
// to each pilot, and each pilot applies the increase to their own ship.
import { SHIPS, SYSTEMS } from './data.js';

const num = (v, lo, hi, or = 0) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
export const cleanName = (v) => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16) : '') || 'Pilot';

export function readPilot(peer) {
  const d = peer.presence || {};
  if (!Object.hasOwn(SHIPS, d.t) || !Object.hasOwn(SYSTEMS, d.s) || !Array.isArray(d.p) || !Array.isArray(d.q)) return null;
  const q = [0, 1, 2, 3].map((i) => num(d.q[i], -1, 1));
  const len = Math.hypot(...q);
  if (len < 0.1) return null;
  return {
    id: peer.peer, name: cleanName(d.n), type: d.t, system: d.s, flying: d.m === 1,
    pos: [0, 1, 2].map((i) => num(d.p[i], -20000, 20000)), quat: q.map((v) => v / len),
    speed: num(d.v, 0, 500), hull: num(d.hp, 0, 100), shield: num(d.sh, 0, 100),
    shots: num(d.f, 0, 1e9), hits: d.h && typeof d.h === 'object' ? d.h : {},
    deaths: num(d.d?.n, 0, 1e6), killer: typeof d.d?.by === 'string' ? d.d.by : null,
    kills: num(d.k, 0, 1e6),
  };
}

export function createNet({ onChange, onDamage, onShots, onKill, onLeft }) {
  let room = null;
  let status = 'connecting';
  let me = null;
  const pilots = new Map();
  const seen = new Map(); // peer id -> { hits, shots, deaths } already handled
  const dealt = {};
  const own = { n: 'Pilot', f: 0, h: dealt, d: { n: 0, by: null }, k: 0 };

  function receive(change) {
    for (const p of change.peers) if (p.sameTab) me = p.peer;
    for (const p of change.left) {
      pilots.delete(p.peer); seen.delete(p.peer); delete dealt[p.peer];
      onLeft(p.peer);
    }
    for (const p of [...change.joined, ...change.updated]) {
      if (p.sameTab || p.kind !== 'viewer') continue;
      const pilot = readPilot(p);
      if (!pilot) continue;
      pilot.at = performance.now();
      pilots.set(p.peer, pilot);
      const hits = num(me && Object.hasOwn(pilot.hits, me) ? pilot.hits[me] : 0, 0, 1e9);
      const old = seen.get(p.peer);
      seen.set(p.peer, { hits, shots: pilot.shots, deaths: pilot.deaths });
      if (!old) continue; // first sight: take totals as they are
      if (hits > old.hits) onDamage(pilot, Math.min(300, hits - old.hits));
      if (pilot.shots > old.shots) onShots(pilot, Math.min(2, pilot.shots - old.shots));
      if (pilot.deaths > old.deaths && pilot.killer) {
        const mine = pilot.killer === me;
        if (mine) own.k += 1;
        onKill(pilot, mine ? 'You' : pilots.get(pilot.killer)?.name || 'Another pilot', mine);
      }
    }
    onChange();
  }

  (async () => {
    try { room = window.claude?.use ? await window.claude.use('room') : null; } catch { room = null; }
    if (!room) { status = 'offline'; onChange(); return; }
    const lost = () => { status = 'offline'; for (const id of pilots.keys()) onLeft(id); pilots.clear(); onChange(); };
    room.onPeers(receive, lost);
    room.onConnection((on) => { status = on ? 'online' : 'connecting'; onChange(); }, lost);
  })();

  return {
    own, pilots,
    get status() { return status; },
    get me() { return me; },
    send(state) {
      if (!room || status === 'offline') return;
      room.presence({ ...own, h: { ...dealt }, ...state }).catch(() => {});
    },
    shot() { own.f += 1; },
    hit(id, damage) { dealt[id] = Math.round((dealt[id] || 0) + damage); },
    died(by) { own.d = { n: own.d.n + 1, by }; },
    resetScore() { own.k = 0; own.d = { n: 0, by: null }; },
  };
}

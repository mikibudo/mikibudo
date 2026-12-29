// Station menus, star map and messages.
import { SYSTEMS, SHIPS, COMMODITIES, UPGRADES, MAX_UPGRADE } from './data.js';
import * as S from './state.js';

const $ = (id) => document.getElementById(id);
const cr = (n) => `${Math.round(n).toLocaleString('en-US')} cr`;

export function createUI(app) {
  const panel = $('panel');
  let tab = 'market';
  let actions = {};
  let timer;

  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b || b.disabled) return;
    actions[b.dataset.act]?.(b.dataset.arg);
  });

  const button = (act, arg, label, disabled = false, cls = '') =>
    `<button class="${cls}" data-act="${act}" data-arg="${arg}" ${disabled ? 'disabled' : ''}>${label}</button>`;

  function close() {
    panel.hidden = true;
  }

  function message(text) {
    $('msg').textContent = text;
    clearTimeout(timer);
    timer = setTimeout(() => { $('msg').textContent = ''; }, 5000);
  }

  function statLine(s) {
    return `Hull ${s.hull} · Shield ${s.shield} · Cargo ${s.cargo} · Speed ${s.speed} · Guns ${s.guns} × ${s.damage}`;
  }

  function market(g) {
    const rows = COMMODITIES.map((c) => {
      const p = S.price(g, g.system, g.station, c.id);
      const have = g.cargo[c.id] || 0;
      const avg = have ? Math.round(g.paid[c.id] / have) : null;
      const gain = avg === null ? '' : `<small class="${p.sell >= avg ? 'up' : 'down'}">paid ${avg}</small>`;
      const noBuy = g.credits < p.buy || S.cargoFree(g) < 1;
      return `<tr><td>${c.name}</td><td data-l="Buy">${p.buy}</td><td data-l="Sell">${p.sell}</td><td data-l="Have">${have} ${gain}</td>
        <td>${button('buy', `${c.id}:1`, 'Buy 1', noBuy)}${button('buy', `${c.id}:9999`, 'Max', noBuy)}</td>
        <td>${button('sell', `${c.id}:1`, 'Sell 1', !have)}${button('sell', `${c.id}:9999`, 'All', !have)}</td></tr>`;
    }).join('');
    return `<table class="market"><tr><th>Goods</th><th>Buy</th><th>Sell</th><th>You have</th><th></th><th></th></tr>${rows}</table>`;
  }

  function shipyard(g) {
    const forSale = S.stationAt(g.system, g.station).ships;
    if (!forSale.length) return '<p>This outpost has no shipyard. You can still switch or sell ships under My ships.</p>';
    return forSale.map((type) => {
      const s = SHIPS[type];
      return `<div class="card"><img src="${app.shipImage(type)}" alt=""><div><b>${s.name}</b> <em>${s.role}</em><br><small>${statLine(s)}</small></div>
        <div>${button('buyShip', type, `Buy ${cr(s.price)}`, g.credits < s.price)}</div></div>`;
    }).join('');
  }

  function fleet(g) {
    return g.fleet.map((ship, i) => {
      const s = S.stats(ship);
      const flying = i === g.active;
      const tooSmall = S.cargoUsed(g) > s.cargo;
      return `<div class="card"><img src="${app.shipImage(ship.type)}" alt=""><div><b>${s.name}</b> <em>${flying ? 'You are flying this ship' : s.role}</em><br><small>${statLine(s)}</small>
        ${!flying && tooSmall ? '<br><small class="down">Sell some cargo before switching to this ship.</small>' : ''}</div>
        <div>${flying ? '' : button('switch', i, 'Fly this', tooSmall) + button('sellShip', i, `Sell ${cr(S.shipValue(ship))}`)}</div></div>`;
    }).join('');
  }

  function upgrades(g) {
    const ship = S.activeShip(g);
    return `<p>Upgrades for your ${SHIPS[ship.type].name}.</p>` + Object.entries(UPGRADES).map(([key, u]) => {
      const lvl = ship.up[key];
      const maxed = lvl >= MAX_UPGRADE;
      const cost = S.upgradeCost(ship, key);
      return `<div class="card"><div><b>${u.name}</b> <em>level ${lvl}/${MAX_UPGRADE}</em><br><small>+${Math.round(u.step * 100)}% per level</small></div>
        <div>${button('upgrade', key, maxed ? 'Maxed' : `Upgrade ${cr(cost)}`, maxed || g.credits < cost)}</div></div>`;
    }).join('');
  }

  const help = () => `<ul class="help">
    ${app.touch() ? `<li><b>Left thumb</b>: put it anywhere on the left side and drag to steer.</li>
    <li><b>Right thumb</b>: hold <b>Fire</b> to shoot or <b>Boost</b> to go faster. Slide the bar on the right edge to set your speed.</li>
    <li><b>Next</b>: choose a station. <b>Travel</b>: quantum travel to it. <b>Dock</b> appears when you are close.</li>
    <li><b>Map</b>: travel, find pilots, or jump to another system.</li>
    <li>Turn your phone sideways for the best view.</li>` : `<li><b>Mouse</b> or <b>arrow keys</b>: steer. Keep the pointer near the centre to fly straight.</li>
    <li><b>W / S</b>: faster / slower. <b>A / D</b>: roll. <b>Shift</b>: boost.</li>
    <li><b>Space</b> or <b>left click</b>: fire.</li>
    <li><b>T</b>: choose a station. <b>J</b>: quantum travel to it. <b>F</b>: dock when close.</li>
    <li><b>N</b>: star map, to travel or jump to another system.</li>`}
    <li><b>On foot:</b> choose <b>Walk around the station</b> to visit the shops, the lounge and your ship in the hangar.</li>
    <li><b>Your base:</b> choose <b>Go to my base</b>, then <b>Build</b>. Every piece is free. Walls snap to the edges of floor squares, and you can build up to 5 floors high.</li>
    <li><b>Making money:</b> buy goods where they are cheap and sell them in another place. Pirates pay a bounty.</li>
    <li><b>Other players:</b> open Multiplayer to fight in the Arena, or open the map in flight to find pilots in your system. Choose <b>Visit base</b> next to a name to walk around their base. Players in the same station or base can see each other.</li></ul>
    ${button('reset', 'ask', 'Start a new game', false, 'quiet')}`;

  const TABS = { market: ['Market', market], multiplayer: ['Multiplayer', () => multiplayer()], shipyard: ['Shipyard', shipyard], fleet: ['My ships', fleet], upgrades: ['Upgrades', upgrades], help: ['How to play', help] };

  const status = () => ({ online: 'Online', connecting: 'Connecting…', offline: 'Offline. Multiplayer works when you open the shared game while signed in to Claude.' })[app.net().status];

  // Names come from other players, so they are only ever set as text.
  function fillPilots() {
    const list = $('pilots');
    if (!list) return;
    $('netstatus').textContent = status();
    const rows = [...app.net().pilots.values()].sort((a, b) => b.kills - a.kills).map((p) => {
      const where = p.flying ? SYSTEMS[p.system].name : p.walk?.key.startsWith('b:') ? 'at a base' : p.walk ? 'walking in a station' : 'docked';
      const act = list.dataset.offer === 'intercept' && p.flying && p.system === app.game().system ? 'intercept'
        : list.dataset.offer === 'visit' && p.open ? 'visit' : '';
      return { id: p.id, act, text: `${p.name} · ${SHIPS[p.type].name} · ${where} · destroyed ${p.kills}` };
    });
    // Redraw only when something changed, so a button never vanishes under a finger.
    const key = JSON.stringify(rows);
    if (list.dataset.key === key) return;
    list.dataset.key = key;
    list.replaceChildren(...(rows.length ? rows : [{ text: 'No other pilots are online right now.' }]).map((row) => {
      const div = document.createElement('div');
      div.className = 'card';
      const text = document.createElement('div');
      text.textContent = row.text;
      div.append(text);
      if (row.act) {
        const b = document.createElement('button');
        b.dataset.act = row.act; b.dataset.arg = row.id; b.textContent = row.act === 'visit' ? 'Visit base' : 'Fly to';
        div.append(b);
      }
      return div;
    }));
  }

  const arenaShips = () => Object.entries(SHIPS).map(([type, s]) =>
    `<div class="card"><img src="${app.shipImage(type)}" alt=""><div><b>${s.name}</b> <em>${s.role}</em><br><small>${statLine(s)}</small></div>
     <div>${button('arena', type, 'Fight', false, 'go')}</div></div>`).join('');

  const pilotBox = (act) => `<h2>Pilots online</h2><small id="netstatus"></small><div id="pilots" data-offer="${act}"></div>`;

  const multiplayer = () => `<label class="name">Your name <input id="callsign" maxlength="16" autocomplete="off"></label>
    ${pilotBox('visit')}
    <p><small>${app.visits() ? 'Other pilots can visit your base. They can look around but not change anything.' : 'Your base is closed to visitors.'}</small> ${button('visits', '', app.visits() ? 'Close my base' : 'Open my base')}</p>
    <h2>Arena: pick any ship for free</h2>
    <p><small>Everyone starts equal and loses nothing. You can also meet other pilots in the normal systems: there, being destroyed costs you your cargo, and stations are safe zones.</small></p>
    ${arenaShips()}`;

  function openArena() {
    panel.hidden = false;
    panel.className = '';
    panel.innerHTML = `<header><h1>Arena</h1><div>${button('close', '', app.touch() ? 'Back to fight' : 'Back to fight (N)', false, 'go')}${button('leave', '', 'Leave arena', false, 'quiet')}</div></header>
      <p>You destroyed <b>${app.net().own.k}</b> and lost <b>${app.net().own.d.n}</b>.</p>${pilotBox('')}<h2>Change ship</h2>${arenaShips()}`;
    actions = { close: () => { close(); app.closeMap(); }, leave: () => { close(); app.leaveArena(); }, arena: (t) => { close(); app.enterArena(t); } };
    fillPilots();
  }

  function arenaDeath(by, again) {
    panel.hidden = false;
    panel.className = '';
    panel.innerHTML = `<header><h1>Ship destroyed</h1></header><p id="deadby"></p>${button('again', '', 'Fight again', false, 'go')}${button('leave', '', 'Leave arena', false, 'quiet')}`;
    $('deadby').textContent = by ? `${by} destroyed you.` : 'Your ship was lost.';
    actions = { again: () => { close(); again(); }, leave: () => { close(); app.leaveArena(); } };
  }

  function openStation(show) {
    if (typeof show === 'string') tab = show;
    const walking = app.walking();
    const g = app.game();
    const st = S.stationAt(g.system, g.station);
    const planet = SYSTEMS[g.system].planets[g.station].name;
    panel.hidden = false;
    panel.className = 'side';
    const scroll = panel.scrollTop;
    panel.innerHTML = `<header><div><h1>${st.name}</h1><small>${planet} · ${SYSTEMS[g.system].name} system</small></div>
      <div class="wallet"><b>${cr(g.credits)}</b><small>Cargo ${S.cargoUsed(g)}/${S.stats(S.activeShip(g)).cargo} · ${g.kills} pirates destroyed</small></div></header>
      <nav>${Object.entries(TABS).map(([k, [label]]) => button('tab', k, label, false, k === tab ? 'on' : '')).join('')}
      ${walking ? button('back', '', 'Back to walking', false, 'go') : button('launch', '', 'Launch ▶', false, 'go')}</nav>
      ${walking ? '' : `<div class="visit">${button('walk', '', '🚶 Walk around the station')}${button('base', '', '🏠 Go to my base')}</div>`}
      <section>${TABS[tab][1](g)}</section>`;
    panel.scrollTop = scroll;
    fillPilots();
    const input = $('callsign');
    if (input) { input.value = app.name(); input.addEventListener('change', () => { app.setName(input.value); input.value = app.name(); }); }
    const done = (ok) => { if (ok) app.changed(); openStation(); };
    const trade = (fn) => (arg) => { const [id, n] = arg.split(':'); done(fn(app.game(), id, Number(n))); };
    actions = {
      tab: (k) => { tab = k; openStation(); },
      arena: (t) => { close(); app.enterArena(t); },
      launch: () => { close(); app.launch(); },
      back: close,
      walk: () => app.walkStation(),
      base: () => app.walkBase(),
      visit: (id) => app.visit(id),
      visits: () => { app.toggleVisits(); openStation(); },
      buy: trade(S.buyCargo),
      sell: trade(S.sellCargo),
      buyShip: (t) => { const ok = S.buyShip(app.game(), t); if (ok) { tab = 'fleet'; message(`${SHIPS[t].name} bought. Choose "Fly this" to use it.`); } done(ok); },
      switch: (i) => done(S.switchShip(app.game(), Number(i))),
      sellShip: (i) => done(S.sellShip(app.game(), Number(i))),
      upgrade: (k) => done(S.buyUpgrade(app.game(), k)),
      reset: (step) => {
        const btn = panel.querySelector('[data-act="reset"]');
        if (step === 'ask') { btn.dataset.arg = 'yes'; btn.textContent = 'Click again to erase your save'; return; }
        tab = 'market';
        app.reset();
      },
    };
  }

  function openMap(local) {
    const g = app.game();
    const here = SYSTEMS[g.system];
    const lines = [];
    for (const [id, s] of Object.entries(SYSTEMS)) {
      for (const to of s.links) {
        if (id < to) lines.push(`<line x1="${s.map[0]}" y1="${s.map[1]}" x2="${SYSTEMS[to].map[0]}" y2="${SYSTEMS[to].map[1]}"/>`);
      }
    }
    const dots = Object.entries(SYSTEMS).filter(([, s]) => !s.arena).map(([id, s]) =>
      `<circle cx="${s.map[0]}" cy="${s.map[1]}" r="${id === g.system ? 4.5 : 3}" fill="#${s.star.toString(16).padStart(6, '0')}"/>
       <text x="${s.map[0]}" y="${s.map[1] + 10}">${s.name}${id === g.system ? ' (here)' : ''}</text>`).join('');
    panel.hidden = false;
    panel.className = '';
    panel.innerHTML = `<header><h1>Star map</h1>${button('close', '', app.touch() ? 'Close' : 'Close (N)', false, 'quiet')}</header>
      <svg viewBox="0 0 100 100">${lines.join('')}${dots}</svg>
      <h2>Jump to another system</h2>
      ${here.links.map((id) => button('jump', id, `${SYSTEMS[id].name} · danger ${'★'.repeat(SYSTEMS[id].danger)}`)).join('')}
      <h2>Quantum travel in ${here.name}</h2>
      ${local.map((s, i) => button('travel', i, `${s.name} (${s.planet}) · ${s.dist} m`)).join('')}
      ${pilotBox('intercept')}`;
    fillPilots();
    actions = {
      close: () => { close(); app.closeMap(); },
      jump: (id) => { close(); app.jump(id); },
      intercept: (id) => { close(); app.intercept(id); },
      travel: (i) => { close(); app.travel(Number(i)); },
    };
  }

  function dead(fee, station, by, onContinue) {
    panel.hidden = false;
    panel.className = '';
    panel.innerHTML = `<header><h1>Ship destroyed</h1></header>
      <p>Your escape pod reached ${station}. Insurance cost ${cr(fee)} and your cargo is lost. You keep your ships.</p>
      <p id="deadby"></p>${button('continue', '', 'Continue', false, 'go')}`;
    if (by) $('deadby').textContent = `${by} destroyed you.`;
    actions = { continue: onContinue };
  }

  return { pilotsChanged: fillPilots, openArena, arenaDeath, openStation, openMap, dead, message, close };
}

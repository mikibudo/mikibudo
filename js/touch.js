// Thumb controls for phones and tablets: steer on the left, shoot on the right.
const RADIUS = 56;
const TURN = 0.55; // share of the ship's full turning speed at the joystick's edge

// Follow one finger on an element, whatever the other fingers do.
export function hold(el, { down, move, up }) {
  let id = null;
  const end = (e) => { if (e.pointerId === id) { id = null; el.classList.remove('held'); up?.(); } };
  el.addEventListener('pointerdown', (e) => {
    if (id !== null) return;
    e.preventDefault();
    id = e.pointerId;
    try { el.setPointerCapture(id); } catch { /* finger already lifted */ }
    el.classList.add('held');
    down?.(e);
  });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) move?.(e); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, end);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

// A joystick that appears wherever the thumb lands. Returns a function that lets go of it.
export function makeStick(zone, moved) {
  const stick = zone.querySelector('.stick'), knob = zone.querySelector('.knob');
  let ox = 0, oy = 0;
  const rest = () => { stick.style.left = stick.style.top = ''; knob.style.transform = ''; moved(0, 0); };
  const drag = (e) => {
    let x = (e.clientX - ox) / RADIUS, y = (e.clientY - oy) / RADIUS;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    knob.style.transform = `translate(${x * RADIUS}px, ${y * RADIUS}px)`;
    moved(x, y);
  };
  hold(zone, {
    down(e) {
      const box = zone.getBoundingClientRect();
      ox = e.clientX; oy = e.clientY;
      stick.style.left = `${ox - box.left}px`;
      stick.style.top = `${oy - box.top}px`;
      drag(e);
    },
    move: drag,
    up: rest,
  });
  return rest;
}

export function createTouch({ steer, fire, boost, throttle, action }) {
  const $ = (id) => document.getElementById(id);
  let on = matchMedia('(hover: none) and (pointer: coarse)').matches;
  const apply = () => document.body.classList.toggle('touch', on);
  apply();
  // Laptops with touch screens switch to whatever is being used.
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !on) { on = true; apply(); } }, true);
  addEventListener('keydown', () => { if (on && !matchMedia('(hover: none)').matches) { on = false; apply(); } });

  const rest = makeStick($('stickzone'), (x, y) => {
    // Gentle near the centre for aiming, faster towards the edge.
    const k = TURN * Math.hypot(x, y) ** 0.6;
    steer(x * k, y * k);
  });
  hold($('fire'), { down: () => fire(true), up: () => fire(false) });
  hold($('boost'), { down: () => boost(true), up: () => boost(false) });
  const slide = (e) => {
    const box = $('slider').getBoundingClientRect();
    throttle(Math.min(1, Math.max(0, (box.bottom - 14 - e.clientY) / (box.height - 28))));
  };
  hold($('slider'), { down: slide, move: slide });
  $('touch').addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b) action(b.dataset.do); });

  return {
    get on() { return on; },
    update({ flying, power, dock, arena }) {
      const show = on && flying;
      if ($('touch').hidden === show) { $('touch').hidden = !show; if (!show) rest(); }
      if (!show) return;
      $('level').style.height = `${power * 100}%`;
      $('dockbtn').hidden = !dock;
      $('nextbtn').hidden = $('gobtn').hidden = arena;
    },
  };
}

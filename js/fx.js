// Explosions, shield flashes, star glow and speed streaks.
import * as THREE from 'three';

function radial(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [t, v] of stops) g.addColorStop(t, v);
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const soft = radial([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.55)'], [0.6, 'rgba(255,255,255,.12)'], [1, 'rgba(255,255,255,0)']]);

export function sprite(color, power, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: new THREE.Color(color).multiplyScalar(power), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size);
  return s;
}

export function makeFx(scene) {
  let live = [];
  const add = (obj, life, tick) => { scene.add(obj); live.push({ obj, life, age: 0, tick }); };

  function spark(pos, size, color = 0xffb060) {
    const s = sprite(color, 3, size);
    s.position.copy(pos);
    add(s, 0.25, (k) => { s.scale.setScalar(size * (1 + k)); s.material.opacity = 1 - k; });
  }

  function explode(pos, size) {
    const flash = sprite(0xfff0d0, 6, size * 5);
    flash.position.copy(pos);
    add(flash, 0.35, (k) => { flash.material.opacity = (1 - k) ** 2; });
    for (let i = 0; i < 26; i++) {
      const s = sprite([0xffd08a, 0xff8a34, 0xff4a14][i % 3], 1.5, size);
      const dir = new THREE.Vector3().randomDirection().multiplyScalar(size * (0.3 + Math.random() * 1.5));
      const big = size * (0.5 + Math.random() * 0.9);
      add(s, 0.7 + Math.random() * 0.9, (k) => {
        s.position.copy(pos).addScaledVector(dir, 1 - (1 - k) ** 3);
        s.scale.setScalar(big * (0.5 + k * 1.3));
        s.material.opacity = (1 - k) ** 1.5 * 0.75;
      });
    }
    const n = 90, dirs = [], arr = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) dirs.push(new THREE.Vector3().randomDirection().multiplyScalar(size * (2 + Math.random() * 6)));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    lines.frustumCulled = false;
    lines.position.copy(pos);
    add(lines, 1.3, (k) => {
      const far = 1 - (1 - k) ** 2, near = Math.max(0, far - 0.07);
      dirs.forEach((d, i) => arr.set([d.x * near, d.y * near, d.z * near, d.x * far, d.y * far, d.z * far], i * 6));
      geo.attributes.position.needsUpdate = true;
      lines.material.opacity = 1 - k;
    });
  }

  function remove(f) {
    scene.remove(f.obj);
    f.obj.material.dispose();
    if (!f.obj.isSprite) f.obj.geometry.dispose();
  }

  // Dust that streaks past to show speed.
  const N = 420, R = 260;
  const home = Array.from({ length: N }, () => new THREE.Vector3(Math.random(), Math.random(), Math.random()).multiplyScalar(R * 2));
  const dust = new Float32Array(N * 6);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
  const streaks = new THREE.LineSegments(dustGeo, new THREE.LineBasicMaterial({ color: 0x9fc4ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  streaks.frustumCulled = false;
  scene.add(streaks);
  const wrap = (v) => ((v % (R * 2)) + R * 2) % (R * 2) - R;

  return {
    spark, explode,
    update(dt) {
      live = live.filter((f) => {
        f.age += dt;
        if (f.age >= f.life) { remove(f); return false; }
        f.tick(f.age / f.life);
        return true;
      });
    },
    clear() { live.forEach(remove); live = []; },
    dust(center, velocity, fast) {
      const tail = velocity.clone().multiplyScalar(fast ? 0.06 : 0.025);
      if (tail.length() < 0.25) tail.setLength(0.25);
      if (tail.length() > 90) tail.setLength(90);
      home.forEach((h, i) => {
        const x = wrap(h.x - center.x) + center.x, y = wrap(h.y - center.y) + center.y, z = wrap(h.z - center.z) + center.z;
        dust.set([x, y, z, x - tail.x, y - tail.y, z - tail.z], i * 6);
      });
      dustGeo.attributes.position.needsUpdate = true;
      streaks.material.opacity = fast ? 0.9 : 0.35;
    },
  };
}

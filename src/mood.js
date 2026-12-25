import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

// Light and sky for each chapter. The game covers one year and an epilogue, and the island's day runs along with
// it: morning at the start, gold by the last quarter, and an evening that depends on how you did.
// sun: [colour, strength, compass angle, height]; glow: how lit the lanterns, fruit and fireflies are (0 to 1)
const MOODS = {
  prologue: { top: '#7dbbe6', mid: '#ffead4', low: '#b9dcec', fog: '#dcebf0', sun: ['#ffe2bd', 2.45, -1.0, 0.72], hemi: ['#fff0dc', '#8db3cf', 1.3], cloud: ['#fffaf2', '#c4d3ea'], glow: 0.25 },
  q1: { top: '#5fb0e6', mid: '#dcf0f8', low: '#a9d8ee', fog: '#d8eef7', sun: ['#fff1d6', 2.6, -0.7, 0.98], hemi: ['#fff6e0', '#8fb0c8', 1.35], cloud: ['#ffffff', '#bdd6ec'], glow: 0.12 },
  q2: { top: '#4ba4e2', mid: '#d3edf8', low: '#9ad2ec', fog: '#d4eef8', sun: ['#fff5e2', 2.75, -0.25, 1.1], hemi: ['#fdf8ea', '#8cb4c8', 1.35], cloud: ['#ffffff', '#b5d4ec'], glow: 0.12 },
  q3: { top: '#5aa6dc', mid: '#fbeed2', low: '#a8d3e6', fog: '#e4eee9', sun: ['#ffe9bd', 2.75, 0.4, 0.88], hemi: ['#fff2d6', '#90aec6', 1.3], cloud: ['#fffdf3', '#c5d0e4'], glow: 0.25 },
  q4: { top: '#6b9fd2', mid: '#ffdcae', low: '#bccbdc', fog: '#f0e0cc', sun: ['#ffd9a8', 2.75, 0.75, 0.68], hemi: ['#f8ebdc', '#94a4c8', 1.28], cloud: ['#fff3dd', '#cdbfd8'], glow: 0.55 },
  // the four endings
  collective: { top: '#4d62a8', mid: '#ffb98a', low: '#a493bd', fog: '#dcb6b4', sun: ['#ffc39c', 2.6, 0.95, 0.55], hemi: ['#ecd9e4', '#8088c4', 1.3], cloud: ['#ffe0c4', '#a58fc0'], glow: 1 },
  family: { top: '#7f9cc8', mid: '#f3dcc4', low: '#b7c4d6', fog: '#dfdcd8', sun: ['#ffdfb6', 2.2, 0.85, 0.7], hemi: ['#fbeadb', '#8d9fbd', 1.2], cloud: ['#fdf2e6', '#bdbdd2'], glow: 0.5 },
  covenant: { top: '#46587c', mid: '#aab4c6', low: '#7f90a8', fog: '#a7b3c1', sun: ['#d5def0', 1.55, 0.3, 0.95], hemi: ['#d6deee', '#66789a', 1.25], cloud: ['#c3cbd9', '#76839d'], glow: 0.6 },
  empty: { top: '#8ea2b4', mid: '#d5dadc', low: '#b0bdc6', fog: '#cdd5d9', sun: ['#efeee6', 1.5, -0.4, 1.0], hemi: ['#eef0ee', '#8b9aa6', 1.35], cloud: ['#e8ebec', '#aab6c1'], glow: 0.05 },
};

export function createMood(scene, { shadowMap = 2048 } = {}) {
  const hemi = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowMap, shadowMap);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 2.2;
  Object.assign(sun.shadow.camera, { left: -9.6, right: 9.6, top: 9.6, bottom: -9.6, near: 1, far: 34 });
  scene.add(hemi, sun);
  scene.fog = new THREE.Fog('#d8eef7', 34, 90);

  const u = {
    top: uniform(new THREE.Color()), mid: uniform(new THREE.Color()), low: uniform(new THREE.Color()),
    sunColor: uniform(new THREE.Color()), sunDir: uniform(new THREE.Vector3(0, 1, 0)),
    cloudLit: uniform(new THREE.Color()), cloudShade: uniform(new THREE.Color()),
    glow: uniform(0),
  };
  const parse = (m) => ({
    top: new THREE.Color(m.top), mid: new THREE.Color(m.mid), low: new THREE.Color(m.low), fog: new THREE.Color(m.fog),
    sun: new THREE.Color(m.sun[0]), power: m.sun[1], az: m.sun[2], el: m.sun[3],
    sky: new THREE.Color(m.hemi[0]), ground: new THREE.Color(m.hemi[1]), fill: m.hemi[2],
    lit: new THREE.Color(m.cloud[0]), shade: new THREE.Color(m.cloud[1]), glow: m.glow,
  });
  const presets = Object.fromEntries(Object.entries(MOODS).map(([k, m]) => [k, parse(m)]));
  const now = parse(MOODS.prologue);
  let to = presets.prologue;
  let speed = 0.7;
  let dip = 0;

  function apply() {
    const dim = 1 - dip * 0.45;
    hemi.color.copy(now.sky);
    hemi.groundColor.copy(now.ground);
    hemi.intensity = now.fill * (1 - dip * 0.15);
    sun.color.copy(now.sun);
    sun.intensity = now.power * dim;
    const d = u.sunDir.value.set(Math.sin(now.az) * Math.cos(now.el), Math.sin(now.el), Math.cos(now.az) * Math.cos(now.el));
    sun.position.copy(d).multiplyScalar(16);
    scene.fog.color.copy(now.fog);
    u.top.value.copy(now.top);
    u.mid.value.copy(now.mid);
    u.low.value.copy(now.low);
    u.sunColor.value.copy(now.sun);
    u.cloudLit.value.copy(now.lit);
    u.cloudShade.value.copy(now.shade);
    u.glow.value = now.glow;
  }
  apply();

  return {
    uniforms: u,
    get glow() { return now.glow; },
    set(name, { instant = false, pace = 0.7 } = {}) {
      if (!presets[name]) return;
      to = presets[name];
      speed = pace;
      if (instant) this.update(1e3);
    },
    // a cloud crosses the sun for a moment when a call goes wrong
    dip() { dip = 1; },
    update(dt) {
      const k = 1 - Math.exp(-dt * speed);
      for (const key in now) {
        if (now[key].isColor) now[key].lerp(to[key], k);
        else now[key] += (to[key] - now[key]) * k;
      }
      dip *= Math.exp(-dt * 0.9);
      apply();
    },
  };
}

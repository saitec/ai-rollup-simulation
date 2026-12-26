// Small things built from code: the props that tell the five studios apart, lanterns, flags, bushes.
// Each prop is a list of coloured parts merged into one toon mesh, plus an optional mesh of parts that glow.
import * as THREE from 'three/webgpu';
import { attribute, color, float, mix, positionLocal, sin, time, uniform, vec3, vertexColor } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon } from './world.js';

const WOOD = '#a5794f', DARK = '#6d5340', PAPER = '#fbf3df', GOLD = '#e9bd4e', INK = '#33505e', STONE = '#a9a89f';

class Kit {
  parts = [];
  glows = [];
  add(geo, hex, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = [], glow = false) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    const c = new THREE.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    (glow ? this.glows : this.parts).push(g);
    return this;
  }
  box(w, h, d, hex, at, rot, glow) { return this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.18), hex, at, rot, glow); }
  rod(r, h, hex, at, rot, r2 = r, glow) { return this.add(new THREE.CylinderGeometry(r2, r, h, 14), hex, at, rot, glow); }
  ball(r, hex, at, glow) { return this.add(new THREE.SphereGeometry(r, 16, 12), hex, at, [], glow); }
  lathe(pts, hex, at, rot) { return this.add(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 22), hex, at, rot); }
  build(glowNode) {
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(mergeGeometries(this.parts), paint());
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    if (this.glows.length) g.add(new THREE.Mesh(mergeGeometries(this.glows), lamp(glowNode)));
    return g;
  }
}
let paintMat;
const paint = () => (paintMat ??= toon({ vertexColors: true, side: THREE.DoubleSide }));
// lit from inside: brightens past white with the evening, which the bloom picks up
const lampMats = new Map();
function lamp(glow = float(0.4)) {
  if (!lampMats.has(glow)) {
    const m = new THREE.MeshBasicNodeMaterial();
    m.colorNode = vertexColor().mul(glow.mul(2.1).add(0.85)).mul(sin(time.mul(2.3).add(positionLocal.y.mul(3))).mul(0.05).add(1));
    lampMats.set(glow, m);
  }
  return lampMats.get(glow);
}

// ---------- the studios ----------
const studios = {
  // big campaign films: a megaphone on a stand and a stack of loud pixels
  loud(k, tone) {
    for (const a of [0.3, 2.4, 4.5]) k.rod(0.012, 0.42, DARK, [Math.sin(a) * 0.09, 0.2, Math.cos(a) * 0.09], [Math.cos(a) * -0.42, 0, Math.sin(a) * 0.42]);
    k.lathe([[0.03, 0], [0.045, 0.02], [0.05, 0.12], [0.09, 0.24], [0.2, 0.4], [0.215, 0.41], [0.2, 0.42], [0.08, 0.27]], tone, [0, 0.42, -0.12], [Math.PI / 2 - 0.25, 0, 0]);
    k.rod(0.055, 0.05, PAPER, [0, 0.45, -0.02], [Math.PI / 2 - 0.25, 0, 0]);
    for (const [x, y, z, s, c, r] of [[0.33, 0.08, 0.02, 0.16, tone, 0.2], [0.47, 0.065, 0.13, 0.13, PAPER, -0.3], [0.36, 0.215, 0.03, 0.11, GOLD, 0.6], [0.27, 0.05, 0.2, 0.1, INK, 0.1]]) k.box(s, s, s, c, [x, y, z], [0, r, 0]);
  },
  // video edits: a camera on a tripod with two reels, and a clapperboard
  reel(k, tone) {
    for (const a of [0, 2.1, 4.2]) k.rod(0.012, 0.46, DARK, [Math.sin(a) * 0.1, 0.21, Math.cos(a) * 0.1], [Math.cos(a) * -0.42, 0, Math.sin(a) * 0.42]);
    k.box(0.15, 0.17, 0.27, INK, [0, 0.52, 0]).box(0.16, 0.03, 0.28, tone, [0, 0.45, 0]);
    k.rod(0.05, 0.1, DARK, [0, 0.52, 0.17], [Math.PI / 2, 0, 0], 0.065).rod(0.05, 0.012, '#bfeaf2', [0, 0.52, 0.223], [Math.PI / 2, 0, 0]);
    for (const [z, r] of [[-0.09, 0.1], [0.08, 0.085]]) {
      k.rod(r, 0.04, tone, [0, 0.61 + r * 0.75, z], [0, 0, Math.PI / 2]).rod(r * 0.3, 0.05, PAPER, [0, 0.61 + r * 0.75, z], [0, 0, Math.PI / 2]);
      for (let i = 0; i < 5; i++) k.rod(r * 0.17, 0.046, INK, [0, 0.61 + r * 0.75 + Math.sin(i * 1.257) * r * 0.62, z + Math.cos(i * 1.257) * r * 0.62], [0, 0, Math.PI / 2]);
    }
    k.box(0.3, 0.19, 0.025, INK, [0.36, 0.11, 0.12], [-0.25, -0.3, 0]).box(0.3, 0.045, 0.028, PAPER, [0.37, 0.235, 0.085], [-0.25, -0.3, 0.22]);
    for (let i = 0; i < 3; i++) k.box(0.045, 0.047, 0.031, INK, [0.28 + i * 0.09, 0.215 + i * 0.02, 0.058 + i * 0.028], [-0.25, -0.3, 0.22]);
  },
  // always-on social: an easel with one neat frame, more leaning in a tidy row
  tidy(k, tone) {
    for (const x of [-0.13, 0.13]) k.rod(0.014, 0.66, WOOD, [x * 0.8, 0.32, 0], [-0.13, 0, x * -0.9]);
    k.rod(0.014, 0.62, DARK, [0, 0.29, -0.16], [0.3, 0, 0]).box(0.36, 0.03, 0.06, WOOD, [0, 0.22, 0.05]);
    k.box(0.38, 0.32, 0.03, GOLD, [0, 0.4, 0.015], [-0.13, 0, 0]).box(0.31, 0.25, 0.036, tone, [0, 0.4, 0.017], [-0.13, 0, 0]);
    k.box(0.31, 0.09, 0.04, '#8cc463', [0, 0.32, 0.029], [-0.13, 0, 0]).rod(0.035, 0.042, '#fff2b8', [0.075, 0.46, 0.012], [Math.PI / 2 - 0.13, 0, 0]);
    for (let i = 0; i < 3; i++) k.box(0.2, 0.24, 0.022, [PAPER, tone, GOLD][i], [0.36 + i * 0.012, 0.125, 0.09 - i * 0.05], [-0.18, 0, 0]);
  },
  // copy and scripts: an inkwell with a tall quill, a scroll and a stack of books
  copy(k, tone) {
    k.lathe([[0, 0], [0.13, 0.005], [0.15, 0.05], [0.13, 0.15], [0.07, 0.19], [0.07, 0.22], [0.085, 0.235], [0.06, 0.24], [0.05, 0.2]], INK, [0, 0, 0]);
    k.rod(0.008, 0.62, PAPER, [0.09, 0.48, 0], [0, 0, -0.3]);
    const vane = new THREE.Shape();
    vane.moveTo(0, 0);
    vane.bezierCurveTo(0.12, 0.08, 0.11, 0.33, 0, 0.5);
    vane.bezierCurveTo(-0.08, 0.34, -0.09, 0.12, 0, 0);
    k.add(new THREE.ExtrudeGeometry(vane, { depth: 0.012, bevelEnabled: false, curveSegments: 10 }), tone, [0.085, 0.42, -0.006], [0, 0, -0.3]);
    for (const [y, c, r, w] of [[0.035, tone, 0.2, 0.28], [0.1, PAPER, -0.1, 0.26], [0.16, '#c8705f', 0.35, 0.23]]) k.box(w, 0.06, w * 0.72, c, [0.36, y, 0.06], [0, r, 0]).box(w * 0.96, 0.04, w * 0.74, PAPER, [0.366, y, 0.064], [0, r, 0]);
    k.rod(0.035, 0.26, PAPER, [0.1, 0.035, 0.24], [Math.PI / 2, 0, 1.2]).rod(0.038, 0.03, tone, [0.1, 0.035, 0.24], [Math.PI / 2, 0, 1.2]);
  },
  // catalog shoots: a shelf of products under a lamp
  shelf(k, tone) {
    for (const x of [-0.23, 0.23]) k.box(0.03, 0.62, 0.17, WOOD, [x, 0.31, 0]);
    for (const y of [0.06, 0.28, 0.5]) k.box(0.49, 0.028, 0.18, DARK, [0, y, 0]);
    k.box(0.1, 0.13, 0.1, tone, [-0.13, 0.14, 0.01], [0, 0.2, 0]).lathe([[0, 0], [0.05, 0], [0.055, 0.07], [0.025, 0.1], [0.028, 0.13], [0, 0.13]], '#8fd0cf', [0.02, 0.075, 0]).ball(0.05, GOLD, [0.14, 0.125, 0.01]);
    k.lathe([[0, 0], [0.04, 0], [0.06, 0.06], [0.05, 0.11], [0.03, 0.13], [0, 0.13]], PAPER, [-0.14, 0.295, 0]).box(0.15, 0.08, 0.1, '#e8a552', [0.06, 0.335, 0], [0, -0.15, 0]).box(0.07, 0.06, 0.08, tone, [0.05, 0.405, 0], [0, 0.3, 0]);
    k.rod(0.012, 0.3, INK, [0.15, 0.66, 0]).rod(0.045, 0.02, INK, [0.15, 0.525, 0]).lathe([[0.11, 0], [0.05, 0.1], [0.045, 0.1]], tone, [0.15, 0.76, 0]).ball(0.05, '#ffe9b0', [0.15, 0.775, 0], true);
  },
  // the Lab: a crystal cluster on a stone, and a brass orrery
  lab(k) {
    k.lathe([[0, 0.12], [0.2, 0.11], [0.26, 0.05], [0.27, 0]], STONE, [0, 0, 0]);
    for (const [x, z, h, r, a, b] of [[0, 0, 0.42, 0.07, 0.06, 0], [0.1, 0.04, 0.27, 0.05, -0.1, -0.4], [-0.1, 0.02, 0.3, 0.052, 0.05, 0.38], [0.02, 0.11, 0.2, 0.042, 0.5, 0.05], [-0.02, -0.1, 0.24, 0.045, -0.45, 0]]) {
      const g = new THREE.CylinderGeometry(r * 0.9, r * 0.62, h * 0.7, 6).translate(0, h * 0.35, 0).toNonIndexed();
      const tip = new THREE.ConeGeometry(r * 0.9, h * 0.3, 6).translate(0, h * 0.85, 0).toNonIndexed();
      k.add(mergeGeometries([g, tip]), h > 0.35 ? '#8feaf5' : '#5fc7dd', [x, 0.09, z], [a, 0, b], true);
    }
  },
};
export function studioProp(id, tone, glow) {
  const k = new Kit();
  studios[id](k, tone);
  return k.build(glow);
}

export function lantern(glow) {
  const k = new Kit();
  k.rod(0.018, 0.52, DARK, [0, 0.26, 0]).rod(0.012, 0.15, DARK, [0.06, 0.505, 0], [0, 0, Math.PI / 2]);
  k.rod(0.004, 0.05, INK, [0.12, 0.475, 0]).rod(0.05, 0.018, INK, [0.12, 0.445, 0], [], 0.02).rod(0.044, 0.014, INK, [0.12, 0.345, 0]);
  k.rod(0.032, 0.09, '#ffd98a', [0.12, 0.395, 0], [], 0.038, true);
  return k.build(glow);
}

// a flag on a pole, in the studio's colour; the cloth ripples in the wind
export function flag(tone) {
  const g = new THREE.Group();
  const k = new Kit();
  k.rod(0.014, 1.15, WOOD, [0, 0.575, 0]).ball(0.032, GOLD, [0, 1.16, 0]);
  const cloth = new THREE.PlaneGeometry(0.4, 0.22, 16, 4).translate(0.2, 0, 0);
  // a swallowtail
  const p = cloth.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - 0.3 * (p.getX(i) / 0.4) * (1 - Math.abs(p.getY(i)) / 0.11)));
  const mat = toon({ side: THREE.DoubleSide, color: tone });
  const x = positionLocal.x;
  mat.positionNode = positionLocal.add(vec3(0, sin(x.mul(9).sub(time.mul(3.1))).mul(x).mul(0.05), sin(x.mul(14).sub(time.mul(4.6))).mul(x).mul(0.16)));
  const m = new THREE.Mesh(cloth, mat);
  m.position.set(0.012, 1.02, 0);
  m.castShadow = true;
  g.add(k.build(), m);
  return g;
}

// pennants strung between two points, hung up when a studio joins; `open` runs 0 to 1 along the string
const PENNANTS = ['#3f9fb5', '#fff6e2', '#f0c64a', '#cfe9f4'];
export function bunting(a, b, sag = 0.22) {
  const n = 9, parts = [];
  const at = (t) => new THREE.Vector3().lerpVectors(a, b, t).add(new THREE.Vector3(0, -Math.sin(t * Math.PI) * sag, 0));
  const along = new THREE.Vector3().subVectors(b, a).setY(0).normalize();
  const put = (g, hex, t) => {
    const c = new THREE.Color(hex), count = g.attributes.position.count;
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: count }, () => c.toArray()).flat()), 3));
    g.setAttribute('along', new THREE.BufferAttribute(new Float32Array(count).fill(t), 1));
    g.deleteAttribute('uv');
    parts.push(g);
  };
  const rope = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => at(i / 11))), 24, 0.006, 5).toNonIndexed();
  put(rope, DARK, 0);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, p = at(t), w = 0.055, h = 0.13;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([p.x - along.x * w, p.y, p.z - along.z * w, p.x + along.x * w, p.y, p.z + along.z * w, p.x, p.y - h, p.z], 3));
    g.computeVertexNormals();
    put(g, PENNANTS[i % 4], t);
  }
  const open = uniform(0);
  const mat = toon({ vertexColors: true, side: THREE.DoubleSide });
  const s = attribute('along', 'float');
  mat.positionNode = positionLocal.add(vec3(sin(time.mul(2.2).add(s.mul(7))).mul(0.012), 0, sin(time.mul(1.7).add(s.mul(9))).mul(0.018)).mul(s.greaterThan(0).select(1, 0)))
    .sub(vec3(0, float(1).sub(open).mul(0.9), 0));
  const m = new THREE.Mesh(mergeGeometries(parts), mat);
  m.castShadow = true;
  m.userData.open = open;
  return m;
}

// a clump of leafy balls; `lift` gives them a paler, sunlit crown
export function bushGeometry(r) {
  const parts = [];
  for (const [x, y, z, s] of [[0, 0.3, 0, 0.36], [0.3, 0.2, 0.06, 0.25], [-0.29, 0.21, 0.05, 0.27], [0.06, 0.18, 0.27, 0.24]]) {
    let g = new THREE.IcosahedronGeometry(s, 4);
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    g = mergeVertices(g, 1e-4);
    const p = g.attributes.position, v = new THREE.Vector3();
    const o = r() * 9;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const f = 1 + 0.1 * Math.sin(v.x * 21 + o) * Math.sin(v.y * 23 + o) + 0.09 * Math.sin(v.z * 25 + v.x * 11 + o);
      v.multiplyScalar(f);
      p.setXYZ(i, v.x + x, Math.max(0, v.y + y), v.z + z);
    }
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(parts);
}
export function bushMaterial() {
  const m = toon();
  const h = positionLocal.y;
  m.colorNode = mix(color('#4f8a3c'), color('#9cc654'), h.mul(1.7).clamp(0, 1));
  return m;
}

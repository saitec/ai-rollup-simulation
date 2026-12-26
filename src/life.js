// Things that move on their own: butterflies over the flowers, birds, a balloon, fireflies in the evening.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraProjectionMatrix, cameraViewMatrix, color, cos, positionGeometry, sin, smoothstep, time, uv, varying, vec3, vec4 } from 'three/tsl';
import { rng, groundY } from './game/layout.js';
import { onIsland, toon } from './world.js';

const inst = (geo, name, arr, n) => geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(arr), n));

export function addLife(scene, mood) {
  const r = rng(77);

  // butterflies: two triangles a side, wandering in little loops
  {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.012, 0, 0, 0.03, 0.05, 0, -0.035, 0, 0, 0.03, 0.036, 0, 0.045, 0.05, 0, -0.035, 0, 0, -0.012, -0.05, 0, -0.035, 0, 0, 0.03, 0, 0, 0.03, -0.05, 0, -0.035, -0.036, 0, 0.045], 3));
    const home = [], tint = [];
    const cols = ['#fff7d6', '#ffd257', '#9fd2ff', '#ffb3c7', '#ffffff'].map((c) => new THREE.Color(c));
    for (let i = 0; i < 12;) {
      const a = r() * 6.28, d = 5.2 + r() * 2, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (!onIsland(x, z, 0.4)) continue;
      home.push(x, groundY(x, z) + 0.36 + r() * 0.3, z, r() * 60);
      cols[i % cols.length].toArray(tint, i * 3);
      i++;
    }
    inst(g, 'home', home, 4);
    inst(g, 'tint', tint, 3);
    g.instanceCount = 12;
    const h = attribute('home', 'vec4');
    const t = time.mul(0.5).add(h.w);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const flap = abs(sin(time.mul(11).add(h.w.mul(7)))).mul(1.25);
    const p = positionGeometry;
    const wing = vec3(p.x.mul(cos(flap)), abs(p.x).mul(sin(flap)), p.z);
    const turn = t.mul(1.7).add(sin(t.mul(2.3)));
    m.positionNode = vec3(wing.x.mul(cos(turn)).add(wing.z.mul(sin(turn))), wing.y, wing.z.mul(cos(turn)).sub(wing.x.mul(sin(turn))))
      .add(h.xyz).add(vec3(sin(t).mul(0.5).add(sin(t.mul(2.7)).mul(0.16)), sin(t.mul(3.1)).mul(0.13), cos(t.mul(1.3)).mul(0.5)));
    m.colorNode = attribute('tint', 'vec3').mul(mood.uniforms.sunColor.mul(0.4).add(0.6));
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  // a few birds gliding in a wide circle below and beyond the island
  {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.12, 0, 0, -0.08, 0.26, 0, 0, 0.26, 0, 0, 0, 0, -0.08, 0.52, 0, -0.09, 0, 0, 0.12, -0.26, 0, 0, 0, 0, -0.08, -0.26, 0, 0, -0.52, 0, -0.09, 0, 0, -0.08], 3));
    const slot = [];
    for (let i = 0; i < 9; i++) slot.push(i * 0.055 + r() * 0.02 + (i > 5 ? 2.4 : 0), 12.5 + (i % 3) * 0.7 + r() * 0.4, -2.6 + r() * 0.8 + (i > 5 ? -1 : 0), r() * 6);
    inst(g, 'slot', slot, 4);
    g.instanceCount = 9;
    const s = attribute('slot', 'vec4');
    const a = time.mul(0.11).add(s.x);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const p = positionGeometry;
    const beat = sin(time.mul(6).add(s.w)).mul(smoothstep(-0.2, 0.5, sin(time.mul(0.7).add(s.w)))).mul(0.55).add(0.12);
    const lift = abs(p.x).mul(beat);
    // forward is along the circle
    m.positionNode = vec3(
      sin(a).mul(s.y.add(p.x)).add(cos(a).mul(p.z)),
      s.z.add(sin(time.mul(0.5).add(s.w)).mul(0.3)).add(lift),
      cos(a).mul(s.y.add(p.x)).sub(sin(a).mul(p.z)),
    );
    m.colorNode = color('#ffffff').mul(mood.uniforms.sunColor.mul(0.35).add(0.62));
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  // fireflies: they come out as the light goes
  {
    const n = 70;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const at = [];
    while (at.length < n * 4) {
      const x = (r() - 0.5) * 15, z = (r() - 0.5) * 15;
      if (onIsland(x, z, 0.2) && Math.hypot(x, z) > 1.2) at.push(x, groundY(x, z) + 0.25 + r() * 0.8, z, r() * 50);
    }
    inst(g, 'at', at, 4);
    g.instanceCount = n;
    const h = attribute('at', 'vec4');
    const t = time.mul(0.4).add(h.w);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const p = h.xyz.add(vec3(sin(t.mul(1.3)).mul(0.4), sin(t.mul(2.1)).mul(0.18), cos(t).mul(0.4)));
    m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1)).add(vec4(positionGeometry.xy.mul(0.075), 0, 0)));
    const d = uv().sub(0.5).length().mul(2);
    const blink = varying(smoothstep(-0.1, 0.9, sin(t.mul(3.7))), 'vBlink');
    m.colorNode = vec3(2.4, 1.9, 0.7).mul(smoothstep(0.35, 0, d).add(smoothstep(1, 0, d).mul(0.25)));
    m.opacityNode = blink.mul(smoothstep(0.45, 0.95, mood.uniforms.glow)).mul(smoothstep(1, 0.7, d));
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    scene.add(mesh);
  }

  // a striped balloon drifting around the island
  const balloon = new THREE.Group();
  {
    const env = new THREE.LatheGeometry([[0.12, 0], [0.2, 0.12], [0.62, 0.62], [0.86, 1.15], [0.84, 1.6], [0.6, 1.98], [0.25, 2.16], [0, 2.2]].map(([x, y]) => new THREE.Vector2(x, y)), 48);
    const col = new Float32Array(env.attributes.position.count * 3);
    const A = new THREE.Color('#4aa9bd'), B = new THREE.Color('#fff4dd'), C = new THREE.Color('#f0c64a');
    for (let i = 0; i < col.length / 3; i++) {
      const u = env.attributes.uv.getX(i), y = env.attributes.position.getY(i);
      (y < 0.13 ? C : Math.floor(u * 12 + 1e-4) % 2 ? A : B).toArray(col, i * 3);
    }
    env.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = toon({ vertexColors: true, side: THREE.DoubleSide });
    const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.22, 14), toon({ color: '#b98a58' }));
    basket.position.y = -0.52;
    balloon.add(new THREE.Mesh(env, mat), basket);
    for (const a of [0.78, 2.35, 3.92, 5.5]) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.46, 4), basket.material);
      rope.position.set(Math.cos(a) * 0.14, -0.2, Math.sin(a) * 0.14);
      balloon.add(rope);
    }
    scene.add(balloon);
  }
  let clock = 0;
  const update = (dt) => {
    clock += dt;
    const a = 2.75 + clock * 0.012;
    balloon.position.set(Math.sin(a) * 13.5, -1.2 + Math.sin(clock * 0.3) * 0.3, Math.cos(a) * 13.5);
    balloon.rotation.set(Math.sin(clock * 0.4) * 0.04, clock * 0.05, Math.cos(clock * 0.33) * 0.04);
  };
  update(0);
  return { update };
}

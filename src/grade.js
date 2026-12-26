// The finishing pass: ink outlines, bloom on anything brighter than white, a miniature-photo blur in close-ups,
// and a warm-light / cool-shade grade.
import * as THREE from 'three/webgpu';
import { Fn, luminance, mix, renderOutput, screenUV, smoothstep, toonOutlinePass, uniform, vec3, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';

const INK = new THREE.Color('#2b4552');

export function createGrade(renderer, scene, camera, { lite = false } = {}) {
  // [x, y] thickness in clip space, so a line is as thick sideways as it is up and down on any screen shape
  const line = uniform(new THREE.Vector4());
  const blurAt = uniform(0.5), blurBy = uniform(0), warmth = uniform(0.5);
  const pass = toonOutlinePass(scene, camera, INK, line, 1);
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;

  const sharp = pass.getTextureNode();
  let img = sharp;
  if (!lite) {
    const soft = gaussianBlur(sharp, null, 5, { resolutionScale: 0.5 });
    // like a photograph of a model: sharp in a band across the action, soft above and below it
    const away = smoothstep(0.16, 0.6, screenUV.y.sub(blurAt).abs());
    img = mix(sharp, soft, away.mul(blurBy));
  }
  const glow = bloom(sharp, lite ? 0.28 : 0.34, 0.5, 1.08);
  const finish = Fn(() => {
    const c = img.rgb.add(glow.rgb).toVar();
    // roll the brightest paint off gently instead of clipping it
    const knee = 0.82;
    const over = c.sub(knee).max(0);
    c.assign(c.min(knee).add(over.div(over.div(1 - knee).add(1))));
    const l = luminance(c);
    c.assign(mix(vec3(l), c, 1.1));
    c.mulAssign(mix(vec3(0.94, 0.985, 1.05), vec3(1.035, 1.005, 0.96), smoothstep(0.05, 0.75, l)).sub(1).mul(warmth).add(1));
    return vec4(c, 1);
  });
  pipeline.outputNode = renderOutput(finish());

  return {
    render: () => pipeline.render(),
    // height: the drawing buffer's css height
    resize(width, height) {
      const t = Math.min(0.0044, Math.max(0.0026, 2.3 / height));
      line.value.set((t * height) / width, t, t, t);
    },
    // k: how far into a close-up we are, y: where on screen the action is (0 top, 1 bottom)
    closeUp(k, y = 0.5) {
      blurBy.value = k;
      blurAt.value = y;
    },
    warmth,
  };
}

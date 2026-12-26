// The light version's camera: an orthographic view from the front, tilted down so that ground depth shrinks to
// TILT of its width. tools/bake2d.js renders the island and every sprite through this same camera, so the 2D
// stage can lay baked art over its own projection without any warping.
export const TILT = 0.58;
export const COS = Math.sqrt(1 - TILT * TILT);
// the backdrop's frame around the island centre, in world units: left, right, up, down (on screen)
export const BACKDROP = [-8.3, 8.3, 6.0, 5.7];

// the island's rounded-square outline (same as world.js): radius at an angle
const ISLAND = 7.4;
function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const outline = (a, size = ISLAND) => (size / Math.pow(Math.abs(Math.cos(a)) ** 4 + Math.abs(Math.sin(a)) ** 4, 0.25)) * (1 + (noise(Math.cos(a) * 3, Math.sin(a) * 3) - 0.5) * 0.08);

// loads the baked backdrop and sprite sheets (public/flat/, made by tools/bake2d.py)
export async function loadFlatArt(onProgress = () => {}) {
  const res = await fetch('flat/flat.json');
  if (!res.ok) throw new Error(`flat.json: HTTP ${res.status}`);
  const man = await res.json();
  const files = [['backdrop', man.backdrop.file], ...Object.entries(man.sprites).map(([k, s]) => [k, s.file])];
  let done = 0;
  const img = {};
  await Promise.all(
    files.map(async ([key, file]) => {
      const el = new Image();
      el.decoding = 'async';
      el.src = `flat/${file}`;
      await el.decode();
      img[key] = el;
      onProgress(++done / files.length);
    }),
  );
  return { ...man, img };
}

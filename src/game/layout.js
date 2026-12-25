// where things stand on the island, shared by the 3D world, the 3D director and the 2D island

// camp angles around the tree (0 = towards the camera)
export const CAMPS = { tidy: -1.05, copy: 1.05, loud: -2.25, reel: 2.25, shelf: Math.PI };
export const CAMP_R = 3.7; // founders stand here; tents are 1.2 further out
export const TENT_R = CAMP_R + 1.2;
export const LAB = -1.65;
export const LAB_R = CAMP_R + 2;
// the round path, and the pond on the right that spills over the edge
export const RING = { r: 2.03, half: 0.24 };
export const POND = { x: 6.0, z: -0.45, r: 0.82 };
// little rises in the corners, clear of every route a character walks: [x, z, height, radius]
export const HILLS = [[-5.7, -5.4, 0.62, 1.55], [5.8, -5.2, 0.55, 1.5], [-5.7, 5.7, 0.4, 1.35], [5.7, 5.6, 0.5, 1.5]];

export const polarXZ = (a, r) => [Math.sin(a) * r, Math.cos(a) * r];

export function groundY(x, z) {
  let y = 0;
  for (const [hx, hz, h, r] of HILLS) y += h * Math.max(0, Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (r * r)) - 0.04);
  return y;
}

// a small seeded generator, so the garden is the same every visit
export function rng(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

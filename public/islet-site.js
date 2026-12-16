// Local metres east and south, matching the rotation of the rendered court.
export const islet = {
  x: 71,
  z: 382,
  bays: 7,
  pitch: 4.5,
  plinth: 1.16,
  gallery: -12.5,
  hall: 11.75,
  eaves: 8.12,
  ridge: 11.05,
  pool: { z: -1.5, a: 5.1, b: 2.4, h: 0.36, sides: 48 },
}
const { x, z, bays, pitch, plinth, gallery, hall, eaves, ridge, pool } = islet
const point = (u, v) => [x + v, z - u]

// Leave space around the paving for mature tree crowns.
export function isletGarden(px, pz, margin = 0) {
  return Math.abs(px - x) < 20.25 + margin && Math.abs(pz - z) < 19.9 + margin
}

function rectangle(u, v, w, d, h) {
  const ring = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) => point(u + (i * w) / 2, v + (j * d) / 2))
  return { ring, h }
}

export function poolEdge(i, inset = 0) {
  const t = (2 * Math.PI * i) / pool.sides
  return [(pool.a - inset) * Math.cos(t), pool.z + (pool.b - inset) * Math.sin(t)]
}

export const isletSites = [
  rectangle(0, hall, bays * pitch + plinth, 2 * pitch + plinth, ridge),
  { ring: Array.from({ length: pool.sides }, (_, i) => point(...poolEdge(i))), h: pool.h },
]
// Only the feet of the gallery piers are solid at pedestrian height.
for (let i = 0; i <= bays; i++) {
  for (const side of [-1, 1]) {
    isletSites.push(rectangle((i - bays / 2) * pitch, gallery + (side * pitch) / 2, plinth, plinth, eaves))
  }
}

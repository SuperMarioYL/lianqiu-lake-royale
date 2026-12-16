// Footprints remain concave where a colonnade wraps a court. Rendering, the
// map and navigation share the same outline, including diagonal side walls.
import { elevations } from './elevations.js'
import { lots } from './districts.js'
import { courtOutline, courtWidth, courtDepth } from './court-outline.js'
export function contains(ring, x, z) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j],
      [bx, bz] = ring[i]
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside
  }
  return inside
}
export function touches(ring, x, z, r) {
  if (contains(ring, x, z)) return true
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j],
      [bx, bz] = ring[i]
    const dx = bx - ax,
      dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    if ((ax + t * dx - x) ** 2 + (az + t * dz - z) ** 2 < r * r) return true
  }
  return false
}
export function bounds(ring) {
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity
  for (const [x, z] of ring) {
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    z0 = Math.min(z0, z)
    z1 = Math.max(z1, z)
  }
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 }
}
function customBase(style, [x, z, w, d, yaw]) {
  let corners = [
    [-0.5, -0.5],
    [-0.5, 0.5],
    [0.5, 0.5],
    [0.5, -0.5],
  ]
  if (style === 'pearl' || style === 'shell') {
    corners = []
    for (let i = 0; i < 48; i++) {
      const a = (i * Math.PI) / 24,
        u = Math.cos(a),
        v = Math.sin(a)
      const curve = (k) => Math.sign(k) * Math.abs(k) ** (2 / 2.6)
      if (style === 'shell') corners.push([0.5 * u, 0.5 * v])
      else
        corners.push([
          0.5 * curve(u),
          (0.85 * curve(v) * 10 + 1.65 * curve(u) ** 2 - 1.4 * curve(u) - 0.75) / 19,
        ])
    }
  }
  if (style === 'crescent') {
    corners = courtOutline().map(([u, v]) => [u / courtWidth, v / courtDepth])
  }
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  return corners.map(([u, v]) => [x + c * w * u + s * d * v, z - s * w * u + c * d * v])
}
export const buildings = lots.map(([district, style, h, shape, group], index) => {
  const custom = typeof shape[0] === 'number'
  const ring = custom ? customBase(style, shape) : shape
  const extent = bounds(ring)
  const [x, z, w, d, yaw] = custom ? shape : [extent.x, extent.z, extent.w, extent.d, 0]
  return {
    district,
    style,
    index,
    h,
    x,
    z,
    w,
    d,
    yaw,
    ring,
    extent,
    custom,
    group: group ?? index,
    elevation: elevations.get(index),
  }
})

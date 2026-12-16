import { LIMIT, MIN_Z, MAX_Z, streets, pointAt, trackGap } from './paths.js'
import { inParterre } from './summit-site.js'
import { bankDistance, bridges, bridgeZ } from './lake.js'

// Leave open lawns in front of the lake, station platforms and the principal
// architectural views. Widths allow for a mature crown, not just the trunk.
const approaches = [
  [-76, 220, -121, 158, 12], // lake meeting hall
  [100, 195, 152, 190, 14], // D7 court
  [7, 166, 84, 135, 10], // red-brick waterfront
  [167, 81, 218, 92, 10], // south hall
  [-43, -798, -127, -807, 9], // waterside gallery
]
const lawns = [
  [37, 110, 37, 110, 15],
  [-128, 438, -214, 412, 11],
  [-78, 109, -91, 27, 12],
  [-15, -725, 18, -653, 10],
  [-101, -599, -35, -552, 10],
  [120, 559, 201, 498, 12],
]

// The last 45 m of the sightline across the lake meet the low, rounded
// meeting hall. Reserve a second, oblique approach beside the close view.
export function blocksLandmarkView(x, z) {
  if (inParterre(x, z)) return true
  const a = x + 121,
    b = z - 157
  const length = Math.hypot(82, 221)
  const t = (a * 82 + b * 221) / length
  if (t >= 0 && t <= 45 && Math.abs(a * 221 - b * 82) < 14 * length) return true
  // Taper the view at eye level so mature trees still frame either side.
  return approaches.some(([x0, z0, x1, z1, radius]) => {
    const u = x1 - x0,
      v = z1 - z0,
      span = Math.hypot(u, v)
    const along = ((x - x0) * u + (z - z0) * v) / span
    if (along < 0 || along > span) return false
    const side = Math.abs((x - x0) * v - (z - z0) * u) / span
    return side < Math.min(radius, 4 + 0.145 * along)
  })
}

function openView(x, z) {
  if (Math.abs(x) < 22 && z > -78 && z < 222) return true
  if (Math.abs(x - 130) < 88 && z < -812 && z > -953) return true
  for (const b of bridges) {
    if (Math.abs(x - b.x) < b.w / 2 + 22 && Math.abs(z - bridgeZ(b, x)) < b.d / 2 + 14) return true
  }
  return lawns.some(([a, b, c, d, r]) => {
    const u = c - a,
      v = d - b
    const t = Math.min(1, Math.max(0, ((x - a) * u + (z - b) * v) / (u * u + v * v || 1)))
    return (x - a - u * t) ** 2 + (z - b - v * t) ** 2 < r * r
  })
}

// Shared by the simulation and renderer. The caller owns the authoritative
// site test and inserts these trees only after the layout has been sampled.
export function groveSites(obstacles, site) {
  const trees = [],
    cells = new Map()
  let seed = 71543
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  function index(o) {
    const key = Math.floor(o.x / 8) * 512 + Math.floor(o.z / 8)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(o)
  }
  for (const o of obstacles) if (o.kind === 'tree') index(o)
  function plant(x, z) {
    if (!site(x, z, 3.45) || trackGap(x, z) < 9.3 || bankDistance(x, z) < 6.4 || openView(x, z)) return
    const key = Math.floor(x / 8) * 512 + Math.floor(z / 8)
    const gap = x > 62 && z > 336 ? 5.4 : 6.5
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const others = cells.get(key + i * 512 + j)
        if (others && others.some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < gap * gap)) return
      }
    }
    const w = 0.36 + rand() * 0.32
    const tree = { x, z, w, d: w, h: 4.5, kind: 'tree', grove: true }
    index(tree)
    trees.push(tree)
  }
  // Continue the avenues between junctions, alternating the verge and
  // leaving breaks at intervals. The remaining groups wrap around glades.
  for (const path of streets) {
    if (path.kind === 'walk' && path.width < 7) continue
    for (const side of [-1, 1]) {
      const distance = side * (path.width / 2 + 5.9)
      for (let s = 10 + rand() * 6; s < path.length - 8; s += 8.4 + rand() * 2.2) {
        if (rand() < 0.24) continue
        const p = pointAt(path, s)
        plant(p.x + p.dz * distance, p.z - p.dx * distance)
      }
    }
  }
  for (let group = 0; group < 520; group++) {
    const forest = group % 4 === 0
    const x = forest ? 66 + rand() * 330 : (2 * rand() - 1) * LIMIT
    const z = forest ? 350 + rand() * 483 : MIN_Z + rand() * (MAX_Z - MIN_Z)
    const spin = rand() * Math.PI * 2
    const count = 4 + rand() * 9
    for (let k = 0; k < count; k++) {
      const r = Math.sqrt(k) * (5.8 + rand() * 3.5)
      const a = spin + k * 2.4 + rand() * 0.5
      plant(x + Math.cos(a) * r, z + Math.sin(a) * r)
    }
  }
  return trees
}

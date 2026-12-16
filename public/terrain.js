// Local relative heights. The public section of Forest Town gives a 13.5 m
// relief. Interior spot heights and the other two hills are interpolated.
// Both the client and server sample the same two triangles of a two-metre
// cell. Rail, highway, water and bridge approaches remain at datum.
import { buildings, contains, touches } from './footprints.js'
import { campusEdge } from './districts.js'
import { bankDistance, isLake, boardwalks, islandBridges } from './lake.js'
import { trackGap, onCauseway } from './paths.js'
import { cascadeSites } from './cascade-site.js'

const step = 2
const flatDecks = [...boardwalks, ...islandBridges]
const levels = new Float32Array(buildings.length)
const sat = (n) => Math.min(1, Math.max(0, n))
function ramp(a, b, n) {
  const t = sat((n - a) / (b - a))
  return t * t * (3 - 2 * t)
}
function profile(x, z) {
  if (z > 0) return (2.1 + 11.4 * ramp(169, 334, x)) * ramp(52, 121, x)
  if (x < -89) return 8.1 * ramp(-106, -188, x) * ramp(-390, -292, x) * ramp(-551, -686, z)
  const hill = 1.7 + 5.1 * ramp(-920, -1180, z)
  return hill * ramp(-759, -895, z) * (0.67 + 0.33 * ramp(-48, 240, x))
}
function buildField(left, top, right, bottom, areas) {
  const w = (right - left) / step + 1,
    h = (bottom - top) / step + 1
  const n = w * h
  const y = new Float32Array(n),
    target = new Float32Array(n)
  const fixed = new Uint8Array(n)
  const groups = []
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = i + j * w,
        x = left + i * step,
        z = top + j * step
      if (
        !i ||
        !j ||
        i === w - 1 ||
        j === h - 1 ||
        (z >= 336 && z < 466 && x < 136) ||
        !contains(campusEdge, x, z) ||
        isLake(x, z) ||
        bankDistance(x, z) < 5 ||
        flatDecks.some((b) => Math.abs(x - b.x) < b.w / 2 + 3 && Math.abs(z - b.z) < b.d / 2 + 3) ||
        trackGap(x, z) < 7.6 ||
        onCauseway(x, z, 2.4)
      ) {
        fixed[k] = 1
        continue
      }
      target[k] = profile(x, z)
      y[k] = 16
    }
  for (const b of buildings) {
    // The eastern low roofs sit against the hillside. Their walls extend to
    // datum below the grass instead of dragging neighbouring lanes down.
    if (!areas.includes(b.district) || b.group === 'B15' || b.style === 'parkHall') continue
    const group = { index: b.index, nodes: [] }
    const { x, z } = b.extent
    const level = 'CH'.includes(b.district)
      ? 0
      : b.style === 'cascade'
        ? 2.1
        : b.style === 'arcade'
          ? 0
          : profile(x, z)
    const regions = [b.ring]
    if (b.style === 'cascade') regions.push(...cascadeSites.map((s) => s.ring))
    for (const ring of regions) {
      const cols = ring.map(([a]) => (a - left) / step),
        rows = ring.map(([, a]) => (a - top) / step)
      const i0 = Math.max(0, Math.floor(Math.min(...cols)) - 2),
        i1 = Math.min(w - 1, Math.ceil(Math.max(...cols)) + 2)
      const j0 = Math.max(0, Math.floor(Math.min(...rows)) - 2),
        j1 = Math.min(h - 1, Math.ceil(Math.max(...rows)) + 2)
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const k = i + j * w
          if (!touches(ring, left + step * i, top + step * j, 3.05)) continue
          fixed[k] = 1
          group.nodes.push(k)
          y[k] = Math.min(y[k], level)
        }
    }
    if (group.nodes.length) groups.push(group)
  }
  const grade = step * 0.245,
    diag = grade * Math.SQRT2
  // Limit gradients in both directions. A pad close to a rail or another
  // pad inherits its lowest feasible corner; buildings never flex on a hill.
  for (let pass = 0; pass <= groups.length; pass++) {
    for (let k = w + 1; k < n - w - 1; k++)
      y[k] = Math.min(y[k], y[k - 1] + grade, y[k - w] + grade, y[k - w - 1] + diag, y[k - w + 1] + diag)
    for (let k = n - w - 2; k > w; k--)
      y[k] = Math.min(y[k], y[k + 1] + grade, y[k + w] + grade, y[k + w - 1] + diag, y[k + w + 1] + diag)
    let changed = false
    for (const g of groups) {
      let low = 16
      for (const k of g.nodes) low = Math.min(low, y[k])
      levels[g.index] = low
      for (const k of g.nodes)
        if (y[k] > low) {
          y[k] = low
          changed = true
        }
    }
    if (!changed) break
  }
  // Smooth the earth between the pads while retaining flat bases. Clamp to
  // the neighbours' permitted slopes to keep narrow alleys walkable.
  for (let p = 0; p < 36; p++) {
    const dir = p % 2 ? -1 : 1
    for (let k = dir === 1 ? w + 1 : n - w - 2; k > w && k < n - w - 1; k += dir) {
      if (fixed[k]) continue
      const a = y[k - 1],
        b = y[k + 1],
        c = y[k - w],
        d = y[k + w]
      const smooth = (a + b + c + d) * 0.2375 + target[k] * 0.05
      y[k] = Math.max(Math.max(a, b, c, d) - grade, Math.min(smooth, Math.min(a, b, c, d) + grade))
    }
  }
  for (let k = 0; k < n; k++) if (y[k] < 0.015) y[k] = 0
  return { w, h, left, top, right, bottom, step, y }
}
export const fields = [buildField(46, 336, 408, 836, 'E'), buildField(-406, -1508, 406, -574, 'ABCH')]
export function buildingLevel(lot) {
  return levels[lot.index] || 0
}
export function terrainAt(x, z) {
  const f = z > 0 ? fields[0] : fields[1]
  if (x <= f.left || x >= f.right || z <= f.top || z >= f.bottom) return 0
  const u = (x - f.left) / step,
    v = (z - f.top) / step
  const i = Math.floor(u),
    j = Math.floor(v)
  const p = u - i,
    q = v - j,
    k = i + f.w * j,
    y = f.y
  if (p + q <= 1) return y[k] * (1 - p - q) + y[k + 1] * p + y[k + f.w] * q
  return y[k + 1] * (1 - q) + y[k + f.w] * (1 - p) + y[k + f.w + 1] * (p + q - 1)
}

// A straight segment is linear between its crossings with the three families
// of mesh edges (x, z and x+z). Interpolating the height difference across
// each interval gives exact camera clearance, including a grazing approach.
function nextEdge(v, rate) {
  if (Math.abs(rate) < 1e-10) return Infinity
  const cell = rate > 0 ? Math.floor(v / step) + 1 : Math.ceil(v / step) - 1
  return (step * cell - v) / rate
}
export function terrainLimit(x, y, z, dx, dy, dz, limit) {
  const u = x + dx * limit,
    v = z + dz * limit
  if (Math.min(y, y + dy * limit) > 13.5 || Math.max(y, y + dy * limit) < 0) return limit
  if (
    !fields.some(
      (f) =>
        Math.max(x, u) > f.left &&
        Math.min(x, u) < f.right &&
        Math.max(z, v) > f.top &&
        Math.min(z, v) < f.bottom,
    )
  )
    return limit
  const sx = step / Math.abs(dx),
    sz = step / Math.abs(dz),
    sd = step / Math.abs(dx + dz)
  let tx = nextEdge(x, dx),
    tz = nextEdge(z, dz),
    td = nextEdge(x + z, dx + dz)
  let from = 0,
    base = terrainAt(x, z),
    gap = y - base
  if (base > 0 && gap <= 0) return 0
  while (from < limit) {
    const to = Math.min(tx, tz, td, limit)
    const h = terrainAt(x + to * dx, z + to * dz)
    const next = y + to * dy - h
    if ((h > 0 || base > 0) && next <= 0 && gap > 0) return from + ((to - from) * gap) / (gap - next)
    if (to === tx) tx += sx
    if (to === tz) tz += sz
    if (to === td) td += sd
    gap = next
    base = h
    from = to
  }
  return limit
}

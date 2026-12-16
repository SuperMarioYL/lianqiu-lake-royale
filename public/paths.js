// All site layers use the same local metres. North is -X, east is -Z.
// No dependency on Three.js: the server samples the same road network.
import { streetLines, trackPoints, stationMarks } from './districts.js'

export const LIMIT = 408,
  MIN_Z = -1524,
  MAX_Z = 840
export const blockSize = 24
export const cellKey = (column, row) => column * 256 + row
export const keyAt = (x, z) => cellKey(Math.floor(x / blockSize), Math.floor(z / blockSize))
export function insert(index, value, x0, z0, x1, z1) {
  for (let a = Math.floor(x0 / blockSize); a <= Math.floor(x1 / blockSize); a++) {
    for (let b = Math.floor(z0 / blockSize); b <= Math.floor(z1 / blockSize); b++) {
      const k = cellKey(a, b)
      if (!index.has(k)) index.set(k, [])
      index.get(k).push(value)
    }
  }
}
function segments(points, width, kind, loop = false) {
  const result = []
  let along = 0
  for (let i = 0; i < points.length - (loop ? 0 : 1); i++) {
    const [x, z] = points[i],
      [x2, z2] = points[(i + 1) % points.length]
    const length = Math.hypot(x2 - x, z2 - z)
    if (length < 0.001) continue
    result.push({
      x,
      z,
      x2,
      z2,
      dx: (x2 - x) / length,
      dz: (z2 - z) / length,
      length,
      along,
      r: width / 2,
      kind,
    })
    along += length
  }
  return { segments: result, length: along, points, width, kind }
}
export const streets = streetLines.map(([kind, width, points]) => segments(points, width, kind))
export const ringRoad = streets.find((p) => p.kind === 'drive')
const boulevard = streets.find((p) => p.kind === 'boulevard')
// Survey samples along this avenue are ordered south to north. Interpolate
// the actual paving centreline, including the changing curve on the span.
export function avenueZ(x) {
  const samples = boulevard.points
  let lo = 0,
    hi = samples.length - 1
  while (lo + 1 < hi) {
    const m = (lo + hi) >> 1
    if (samples[m][0] < x) hi = m
    else lo = m
  }
  const [a, b] = samples[lo],
    [c, d] = samples[hi]
  return b + (d - b) * Math.max(0, Math.min(1, (x - a) / (c - a)))
}
export const track = segments(trackPoints, 3.35, 'rail', true)
export const stations = stationMarks
  .map(([s, name]) => ({
    ...pointAt(track, s),
    s,
    name: name + '站',
    platformSide: name === '春笋' ? -1 : 1,
  }))
  .sort((a, b) => a.s - b.s)
export function pointAt(route, s) {
  const edges = route.segments
  let lo = 0,
    hi = edges.length
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (edges[mid].along <= s) lo = mid
    else hi = mid
  }
  const e = edges[lo],
    u = Math.max(0, Math.min(e.length, s - e.along))
  return { x: e.x + e.dx * u, z: e.z + e.dz * u, dx: e.dx, dz: e.dz }
}
export function trackPoint(s) {
  return pointAt(track, ((s % track.length) + track.length) % track.length)
}
// Stop at each of the eight platforms. The speed profile has continuous
// tangents at launch and braking; the cycle is a game animation.
const dwell = 11,
  ramp = 4,
  speed = 11.6
const sections = stations.map((station, i) => {
  const next = stations[(i + 1) % stations.length]
  const length = (track.length + next.s - station.s) % track.length
  return { s: station.s, length, travel: length / speed + ramp }
})
export const cycle = sections.reduce((sum, s) => sum + dwell + s.travel, 0)
export function tramDistance(time) {
  let t = ((time % cycle) + cycle) % cycle
  for (const part of sections) {
    if (t <= dwell) return part.s
    t -= dwell
    if (t < part.travel) {
      const left = part.travel - t
      if (t < ramp) return part.s + (speed * t * t) / (2 * ramp)
      if (left < ramp) return part.s + part.length - (speed * left * left) / (2 * ramp)
      return part.s + speed * (t - ramp / 2)
    }
    t -= part.travel
  }
  return sections[0].s
}
export function stationTime(name) {
  let t = 0
  for (const [i, stop] of stations.entries()) {
    if (stop.name === name) return t
    t += dwell + sections[i].travel
  }
  throw new RangeError('Unknown stop ' + name)
}
// The spring pavilion lies on the facade side of the track. Reverse
// the local frame without reversing the train or its distance markers.
export function platformFrame(stop) {
  const side = stop.platformSide
  return { ...stop, dx: side * stop.dx, dz: side * stop.dz }
}
export function platformPoint(p, along, offset) {
  return { x: p.x + p.dx * along - p.dz * offset, z: p.z + p.dz * along + p.dx * offset }
}
export const columnOffsets = [-10, -5, 0, 5, 10]
export function tramAt(time, offset = 0) {
  return trackPoint(tramDistance(time) + offset)
}

const roads = new Map(),
  rails = new Map()
for (const route of [...streets, track])
  for (const edge of route.segments) {
    const { x, z, x2, z2, r } = edge
    const pad = r + 15
    insert(
      route === track ? rails : roads,
      edge,
      Math.min(x, x2) - pad,
      Math.min(z, z2) - pad,
      Math.max(x, x2) + pad,
      Math.max(z, z2) + pad,
    )
  }
export function edgeDistance2(edge, x, z) {
  const a = x - edge.x,
    b = z - edge.z,
    s = Math.max(0, Math.min(edge.length, a * edge.dx + b * edge.dz))
  return (a - s * edge.dx) ** 2 + (b - s * edge.dz) ** 2
}
const empty = []
export function onCauseway(x, z, extra = 0) {
  for (const e of roads.get(keyAt(x, z)) || empty)
    if (e.kind === 'drive' && edgeDistance2(e, x, z) < (e.r + 1.35 + extra) ** 2) return true
  return false
}
export function onRoad(x, z, margin = 4) {
  const k = keyAt(x, z)
  for (const edge of roads.get(k) || empty)
    if (edgeDistance2(edge, x, z) < (edge.r + margin - 4) ** 2) return true
  return trackGap(x, z) < Math.max(2, margin - 0.4)
}
export function trackGap(x, z) {
  let best = 400
  for (const edge of rails.get(keyAt(x, z)) || empty) best = Math.min(best, edgeDistance2(edge, x, z))
  return Math.sqrt(best)
}

// The second crossing of the S bend is inland. Use axes normal and tangent
// to the tram so the opening follows its chord and both adjacent paths stay
// level. This is a game reconstruction of the visible crossing order.
import { streets, trackPoint } from './paths.js'

const s = 4044.35
const centre = trackPoint(s)
const before = trackPoint(s - 8)
const after = trackPoint(s + 8)
const length = Math.hypot(after.x - before.x, after.z - before.z)
const nx = (before.z - after.z) / length
const nz = (after.x - before.x) / length
export const northArch = {
  s,
  x: centre.x,
  z: centre.z,
  nx,
  nz,
  from: -52,
  to: 30,
  d: 22.4,
  rise: 5.2,
  radius: 6.6,
  clearance: 4.64,
  bend: true,
  name: '北侧跨线桥',
}
const { from, to, d, rise, radius, clearance } = northArch

export function northAlong(x, z) {
  return (x - centre.x) * nx + (z - centre.z) * nz
}

function transverse(x, z) {
  return (z - centre.z) * nx - (x - centre.x) * nz
}

// Interpolate the existing road in this frame. No second plan alignment.
const line = streets
  .find((road) => road.kind === 'boulevard')
  .points.map(([x, z]) => [northAlong(x, z), transverse(x, z)])
  .reverse()
function axis(u) {
  let a = 0,
    b = line.length - 1
  while (a + 1 < b) {
    const m = (a + b) >> 1
    if (line[m][0] <= u) a = m
    else b = m
  }
  return line[a][1] + ((line[b][1] - line[a][1]) * (u - line[a][0])) / (line[b][0] - line[a][0])
}

export function northPoint(u, side = 0) {
  const v = axis(u) + side
  return [centre.x + u * nx - v * nz, centre.z + u * nz + v * nx]
}

export function onNorthDeck(x, z, pad = 0) {
  if (Math.abs(x - centre.x) > 66 + pad || Math.abs(z - centre.z) > 66 + pad) return false
  const u = northAlong(x, z)
  return u >= from - pad && u <= to + pad && Math.abs(transverse(x, z) - axis(u)) <= d / 2 + pad
}

export function northOpening(x, z, pad = 0) {
  return Math.abs(northAlong(x, z)) < radius + pad && onNorthDeck(x, z, pad)
}

export function northSoffit(u) {
  return clearance * Math.sqrt(Math.max(0, 1 - (u / radius) ** 4))
}

// A constant grade between two parabolic vertical curves fits the short
// southeast approach. It reaches zero before the transverse footpath.
export function northHeight(u) {
  if (u <= from || u >= to) return 0
  if (u < -3) {
    const t = (u - from) / (-3 - from)
    return rise * t * t * (3 - 2 * t)
  }
  if (u <= 2.5) return rise
  const run = to - 2.5
  const blend = 3.5
  const slope = rise / (run - blend)
  const a = u - 2.5
  const b = to - u
  if (a < blend) return rise - (slope * a * a) / (2 * blend)
  if (b < blend) return (slope * b * b) / (2 * blend)
  return slope * (b - blend / 2)
}

export function northGrade(u) {
  return (northHeight(u + 0.05) - northHeight(u - 0.05)) * 10
}

// The side barriers share the walkable limits of the rendered steelwork.
export function northBarriers(add) {
  for (let u = from + 1; u < to - 1; u += 0.5) {
    for (const sign of [-1, 1]) {
      const side = sign * (d / 2 - 0.11)
      const ring = [
        northPoint(u, side - 0.105),
        northPoint(u, side + 0.105),
        northPoint(u + 0.5, side + 0.105),
        northPoint(u + 0.5, side - 0.105),
      ]
      add(ring, northHeight(u + 0.25) + 1.02, northSoffit(u + 0.25))
    }
  }
}

// Only the lake-side piers of the elevated gallery reach the ground.
// Keep the dimensions in game metres shared by rendering and collision.
import { buildings } from './footprints.js'

const block = buildings.find((b) => b.style === 'arcade')
const bays = 11,
  pitch = 7.2,
  firstZ = -730
const face = -99.55,
  core = block.x + block.w / 2
const centerZ = firstZ - (bays * pitch) / 2
const top = block.h - 1.22,
  deck = top * 0.574
const pier = pitch * 0.142,
  radius = (pitch - pier) / 2,
  spring = deck - 1.78 - radius
const inside = face - 1.22,
  midpoint = (core + inside) / 2
const lampOffset = 4.16,
  lampY = 5.68,
  segments = 24
export const arcade = {
  bays,
  pitch,
  face,
  core,
  centerZ,
  top,
  deck,
  pier,
  radius,
  spring,
  inside,
  midpoint,
  lampOffset,
  lampY,
  segments,
}
export const arcadePiers = Array.from({ length: bays + 1 }, (_, i) => ({
  x: face - 0.61,
  z: firstZ - i * pitch,
  w: 1.47,
  d: pier + 0.15,
  h: deck - 0.15,
}))
const edge = face + 0.39
export const arcadeRoof = {
  x: (core + edge) / 2,
  z: centerZ,
  w: edge - core,
  d: bays * pitch + 1.86,
  h: top + 0.084,
  underside: 5.1,
}

// The ground register keeps the original footprint. This outline gives
// the overhead map and inspection camera the additional upper volume.
export const arcadeOutline = [
  [core, centerZ + arcadeRoof.d / 2],
  [edge, centerZ + arcadeRoof.d / 2],
  [edge, centerZ - arcadeRoof.d / 2],
  [core, centerZ - arcadeRoof.d / 2],
]

// Broad longitudinal barrel over the train, followed by the much smaller
// openings perpendicular to it at the water's edge.
export function vaultHeight(x) {
  const u = (x - midpoint) / (inside - midpoint)
  return deck - 0.434 - u * u + 0.25 * u
}
export function arcadeSoffit(x, z) {
  const along = Math.abs(z - centerZ)
  if (x < core || x > edge || along > arcadeRoof.d / 2) return Infinity
  const off = Math.abs(along - pitch * Math.round(along / pitch))
  if (x > face + 0.145 || along > (bays * pitch) / 2 + 0.72) return deck - 0.23
  if (x >= inside - 0.07) {
    // The reveal projects under the arch on the track side.
    const inner = radius - (x <= inside + 0.06 ? 0.16 : 0.026)
    if (off >= inner || off >= radius - 0.085) return spring - 0.16
    return spring + Math.sqrt(inner * inner - off * off)
  }
  const dist = Math.abs(Math.abs(x - midpoint) - lampOffset)
  if (dist < 0.106 && off < 1.816) return lampY
  if (dist < 0.109 && off < 1.796) return lampY + 0.005
  if (dist < 0.142 && off < 1.856) return lampY + 0.06
  // The barrel is built from straight chords, below the analytic curve.
  return vaultHeight(x) - (off > pitch / 2 - 0.144 ? 0.154 : 0) - 1 / (segments * segments)
}

// Scene metres, with the same reconstructed centreline on the server and in the
// renderer. The 150 m main span stays centred on the lake. The abutments
// sit farther inland so the south approach can pass over the level tram.
import { avenueZ } from './paths.js'

export const rainbowBridge = {
  x: 43,
  z: avenueZ(43),
  w: 150,
  d: 24.8,
  rise: 7.2,
  name: '彩虹桥',
  bend: true,
}
// The bridge remains level above the lake and the tram. The outer ends
// descend around the two existing facades and flatten at the landings.
export const moonBridge = {
  x: 0,
  z: 0,
  w: 88,
  d: 11.6,
  rise: 5.6,
  name: '月亮桥',
  approaches: { from: -84, to: 84 },
}
export const moonPassages = [
  { from: -56, to: -40 },
  { from: 37, to: 56 },
]
export const slabDepth = 0.434

// Two circular arcs meet a common tangent, clearing the brick hall's
// corner. Coordinates are offsets along X, the same parameter as deckY.
const run = 43,
  shift = 45,
  slope = 1.72
const diagonal = Math.hypot(1, slope)
const radius = (slope * run - shift) / (2 * (diagonal - 1))
const cut = (radius * slope) / diagonal
export function moonZ(x) {
  if (Math.abs(x) <= 33) return 0
  if (x < 0) return -11.65 * ease((-x - 33) / run)
  const t = Math.max(0, Math.min(run, x - 33))
  const u = Math.min(t, run - t)
  const offset = u < cut ? radius - Math.sqrt(radius ** 2 - u ** 2) : shift / 2 + slope * (u - run / 2)
  return t < run / 2 ? -offset : offset - shift
}

// At-grade aprons meet the existing north lane and the diagonal south walk.
const { from: north, to: south } = moonBridge.approaches
export const moonAprons = [
  [
    [north, moonZ(north)],
    [-89, moonZ(north)],
    [-96, -18.3],
  ],
  [
    [south, moonZ(south)],
    [91, moonZ(south)],
    [101, -51.25],
  ],
]
export const apronWidth = 5.3
export function moonSoffit(x) {
  const pass = moonPassages[x < 0 ? 0 : 1]
  return x > pass.from && x < pass.to ? bridgeHeight(moonBridge, x) - slabDepth : 0
}
export function moonOpening(x, z, margin = 0) {
  const pass = moonPassages[x < 0 ? 0 : 1]
  return (
    x > pass.from - margin &&
    x < pass.to + margin &&
    Math.abs(z - moonZ(x)) <= moonBridge.d / 2 + margin * diagonal
  )
}

const approaches = { from: -56, to: 190 }
export const tramSpan = { from: 113.5, to: 140.5, height: 4.6 }
const shoulder = 5.35
export function deckBounds(b) {
  return b.approaches ?? (b.bend ? approaches : { from: b.x - b.w / 2, to: b.x + b.w / 2 })
}

function ease(t) {
  const u = Math.min(1, Math.max(0, t))
  return u * u * (3 - 2 * u)
}

export function bridgeHeight(b, x) {
  if (b === moonBridge) return b.rise * ease((82 - Math.abs(x)) / 37)
  if (b.landing) {
    // Keep the lateral footpath level before the first arch starts.
    const run = b.w / 2 - b.landing
    return b.rise * ease(1 - Math.abs(x - b.x) / run)
  }
  if (!b.bend) return b.rise * (1 - ((x - b.x) / (b.w * 0.5)) ** 2) ** 2
  if (x < -14) return shoulder * ease((x - approaches.from) / (-14 - approaches.from))
  if (x > 141) return shoulder * ease((approaches.to - x) / (approaches.to - 141))
  const cap = Math.max(0, 1 - ((x - b.x) / 45) ** 2)
  return shoulder + (b.rise - shoulder) * cap * cap
}

// Wide haunches leave room for a carriage's trailing corner as the tram
// turns under the west edge. The upper pavement is continuous above it.
export function tramSoffit(x) {
  const { from, to, height } = tramSpan
  const t = (2 * x - from - to) / (to - from)
  return height * Math.sqrt(Math.max(0, 1 - t ** 12))
}

export function tramOpening(x, z, margin = 0) {
  return (
    x >= tramSpan.from - margin &&
    x <= tramSpan.to + margin &&
    Math.abs(z - avenueZ(x)) <= rainbowBridge.d / 2 + margin
  )
}

import { northAlong, northHeight, onNorthDeck } from './north-arch.js'
import { lagoons, gangways, wharfStart, wharf } from './districts.js'
import { trackGap, avenueZ, onCauseway, ringRoad, pointAt, insert, keyAt } from './paths.js'
import { moonBridge, moonZ, rainbowBridge, bridgeHeight, deckBounds } from './viaduct.js'
export { bridgeHeight, deckBounds, tramOpening, tramSoffit, tramSpan } from './viaduct.js'

// Several coves and canals intersect a single transect. Pre-index edges by
// metre but retain the exact linear crossing, including the small islands.
export const shores = lagoons.flat()
const byRow = new Map(),
  nearBank = new Map()
for (const ring of shores)
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i],
      [u, v] = ring[(i + 1) % ring.length]
    const dx = u - x,
      dz = v - z
    insert(
      nearBank,
      { x, z, dx, dz, length2: dx * dx + dz * dz || 1 },
      Math.min(x, u) - 16,
      Math.min(z, v) - 16,
      Math.max(x, u) + 16,
      Math.max(z, v) + 16,
    )
    if (z === v) continue
    const edge = { x, z, lo: Math.min(z, v), hi: Math.max(z, v), slope: (u - x) / (v - z) }
    for (let j = Math.floor(edge.lo); j < edge.hi; j++) {
      if (!byRow.has(j)) byRow.set(j, [])
      byRow.get(j).push(edge)
    }
  }
const empty = []
export function isLake(x, z) {
  let wet = false
  for (const e of byRow.get(Math.floor(z)) || empty)
    if (z >= e.lo && z < e.hi && x < e.x + (z - e.z) * e.slope) wet = !wet
  return wet
}
export function bankCrossings(z) {
  const hits = []
  for (const e of byRow.get(Math.floor(z)) || empty)
    if (z >= e.lo && z < e.hi) hits.push(e.x + (z - e.z) * e.slope)
  return hits.sort((a, b) => a - b)
}
export function banksAt(z) {
  const hits = bankCrossings(z)
  return hits.length ? [hits[0], hits.at(-1)] : [0, 0]
}
// Include shorelines parallel to a transect, particularly the two narrow
// canals. Only distances within the 16 m verge are needed for planting.
export function bankDistance(x, z) {
  let d2 = Infinity
  for (const edge of nearBank.get(keyAt(x, z)) || empty) {
    const a = x - edge.x,
      b = z - edge.z
    const t = Math.min(1, Math.max(0, (edge.dx * a + edge.dz * b) / edge.length2))
    d2 = Math.min(d2, (edge.dx * t - a) ** 2 + (edge.dz * t - b) ** 2)
  }
  return d2 <= 256 ? Math.sqrt(d2) : Infinity
}
export const lakeMin = Math.min(...byRow.keys()),
  lakeMax = Math.max(...byRow.keys())
export const bridges = [
  moonBridge,
  rainbowBridge,
  { x: 119, z: -557.5, w: 90, d: 11.8, rise: 5.4, landing: 6, name: '连拱桥' },
]
export const bridgeZ = (bridge, x) => (bridge === moonBridge ? moonZ(x) : bridge.bend ? avenueZ(x) : bridge.z)
export function bridgeAt(x, z) {
  for (const b of bridges) {
    const { from, to } = deckBounds(b)
    if (x >= from && x <= to && Math.abs(z - bridgeZ(b, x)) <= b.d / 2) return b
  }
}
export function deckY(x, z) {
  if (onNorthDeck(x, z)) return northHeight(northAlong(x, z))
  const b = bridgeAt(x, z)
  return b ? bridgeHeight(b, x) : 0
}
export const islandBanks = wharf.map(([left, right], i) => ({ z: i + wharfStart, left, right }))
export const islandBridges = gangways.map(([x, z, w, d]) => ({ x, z, w, d }))
export const boardwalks = [
  { x: 100, z: 548.8, w: 74, d: 5.8 },
  { x: 22, z: 766, w: 60, d: 5.8 },
  { x: 182, z: 348, w: 5.8, d: 42 },
  { x: 273, z: -787, w: 6, d: 36 },
  { x: -113, z: -550, w: 68, d: 6 },
]
// The five small canal crossings are part of the road. Use the same
// shoulders and curved centreline for the strip mesh and the physics.
export const roadBridges = []
let start = null
for (let s = 0; s <= ringRoad.length; s++) {
  const { x, z } = pointAt(ringRoad, s)
  if (isLake(x, z)) {
    if (start === null) start = s
  } else if (start !== null) {
    roadBridges.push({ from: start - 6, to: s + 6, halfWidth: ringRoad.width / 2 + 1.35 })
    start = null
  }
}
export function isIsland(x, z) {
  const pos = z - wharfStart
  if (pos < 0 || pos > wharf.length - 1) return false
  const a = Math.min(Math.floor(pos), wharf.length - 2),
    t = pos - a
  return x >= wharf[a][0] * (1 - t) + wharf[a + 1][0] * t && x <= wharf[a][1] * (1 - t) + wharf[a + 1][1] * t
}
const walks = [...islandBridges, ...boardwalks]
export function isWater(x, z) {
  return (
    isLake(x, z) &&
    !isIsland(x, z) &&
    !bridgeAt(x, z) &&
    !onCauseway(x, z) &&
    !walks.some((b) => Math.abs(z - b.z) <= b.d / 2 && Math.abs(x - b.x) <= b.w / 2) &&
    trackGap(x, z) > 1.95
  )
}

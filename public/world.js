import {
  northAlong,
  northArch,
  northBarriers,
  northHeight,
  northOpening,
  northSoffit,
  onNorthDeck,
} from './north-arch.js'
import {
  bridges,
  bridgeZ,
  bridgeHeight,
  deckY,
  deckBounds,
  tramOpening,
  tramSoffit,
  tramSpan,
  isLake,
  isWater,
  islandBridges,
  boardwalks,
  bankDistance,
} from './lake.js'
import {
  LIMIT,
  MIN_Z,
  MAX_Z,
  blockSize,
  insert,
  keyAt,
  cellKey,
  streets,
  stations,
  platformPoint,
  platformFrame,
  columnOffsets,
  pointAt,
  onRoad,
  trackGap,
} from './paths.js'
import { apronWidth, moonAprons, moonBridge, moonOpening, moonSoffit } from './viaduct.js'
import { terrainAt, buildingLevel, terrainLimit } from './terrain.js'
import { cascadeSites, cascadeTrees } from './cascade-site.js'
import { buildings, touches, contains, bounds } from './footprints.js'
import { groveSites, blocksLandmarkView } from './grove-sites.js'
import { quayTrees } from './quay-trees.js'
import { borderBeds, squareLevel } from './forecourt.js'
import { isletSites, isletGarden } from './islet-site.js'
import { onSlopeBand } from './east-site.js'
import { arcadePiers, arcadeRoof } from './arcade-site.js'
import { arcadeHeadroom, arcadeLimit } from './arcade-clearance.js'
import { campusEdge } from './districts.js'
export { isLake, isWater, buildings, LIMIT, MIN_Z, MAX_Z, onRoad }
export const BODY_RADIUS = 0.46
const BODY_HEIGHT = 1.91
export const pavementY = (x, z) => deckY(x, z) + squareLevel(x, z, terrainAt(x, z))
// By default return the vehicle and map surface. A walking actor also
// supplies its current foot height so it can stay below the viaduct.
export function groundY(x, z, feet = Infinity) {
  if (feet < 4 && northOpening(x, z) && feet < northSoffit(northAlong(x, z))) return 0
  if (feet < 4 && tramOpening(x, z) && feet < tramSoffit(x)) return 0
  if (feet < 4 && moonOpening(x, z) && feet < moonSoffit(x)) return 0
  return isWater(x, z) ? -1.25 : pavementY(x, z)
}
export const places = [
  [-230, -815, 'A 山顶聚落'],
  [178, -981, 'B 水镇'],
  [259, -510, 'C 经典轴线'],
  [213, 26, 'D 城市大学院落'],
  [254, 598, 'E 森林小镇'],
  [-176, 584, 'F 广场小镇'],
  [-187, -82, 'G 城市街区'],
  [-7, -491, 'H 经典轴线'],
  [-46, 237, '练秋湖'],
  [79, -743, '水镇湾'],
  ...bridges.map((b) => [b.x, b.z, b.name]),
]
export function placeAt(x, z) {
  let dist = 64,
    best = ''
  for (const s of stations) {
    const d = Math.hypot(x - s.x, z - s.z)
    if (d < dist) {
      best = s.name
      dist = d
    }
  }
  return (
    best ||
    places.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? b : a))[2]
  )
}
export const obstacles = []
const cells = new Map(),
  empty = []
function add(o) {
  o.base ??= terrainAt(o.x, o.z)
  o.top = o.base + o.h
  insert(cells, o, o.x - o.w * 0.5, o.z - o.d * 0.5, o.x + o.w * 0.5, o.z + o.d * 0.5)
  obstacles.push(o)
}
function box(x, z, w, d, h, kind, angle = 0) {
  add({ x, z, w, d, h, kind, angle })
}
for (const { ring, h } of cascadeSites) add({ ...bounds(ring), ring, h, kind: 'pond' })
for (const [x, z] of cascadeTrees) box(x, z, 0.46, 0.46, 4.5, 'tree')
for (const tree of quayTrees) add({ ...tree, kind: 'tree' })
// Insert the new hillside halls after scattering. Otherwise one rejected
// sample would change the seeded trees and furniture all across the lake.
const parkHalls = []
for (const b of buildings) {
  const body = { ...b.extent, base: buildingLevel(b), h: b.h, kind: 'building', ring: b.ring }
  if (b.style === 'parkHall') parkHalls.push(body)
  else add(body)
}
const approachRails = []
for (const b of bridges) {
  const { from, to } = deckBounds(b)
  const inset = b.landing ?? 5
  for (let x = from + inset + 0.5; x < to - inset; x++) {
    for (const side of [-1, 1]) {
      if (b.bend || b === moonBridge) {
        const sideZ = (n) => bridgeZ(b, n) + side * (b.d / 2 - 0.11)
        const left = sideZ(x - 0.5),
          right = sideZ(x + 0.5)
        const ring = [
          [x - 0.5, left - 0.1],
          [x - 0.5, left + 0.1],
          [x + 0.5, right + 0.1],
          [x + 0.5, right - 0.1],
        ]
        const rail = {
          x,
          z: (left + right) / 2,
          w: 1,
          d: Math.abs(right - left) + 0.2,
          ring,
          h: 0.95 + bridgeHeight(b, x),
          underside: b === moonBridge ? moonSoffit(x) : tramSoffit(x),
          kind: 'railing',
        }
        if (b === moonBridge && Math.abs(x) >= b.w / 2 - 5) approachRails.push(rail)
        else add(rail)
      } else box(x, b.z + side * (b.d / 2 - 0.11), 1, 0.19, 0.95 + bridgeHeight(b, x), 'railing')
    }
  }
}
northBarriers((ring, h, underside) => {
  add({ ...bounds(ring), base: 0, h, underside, ring, kind: 'railing' })
})
export function overlaps(o, x, z, r) {
  return (
    Math.abs(o.x - x) < o.w / 2 + r &&
    Math.abs(o.z - z) < o.d / 2 + r &&
    (!o.ring || touches(o.ring, x, z, r))
  )
}
// Use the same clearance for horizontal movement and the top of a jump.
export function footCeiling(x, z, y, r = BODY_RADIUS) {
  if (y >= 3.45) return Infinity
  if (overlaps(arcadeRoof, x, z, r)) return arcadeHeadroom(x, z, r) - BODY_HEIGHT
  if (northOpening(x, z, r)) return northSoffit(Math.abs(northAlong(x, z)) + r) - BODY_HEIGHT
  if (moonOpening(x, z, r)) return Math.min(moonSoffit(x - r), moonSoffit(x + r)) - BODY_HEIGHT
  if (!tramOpening(x, z, r)) return Infinity
  return Math.min(tramSoffit(x - r), tramSoffit(x + r)) - BODY_HEIGHT
}
function blocked(x, z, r, y, lower = false) {
  if (lower && Math.max(0, y) > footCeiling(x, z, y, r)) return true
  const first = Math.floor((x - r) / blockSize),
    last = Math.floor((x + r) / blockSize)
  const lo = Math.floor((z - r) / blockSize),
    hi = Math.floor((z + r) / blockSize)
  for (let i = first; i <= last; i++)
    for (let j = lo; j <= hi; j++) {
      for (const o of cells.get(cellKey(i, j)) || empty)
        if (o.top > y && !(lower && o.underside > y + BODY_HEIGHT) && overlaps(o, x, z, r)) return true
    }
  return false
}
// The campus is a convex polygon, including its diagonal east edge. Distances
// are measured along the inward normal so even a glancing approach fits.
const boundary = campusEdge.map(([x, z], i) => {
  const [u, v] = campusEdge[(i + 1) % campusEdge.length]
  const k = 1 / Math.hypot(u - x, v - z)
  return { x, z, nx: (v - z) * k, nz: (x - u) * k }
})
export function inside(x, z, r = 0) {
  if (Math.abs(x) > LIMIT - r || z < MIN_Z + r || z > MAX_Z - r) return false
  for (const edge of boundary) if ((x - edge.x) * edge.nx + (z - edge.z) * edge.nz < r - 1e-7) return false
  return true
}
export function propHeight(x, z, y, r, floor) {
  for (let a = Math.floor((x - r) / blockSize); a <= Math.floor((x + r) / blockSize); a++) {
    for (let b = Math.floor((z - r) / blockSize); b <= Math.floor((z + r) / blockSize); b++) {
      for (const o of cells.get(cellKey(a, b)) || empty)
        if (y >= o.top - 0.001 && o.top > floor && overlaps(o, x, z, r)) floor = o.top
    }
  }
  return floor
}
export function free(x, z, r = BODY_RADIUS, feet) {
  return inside(x, z, r) && !blocked(x, z, r, feet ?? 0, feet != null)
}
export function move(p, dx, dz, lower = true) {
  const r = BODY_RADIUS
  const x = p.x + dx,
    z = p.z + dz
  // A glide must leave the gallery roof clear. On foot the bays are open.
  const canMove = (u, v) =>
    inside(u, v, r) && (lower || !overlaps(arcadeRoof, u, v, r)) && !blocked(u, v, r, p.y ?? 0, lower)
  if (canMove(x, p.z)) p.x = x
  if (canMove(p.x, z)) p.z = z
}
function polygonEntry(ring, x, z, dx, dz, low, high) {
  if (contains(ring, x + dx * low, z + dz * low)) return low
  let distance = Infinity
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[j],
      [c, d] = ring[i],
      u = c - a,
      v = d - b
    const det = dx * v - dz * u
    if (Math.abs(det) < 1e-10) continue
    const t = ((a - x) * v - (b - z) * u) / det
    if (t < low || t > high || t > distance) continue
    const f = ((a - x) * dz - (b - z) * dx) / det
    if (f >= 0 && f <= 1) distance = t
  }
  return distance
}
const traceSpans = [...bridges, northArch]
export function trace(x, y, z, dx, dy, dz, maxDist, edgeTolerance = 0) {
  let dist = maxDist
  const ix = 1 / (dx || 1e-12),
    iy = 1 / (dy || 1e-12),
    iz = 1 / (dz || 1e-12)
  const clipCell = (a, b, c, d) => {
    for (const o of cells.get(keyAt(a, b)) || empty) {
      const u = (o.x - o.w / 2 - x) * ix,
        v = (o.x + o.w / 2 - x) * ix
      if (Math.min(u, v) > dist || Math.max(u, v) < 0) continue
      const t = (o.z - o.d / 2 - z) * iz,
        f = (o.z + o.d / 2 - z) * iz
      const bot = ((o.underside || -1) - y) * iy,
        top = (o.top - y) * iy
      const lo = Math.max(c, 0, Math.min(u, v), Math.min(t, f), Math.min(bot, top))
      const hi = Math.min(d, dist, Math.max(u, v), Math.max(t, f), Math.max(bot, top))
      if (lo > hi) continue
      const hit = o.ring
        ? polygonEntry(o.ring, x, z, dx, dz, Math.max(0, lo - edgeTolerance), hi + edgeTolerance)
        : lo
      dist = Math.min(dist, hit)
    }
  }
  // March only the grid cells traversed by this segment. Full-campus scans
  // would multiply the cost of every camera and navigation update.
  const stepX = Math.abs(ix * blockSize),
    stepZ = Math.abs(iz * blockSize)
  let nextX = ((Math.floor(x / blockSize) + (dx >= 0 ? 1 : 0)) * blockSize - x) * ix
  let nextZ = ((Math.floor(z / blockSize) + (dz >= 0 ? 1 : 0)) * blockSize - z) * iz
  for (let from = 0; from < dist; ) {
    const to = Math.min(dist, nextX, nextZ),
      mid = (from + to) * 0.5
    if (to > from) clipCell(x + mid * dx, z + mid * dz, from, to)
    if (to === nextX) nextX += stepX
    if (to === nextZ) nextZ += stepZ
    from = to
  }
  for (const bridge of traceSpans) {
    const north = bridge === northArch
    const { from, to } = north ? { from: bridge.x - 66, to: bridge.x + 66 } : deckBounds(bridge)
    const a = (from - x) * ix,
      b = (to - x) * ix
    const reach = north
      ? 66
      : bridge.d / 2 +
        Math.max(Math.abs(bridgeZ(bridge, from) - bridge.z), Math.abs(bridgeZ(bridge, to) - bridge.z))
    const c = (bridge.z - reach - z) * iz,
      d = (bridge.z + reach - z) * iz
    const enter = Math.max(0, Math.min(a, b), Math.min(c, d))
    const exit = Math.min(dist, Math.max(a, b), Math.max(c, d))
    if (enter > exit || Math.min(y + dy * enter, y + dy * exit) > bridge.rise) continue
    const at = (t) => {
      const px = x + t * dx
      if (north) {
        const pz = z + t * dz
        if (!onNorthDeck(px, pz)) return Infinity
        const u = northAlong(px, pz)
        const py = y + dy * t
        const under = northSoffit(u)
        return Math.max(py - northHeight(u), under > 0 ? under - py : -Infinity)
      }
      if (Math.abs(z + t * dz - bridgeZ(bridge, px)) > bridge.d / 2) return Infinity
      const py = y + dy * t
      if (bridge.bend && px > tramSpan.from && px < tramSpan.to)
        return Math.max(py - bridgeHeight(bridge, px), tramSoffit(px) - py)
      if (bridge === moonBridge) {
        const underside = moonSoffit(px)
        if (underside) return Math.max(py - bridgeHeight(bridge, px), underside - py)
      }
      return py - bridgeHeight(bridge, px)
    }
    let last = enter
    if (at(enter) <= 0) {
      dist = enter
      continue
    }
    // A thin, open span must not be skipped by a steep camera ray.
    const stride = bridge === moonBridge ? 0.25 : bridge.bend && Math.abs(dy) > 0.48 ? 0.35 : 1
    for (let t = enter; t < exit; ) {
      t = Math.min(exit, t + stride)
      if (at(t) <= 0) {
        for (let k = 0; k < 7; k++) {
          const mid = (last + t) / 2
          if (at(mid) > 0) last = mid
          else t = mid
        }
        dist = t
        break
      }
      last = t
    }
  }
  if (dy < 0 && y >= 0 && y + dy * dist < 0) {
    const t = -y / dy
    dist = isWater(x + dx * t, z + dz * t) ? Math.min(dist, (-0.75 - y) / dy) : t
  }
  dist = arcadeLimit(x, y, z, dx, dy, dz, dist)
  return terrainLimit(x, y, z, dx, dy, dz, dist)
}
let seed = 21007
const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
function clear(x, z, r) {
  if (!free(x, z, r) || isWater(x, z) || trackGap(x, z) < r + 2) return false
  for (const [a, b] of [
    [r, 0],
    [-r, 0],
    [0, r],
    [0, -r],
  ])
    if (isWater(x + a, z + b)) return false
  return true
}
function closest(x, z, r, filter = () => true) {
  for (let radius = 0; radius < 150; radius += 2) {
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16,
        px = Math.round(x + Math.cos(a) * radius),
        pz = Math.round(z + Math.sin(a) * radius)
      if (clear(px, pz, r) && filter(px, pz)) return { x: px, z: pz }
    }
  }
  throw Error('No clear site near ' + x + ',' + z)
}
export const carPoints = [
  [30, 181, -0.8],
  [-194, -85, 0],
  [282, 500, Math.PI / 2],
  [102, -566, Math.PI / 2],
  [181, -335, Math.PI / 2],
  [201, -995, -0.45],
  [-320, -818, 0],
  [-221, 660, 0],
].map(([x, z, yaw]) => ({
  ...closest(
    x,
    z,
    3.55,
    (a, b) =>
      !isLake(a, b) &&
      !onNorthDeck(a, b, 4) &&
      !bridges.some(
        (o) =>
          a > deckBounds(o).from - 5 && a < deckBounds(o).to + 5 && Math.abs(bridgeZ(o, a) - b) < o.d / 2 + 3,
      ) &&
      onRoad(a, b, 5) &&
      clear(a + 5 * Math.sin(yaw), b - 5 * Math.cos(yaw), 3),
  ),
  yaw,
}))
const awayFrom = (points, x, z, r) => points.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > r ** 2)
export const spawnPoints = [
  [9, 166],
  [52, 61],
  [-66, 64],
  [-50, 6],
  [53, -3],
  [-148, 155],
  [128, 210],
  [-164, -100],
  [79, -200],
  [-76, -439],
  [164, -548],
  [177, -359],
  [254, 501],
  [-277, -805],
  [206, -958],
  [-225, 532],
].map(([x, z]) => closest(x, z, 2.4, (a, b) => awayFrom(carPoints, a, b, 7) && deckY(a, b) === 0))
export const signs = places.slice(0, 8).map(([x, z, name]) => {
  const p = closest(
    x,
    z,
    2,
    (a, b) => !isLake(a, b) && !onRoad(a, b, 6) && awayFrom([...spawnPoints, ...carPoints], a, b, 6),
  )
  box(p.x, p.z, 0.3, 0.3, 3.8, 'sign')
  return [p.x, p.z, name[0], Math.atan2(-p.x, -p.z)]
})
const platforms = stations.map(platformFrame)
function site(x, z, r) {
  if (
    isLake(x, z) ||
    !clear(x, z, r) ||
    onRoad(x, z, 4.7 + r) ||
    !awayFrom(carPoints, x, z, r + 4) ||
    !awayFrom(spawnPoints, x, z, r + 3)
  )
    return false
  if (
    bridges.some(
      (b) =>
        b.bend &&
        x > deckBounds(b).from - r &&
        x < deckBounds(b).to + r &&
        Math.abs(z - bridgeZ(b, x)) < b.d / 2 + r + 0.7,
    )
  )
    return false
  if (z > 600 && x > 65 && cascadeSites.some((o) => touches(o.ring, x, z, r + 1.2))) return false
  for (const p of platforms) {
    const a = x - p.x,
      b = z - p.z
    if (
      Math.abs(a * p.dx + b * p.dz) < (p.platformSide === -1 ? 18 : 14) + r &&
      Math.abs(b * p.dx - a * p.dz - 3.3) < 2 + r
    )
      return false
  }
  return ![...islandBridges, ...boardwalks].some(
    (b) => Math.abs(b.x - x) < b.w / 2 + r && Math.abs(b.z - z) < b.d / 2 + r,
  )
}
for (const path of streets) {
  for (let s = 9; s < path.length; s += path.kind === 'drive' ? 23 : 19) {
    const p = pointAt(path, s)
    const side = rand() > 0.5 ? 1 : -1
    const gap = side * (path.width / 2 + 2.7)
    const x = p.x + p.dz * gap,
      z = p.z - p.dx * gap
    if (site(x, z, 1.1)) box(x, z, 0.23, 0.23, 4, 'lamp', Math.atan2(p.dx * side, -p.dz * side))
    if (rand() < 0.55 && site(x + gap * p.dz, z - gap * p.dx, 3.2))
      box(x + gap * p.dz, z - gap * p.dx, 0.58, 0.58, 5, 'tree')
  }
}
for (const p of platforms)
  for (const offset of columnOffsets) {
    const { x, z } = platformPoint(p, offset, 4.36)
    box(x, z, 0.23, 0.23, 3.72, 'pillar')
  }
for (const [count, kind, w, d, h] of [
  [125, 'crate', 1.5, 1.5, 1.5],
  [52, 'wall', 5, 0.55, 1.65],
  [116, 'hedge', 5.5, 1.5, 1.35],
  [140, 'planter', 2.7, 1.45, 0.9],
  [67, 'bench', 2.25, 0.74, 0.91],
  [1050, 'tree', 0.56, 0.56, 4.5],
]) {
  for (let j = 0, k = 0; j < count && k < 12000; k++) {
    const near = k % 3 === 0
    const x = Math.round((rand() - 0.5) * (near ? 420 : LIMIT * 2 - 10))
    const z = Math.round(near ? rand() * 680 - 350 : MIN_Z + rand() * (MAX_Z - MIN_Z))
    const r = kind === 'tree' ? 3.8 : Math.max(w, d) / 2 + 0.63
    if (!site(x, z, r) || (Math.abs(x) < 16 && z >= -75 && z <= 195)) continue
    if (rand() > 0.5) box(x, z, w, d, h, kind)
    else box(x, z, d, w, h, kind)
    j++
  }
}
// Place the approaches after scattered props. Filter their footprints
// after sampling so the local reroute does not regenerate distant props.
for (const rail of approachRails) add(rail)
export const lootPoints = []
for (const p of spawnPoints) {
  const loc = closest(
    p.x + 3,
    p.z - 3,
    1,
    (x, z) => !isLake(x, z) && awayFrom(carPoints, x, z, 4) && awayFrom(spawnPoints, x, z, 3),
  )
  lootPoints.push(loc)
}
for (let k = 0; k < 7000 && lootPoints.length < 408; k++) {
  const path = streets[(rand() * streets.length) | 0]
  const p = pointAt(path, rand() * path.length)
  const x = Math.round(p.x + rand() * 10 - 5),
    z = Math.round(p.z + rand() * 10 - 5)
  if (
    !isLake(x, z) &&
    clear(x, z, 1.1) &&
    awayFrom(carPoints, x, z, 5) &&
    awayFrom(lootPoints, x, z, 16) &&
    awayFrom(spawnPoints, x, z, 4)
  )
    lootPoints.push({ x, z })
}
for (const tree of groveSites(obstacles, site)) {
  if (awayFrom(lootPoints, tree.x, tree.z, 3)) add(tree)
}

// Preserve the seeded site sequence when a landmark's view changes. Trees
// take part in placement first. Then rebuild the static grid from exactly
// the objects that remain in the scene.
{
  const retained = obstacles.filter((o) => {
    if (['tree', 'hedge', 'wall', 'bench', 'lamp', 'planter', 'crate'].includes(o.kind)) {
      const clearance = Math.hypot(o.w, o.d) / 2 + (o.kind === 'tree' ? 3.4 : 0.9)
      if (parkHalls.some((b) => overlaps(b, o.x, o.z, clearance))) return false
      if (
        (o.kind === 'tree' || o.kind === 'lamp') &&
        onSlopeBand(o.x, o.z, o.kind === 'tree' ? 2.5 : o.w / 2)
      )
        return false
    }
    // Keep the bevelled corners clear for turning. Apply the same margin to
    // individual trees and groves, after seeded placement is complete.
    if (
      o.kind === 'tree' &&
      (blocksLandmarkView(o.x, o.z) ||
        overlaps(arcadeRoof, o.x, o.z, 3.5) ||
        campusEdge.some(([x, z]) => (x - o.x) ** 2 + (z - o.z) ** 2 < 11 ** 2))
    )
      return false
    if (
      !isLake(o.x, o.z) &&
      ['tree', 'lamp', 'crate', 'wall', 'planter', 'hedge', 'bench'].includes(o.kind)
    ) {
      // Keep the walking space just beyond the tram arch clear of street furniture.
      if (onNorthDeck(o.x, o.z, 1.2 + Math.hypot(o.w, o.d) / 2)) return false
      if (tramOpening(o.x, o.z, 2.5 + Math.hypot(o.w, o.d) / 2)) return false
      if (Math.abs(o.x) < 110 && Math.abs(o.z) < 65) {
        const r = Math.hypot(o.w, o.d) / 2 + (o.kind === 'tree' ? 3 : 0.8)
        if (
          Math.abs(o.x) < moonBridge.approaches.to + r &&
          Math.abs(o.z - bridgeZ(moonBridge, o.x)) < moonBridge.d / 2 + r * 2
        )
          return false
        if (moonAprons.some((p) => touches(p, o.x, o.z, apronWidth / 2 + r))) return false
      }
      const gap = bankDistance(o.x, o.z)
      if (gap > 1.62 && gap < 5.58) return false
    }
    return (
      !isletGarden(o.x, o.z, Math.max(o.w, o.d) / 2) ||
      !['tree', 'hedge', 'wall', 'bench', 'lamp', 'planter', 'crate'].includes(o.kind)
    )
  })
  cells.clear()
  obstacles.length = 0
  for (const o of retained) add(o)
  for (const hall of parkHalls) add(hall)
  for (const pier of arcadePiers) add({ ...pier, kind: 'arcadePier' })
  for (const { ring } of borderBeds) add({ ...bounds(ring), ring, h: 0.7, kind: 'flowerBed' })
  for (const { ring, h } of isletSites) add({ ...bounds(ring), ring, h, kind: 'islet' })
}

// These four kerbside bays were checked against the finished landscape.
// Adding them after scattering leaves the original vehicle, tree and
// pickup sequence untouched. The index is the vehicle ID on both peers.
carPoints.push(
  { x: -80.2, z: 58.2, yaw: Math.PI / 4 }, // 月亮桥
  { x: -152.6, z: -434.9, yaw: 1.8801 }, // 中央大道
  { x: 57.9, z: 561.5, yaw: -2.443 }, // 森林小镇
  { x: 239.2, z: -874.4, yaw: 3.0529 }, // 水镇
)

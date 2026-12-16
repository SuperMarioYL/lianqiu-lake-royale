import * as T from 'three'
import { boardwalks, bridgeAt, isLake, roadBridges } from './lake.js'
import { track, trackPoint, trackGap, ringRoad, pointAt, stations, onCauseway } from './paths.js'
import { Kit, Skin, at, frameAt } from './shore-parts.js'

const sides = [-1, 1]
const cream = 0xe5dfd1,
  white = 0xedece4,
  umber = 0x835e42,
  bronze = 0xa07343
const ash = 0x9b998e,
  iron = 0x36474a,
  zinc = 0x758485,
  teak = 0x9f7350
const structure = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  roughness: 0.65,
  metalness: 0.13,
})
const railSteel = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  roughness: 0.31,
  metalness: 0.61,
})
const bolt = new T.CylinderGeometry(0.5, 0.5, 1, 6)

function rails(scene, details) {
  const rail = new Skin()
  const nodes = track.segments.map((e) => frameAt(trackPoint, e.along, 0.4))
  nodes.push(nodes[0])
  for (const side of sides) {
    const z = 0.84 * side
    rail.profile(nodes, [
      [z - 0.032, 0.094, 0xd1d2cf],
      [z + 0.032, 0.094],
    ])
  }
  rail.finish(scene, '湖环线 · 轨顶', railSteel, false)
  for (let i = 0; i < nodes.length - 1; ) {
    const first = i
    while (i + 1 < nodes.length && nodes[i].s - nodes[first].s < 190) i++
    const part = nodes.slice(first, i + 1)
    const steel = new Skin()
    for (const side of sides) {
      // Foot, rolled web, oxidised shoulder and the bright contact surface.
      const z = 0.84 * side
      steel.profile(part, [
        [z - 0.093, -0.002, 0x463e36],
        [z - 0.093, 0.02, 0x735747],
        [z - 0.016, 0.032, 0x694938],
        [z - 0.016, 0.064, 0x3a3631],
        [z - 0.041, 0.068, 0x806a52],
        [z - 0.041, 0.086, 0xaba8a1],
        [z - 0.032, 0.094],
      ])
      steel.profile(part, [
        [z + 0.032, 0.094, 0x9d9e96],
        [z + 0.041, 0.086, 0x836648],
        [z + 0.041, 0.068, 0x383633],
        [z + 0.016, 0.064, 0x664739],
        [z + 0.016, 0.032, 0x715648],
        [z + 0.093, 0.02, 0x4b4034],
        [z + 0.093, -0.002],
      ])
    }
    const group = new T.Group()
    steel.finish(group, '湖环线 · 轧钢双轨', railSteel, false)
    scene.add(group)
    details.add(group, 138)
  }

  // Most sleepers are buried under turf. The two chairs and their bolt
  // heads remain exposed. Only request the nearest sections at play height.
  const count = Math.round(track.length / 1.18)
  for (let first = 0; first < count; first += 80) {
    const kit = new Kit('湖环线 · 钢轨扣件')
    for (let i = first; i < Math.min(count, first + 80); i++) {
      const p = frameAt(trackPoint, (i * track.length) / count, 1.1)
      const yaw = Math.atan2(-p.dz, p.dx)
      if (isLake(p.x, p.z)) kit.box(0x817b6a, p.x, -0.012, p.z, 0.186, 0.054, 2.55, 0, yaw)
      for (const side of sides) {
        const base = at(p, 0.84 * side, 0.013)
        kit.box(0x484336, base.x, base.y, base.z, 0.156, 0.024, 0.315, 0, yaw)
        for (const direction of sides) {
          const q = at(p, 0.84 * side + 0.119 * direction, 0.04)
          kit.piece('bolt', 0x927b5d, q.x, q.y, q.z, 0.049, 0.034, 0.049, 0, yaw)
        }
      }
    }
    details.add(
      kit.finish(scene, { box: { castShadow: false }, bolt: { geometry: bolt, castShadow: false } }),
      58,
    )
  }
}

// Chainage zero lies halfway across a curved bridge. Start at a dry stop
// so the span stays continuous, and extend both abutments onto land.
function railCrossings() {
  const spans = []
  const origin = stations[0].s
  let start
  for (let s = origin; s <= origin + track.length; s += 0.5) {
    const p = trackPoint(s)
    if (isLake(p.x, p.z)) start ??= s
    else if (start != null) {
      spans.push({ from: start - 2, to: s + 2 })
      start = undefined
    }
  }
  return spans
}

function place(kit, p, offset, y, w, h, d, color, kind = 'box') {
  const q = at(p, offset, y)
  kit.piece(kind, color, q.x, q.y, q.z, w, h, d, 0, Math.atan2(-p.dz, p.dx))
}

// The waterline is only 75 cm below the path. Build shallow segmental
// arches between the piers and leave the visible opening below each one.
function girders(kit, path, r, wood, railway) {
  const bays = Math.ceil((path.at(-1).s - path[0].s) / (wood ? 5 : 8))
  const girder = wood ? umber : railway ? iron : ash
  for (let i = 0; i <= bays; i++) {
    const u = Math.round(((path.length - 1) * i) / bays),
      p = path[u]
    place(kit, p, 0, -0.34, 0.48, 0.23, r * 2 - 0.12, girder)
    for (const side of sides) {
      const offset = side * (r - 0.34)
      place(kit, p, offset, -0.69, 0.36, 0.95, 0.39, girder, wood ? 'drum' : 'box')
      place(kit, p, offset, -0.45, 0.57, 0.13, 0.53, wood ? iron : cream)
      if (!i || wood) continue
      const a = Math.round(((path.length - 1) * (i - 1)) / bays)
      const point = (j) => {
        const t = (j - a) / (u - a)
        return at(path[j], offset, -0.55 + 0.302 * 4 * t * (1 - t))
      }
      for (let j = a; j < u; j++) kit.beam(railway ? zinc : cream, point(j), point(j + 1), 0.135, 0.272)
    }
  }
}

// Keep the walking and driving surfaces open. At a common landing the
// handrail stops short of the adjoining deck, road or train envelope.
function parapets(kit, path, r, wood, railway, road) {
  const width = r - 0.116
  const top = wood ? teak : railway ? iron : bronze
  const post = wood ? umber : white
  const panels = Math.ceil((path.at(-1).s - path[0].s) / 1.78)
  for (const side of sides) {
    const offset = side * width
    let previous = false
    const open = (p) => {
      if (road) return false
      const { x, z } = at(p, offset, 0)
      if (onCauseway(x, z) || bridgeAt(x, z)) return true
      if (wood) return trackGap(x, z) < 2.42
      return boardwalks.some((b) => Math.abs(x - b.x) < b.w / 2 + 0.35 && Math.abs(z - b.z) < b.d / 2 + 0.35)
    }
    const pier = (p) => {
      place(kit, p, offset, 0.563, 0.094, 1.04, 0.102, post)
      place(kit, p, offset, 0.114, 0.165, 0.21, 0.148, wood ? iron : ash)
      place(kit, p, offset, 1.03, 0.121, 0.062, 0.128, bronze)
    }
    for (let i = 0; i < panels; i++) {
      const a = path[Math.round((i * (path.length - 1)) / panels)]
      const b = path[Math.round(((i + 1) * (path.length - 1)) / panels)]
      if (open(a) || open(b)) {
        previous = false
        continue
      }
      if (!previous) pier(a)
      pier(b)
      previous = true
      for (const [y, h, w, color, kind] of [
        [0.18, 0.068, 0.067, post],
        [0.42, 0.026, 0.025, wood ? zinc : white],
        [0.63, 0.026, 0.025, wood ? zinc : white],
        [0.86, 0.064, 0.06, post],
        [1.095, 0.075, 0.126, top],
        [1.05, 0.02, 0.111, 0xffbd73, 'strip'],
      ])
        kit.beam(color, at(a, offset, y), at(b, offset, y), h, w, kind)
      if (!railway) {
        const mid = path[Math.round(((i + 0.5) * (path.length - 1)) / panels)]
        place(kit, mid, offset, 0.514, 0.04, 0.69, 0.054, post)
      }
    }
  }
}

function crossing(scene, details, lamps, from, to, r, point, type) {
  const wood = type === 'wood',
    railway = type === 'rail',
    road = type === 'road'
  const steps = Math.ceil((to - from) / 0.8)
  const path = Array.from({ length: steps + 1 }, (_, i) => point(from + ((to - from) * i) / steps))
  const kit = new Kit(wood ? '湖上木栈桥' : railway ? '湖环线 · 曲线栈桥' : '环路 · 浅拱桥')
  const deck = new Skin()
  // The asphalt top is already part of the continuous road material in
  // waterside.js. This skin is the structure immediately below the paving.
  const top = wood ? -0.022 : road ? -0.018 : -0.006
  deck.profile(path, [
    [-r, top, wood ? umber : railway ? 0x958f81 : ash],
    [r, top],
  ])
  for (const side of sides) {
    const q = side * r
    deck.profile(path, [
      [q, top, wood ? teak : cream],
      [q, -0.102, wood ? iron : ash],
      [q - side * 0.066, -0.125, wood ? umber : iron],
      [q - side * 0.066, -0.203, wood ? iron : cream],
      [q, -0.203, wood ? umber : cream],
      [q, -0.253, iron],
      [q - side * 0.37, -0.253],
    ])
    const off = (r - 0.13) * side
    deck.profile(path, [
      [off - 0.115, top, ash],
      [off - 0.115, 0.078, wood ? teak : cream],
      [off + 0.115, 0.078, ash],
      [off + 0.115, top],
    ])
    if (railway) {
      deck.profile(path, [
        [side * 1.36, 0.002, iron],
        [side * 1.385, 0.007, ash],
        [side * 1.751, 0.007, iron],
        [side * 1.776, 0.002],
      ])
    }
  }
  girders(kit, path, r, wood, railway)
  parapets(kit, path, r, wood, railway, road)
  if (wood) {
    const colors = [0xac8261, 0xac8565, 0x9c7353, 0xb38a6a, 0xa77d60]
    const count = Math.round((to - from) / 0.234)
    for (let i = 0; i < count; i++) {
      const p = point(from + ((to - from) * (i + 0.5)) / count)
      place(
        kit,
        p,
        0,
        0.004,
        (to - from) / count - 0.009,
        0.056,
        r * 2 - 0.35,
        colors[(i * 7 + i * i) % colors.length],
      )
    }
  }
  const group = kit.finish(scene, { strip: { material: lamps, castShadow: false } })
  details.add(group, 222)
  deck.finish(scene, '桥面线脚与侧梁', structure)
}

export function addCrossings(scene, details, lamps) {
  rails(scene, details)
  for (const { from, to } of railCrossings())
    crossing(scene, details, lamps, from, to, 2.04, (s) => frameAt(trackPoint, s, 2.2), 'rail')
  for (const { from, to, halfWidth } of roadBridges)
    crossing(
      scene,
      details,
      lamps,
      from,
      to,
      halfWidth,
      (s) => frameAt((u) => pointAt(ringRoad, u), s, 0.8),
      'road',
    )
  for (const { x, z, w, d } of boardwalks) {
    const dx = Number(w > d),
      dz = 1 - dx,
      half = Math.max(w, d) / 2
    crossing(
      scene,
      details,
      lamps,
      -half,
      half,
      Math.min(w, d) / 2,
      (s) => ({ s, x: x + dx * s, z: z + dz * s, dx, dz }),
      'wood',
    )
  }
}

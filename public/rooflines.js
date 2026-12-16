import * as T from 'three'
import { contains } from './footprints.js'

// Every cornice, balcony edge and roof pitch shares the same miter at a
// corner. Positive offsets point out of the building, including in courts.
export function outline(ring) {
  const points = ring.map(([x, z]) => new T.Vector2(x, z))
  if (T.ShapeUtils.area(points) > 0) points.reverse()
  const n = points.length
  const edges = points.map((a, i) => {
    const c = points[(i + 1) % n]
    const line = c.clone().sub(a),
      length = line.length()
    const normal = new T.Vector2(-line.y, line.x).divideScalar(length)
    return { a, c, length, normal }
  })
  const miters = edges.map(({ normal }, i) => {
    const prev = edges.at(i - 1).normal
    return prev
      .clone()
      .add(normal)
      .divideScalar(1 + normal.dot(prev))
  })
  let inset = Infinity,
    longest = edges[0]
  for (const [i, edge] of edges.entries()) {
    edge.left = miters[i]
    edge.right = miters[(i + 1) % n]
    const taper = edge.right.clone().sub(edge.left).cross(edge.normal)
    if (taper > 0) inset = Math.min(inset, edge.length / taper)
    if (edge.length > longest.length) longest = edge
  }
  // A concave corner can meet the opposite slope before either side
  // vanishes. Intersect its moving miter with each non-adjacent inset edge.
  for (const { a, left } of edges) {
    for (const opposite of edges) {
      if (opposite.a === a || opposite.c === a) continue
      const normal = opposite.normal,
        speed = 1 - left.dot(normal)
      if (speed <= 0) continue
      const delta = a.clone().sub(opposite.a)
      const d = -delta.dot(normal) / speed
      if (d <= 0 || d >= inset) continue
      const x = delta.cross(normal) - d * left.cross(normal)
      const low = -d * opposite.left.cross(normal)
      const high = opposite.length - d * opposite.right.cross(normal)
      if (x >= low && x <= high) inset = d
    }
  }
  return { edges, longest, inset }
}

export function align(b, { a, c, normal }) {
  b.axis = [normal.y, normal.x]
  b.x = (a.x + c.x) / 2
  b.z = (a.y + c.y) / 2
}

function world(b) {
  b.face(0)
  b.x = b.z = 0
}

export function setback(plan, distance) {
  return plan.edges.map(({ a, left }) => [a.x - distance * left.x, a.y - distance * left.y])
}

// Only the upper levels get rounded corners. Leave the street wall on the
// original collision polygon and preserve the re-entrant corners of alleys.
export function rounded(plan, radius) {
  const ring = []
  for (const [i, edge] of plan.edges.entries()) {
    const prev = plan.edges.at(i - 1)
    const corner = edge.a
    if (prev.normal.cross(edge.normal) > -0.1) {
      ring.push(corner.toArray())
      continue
    }
    // Tangent fillets also work at the short chamfers already present in
    // the footprint. Limit each cut to leave a straight return at either end.
    const angle = prev.normal.angleTo(edge.normal)
    const tangent = Math.tan(angle / 2)
    const r = Math.min(radius, (0.45 * Math.min(prev.length, edge.length)) / tangent)
    const start = corner.clone().lerp(prev.a, (r * tangent) / prev.length)
    const center = start.clone().addScaledVector(prev.normal, -r)
    const n = Math.max(2, Math.ceil((angle * r) / 1.22))
    for (let j = 0; j <= n; j++) {
      ring.push(
        start
          .clone()
          .rotateAround(center, (-angle * j) / n)
          .toArray(),
      )
    }
  }
  return outline(ring)
}

export function deck(b, plan, y, color, material = 'tiles', tile = 3.6) {
  world(b)
  const points = plan.edges.map((edge) => edge.a)
  const vertices = points.map((p) => [p.x, y, p.y])
  for (const [i, j, k] of T.ShapeUtils.triangulateShape(points, [])) {
    const uv = [i, k, j].flatMap((t) => [points[t].x / tile, points[t].y / tile])
    b.quad(material, color, vertices[i], vertices[k], vertices[j], vertices[j], uv)
  }
}

// Sweep one line segment around the plan. Keep texture rows parallel to the
// eaves even when the end of a wing is cut obliquely.
export function course(b, plan, from, to, color, material = 'trim', tile = 3, wash) {
  world(b)
  const [r0, y0] = from,
    [r1, y1] = to
  const height = Math.hypot(y1 - y0, r1 - r0) / tile
  for (const { a, c, left, right, length, normal } of plan.edges) {
    const dl = left.cross(normal),
      dr = right.cross(normal)
    const point = (p, m, r, y) => [p.x + m.x * r, y, p.y + m.y * r]
    b.quad(
      material,
      color,
      point(a, left, r0, y0),
      point(c, right, r0, y0),
      point(c, right, r1, y1),
      point(a, left, r1, y1),
      [
        (dl * r0) / tile,
        0,
        (length + dr * r0) / tile,
        0,
        (length + dr * r1) / tile,
        height,
        (dl * r1) / tile,
        height,
      ],
      wash,
    )
  }
}

export function belt(b, plan, y, height, depth, color, material = 'trim', wash) {
  const low = y - height / 2,
    high = y + height / 2
  course(b, plan, [0, low], [depth, low], 0x83725f, 'trim')
  course(b, plan, [depth, low], [depth, high], color, material, 3, wash)
  course(b, plan, [depth, high], [0, high], color, material)
}

// Folded aluminium edges: a shadowed underside, a short bevel catching the
// horizon and a sloping top return. Set the diffuser into the lower fold.
export function fascia(b, plan, y, height, depth, face, edge, lit = false) {
  const low = y - height / 2,
    high = low + height
  const bevel = Math.min(0.052, height * 0.16)
  course(b, plan, [0, low], [depth - bevel, low], 0x665e54, 'metal')
  // Above the roof line the narrow diffuser is hidden by its own lip.
  // Bounce its light up the fascia, tapering to the folded metal return.
  const glow = lit ? [0.22, 0.44, 0.08, 0.11] : [0.45, 0.27, 0.18, 0.08]
  course(b, plan, [depth - bevel, low], [depth, low + bevel], edge, 'metal', 3, [0.11, 0.12, 0.28, 0.47])
  course(b, plan, [depth, low + bevel], [depth, high - bevel], face, 'metal', 3, glow)
  course(
    b,
    plan,
    [depth, high - bevel],
    [depth - bevel, high],
    0xdad6c7,
    'metal',
    3,
    [0.12, 0.18, 0.06, 0.09],
  )
  course(b, plan, [depth - bevel, high], [0, high], edge, 'metal')
  if (lit) {
    course(
      b,
      plan,
      [depth - bevel + 0.008, low + 0.003],
      [depth - 0.007, low + bevel - 0.012],
      0xffe3b7,
      'light',
    )
  }
}

export function planter(b, x, y, z, width, seed) {
  b.box(x, y + 0.19, z, width, 0.38, 0.63, 0x9b8771)
  b.panel(x, y + 0.31, z + 0.322, width, 0.056, 0xd7c9b4)
  const tall = 0.67 + (seed % 3) * 0.095
  const l = x - width * 0.5,
    r = x + width * 0.5
  const tint = [0xcad988, 0xffe5ac, 0xa4c8a2][seed % 3]
  // A dense clipped hedge, with a sloping crown visible from upper floors.
  const a = [l, y + 0.34, z + 0.24],
    c = [r, y + 0.34, z + 0.24]
  const d = [l, y + tall, z + 0.32],
    e = [r, y + tall, z + 0.32]
  const f = [l, y + tall + 0.08, z - 0.33],
    g = [r, y + tall + 0.08, z - 0.33]
  b.quad('hedge', tint, a, c, e, d, [0, 0, width / 2.9, 1])
  b.quad('hedge', tint, d, e, g, f, [0, 0.04, width / 2.9, 0.7])
  b.quad('hedge', tint, f, g, [r, y + 0.34, z - 0.23], [l, y + 0.34, z - 0.23], [0, 1, width / 2.9, 0])
}

const pitchColors = {
  slate: 0x485663,
  blue: 0x507491,
  vermilion: 0xb74f3c,
  tilehouse: 0x875449,
  manor: 0x384758,
  lodge: 0x414b55,
  studio: 0x755343,
}

// Small gables break the steep lower slope of the slate roofs. Each cheek
// terminates on the slope at its own height, including on oblique wings.
function dormers(b, plan, eave, setIn, rise, pitch, rhythm) {
  const sill = eave + rise * 0.13
  const head = eave + rise * 0.69
  const peak = eave + rise * 0.95
  const zAt = (y) => 0.77 - ((y - eave) / rise) * (0.77 + setIn)
  const z = zAt(sill) + 0.015
  const width = Math.min(1.83, pitch * 0.6)
  for (const edge of plan.edges) {
    const { length, left, right, normal } = edge
    if (length < 18 || length < plan.longest.length * 0.53) continue
    const clearance = Math.max(Math.abs(left.cross(normal)), Math.abs(right.cross(normal))) * setIn + 1.6
    const bays = Math.max(1, Math.round((length - 0.8) / pitch))
    align(b, edge)
    // Mirror the gables about the central axis of each long face.
    const step = (length - 0.8) / bays
    const spacing = step * Math.max(rhythm, 3)
    for (let x = bays % 2 ? 0 : step * 1.5; x <= length / 2 - clearance; x += spacing) {
      for (const cx of x ? [-x, x] : [0]) {
        const a = [cx - width / 2, head, z],
          c = [cx + width / 2, head, z]
        const tip = [cx, peak, z]
        const mid = (sill + head) / 2
        b.panel(cx, mid, z, width, head - sill, 0xe5d7c3)
        b.quad('trim', 0xe5d7c3, a, c, tip, tip)
        b.pane(cx, mid, z + 0.013, width - 0.3, head - sill - 0.21, 3)
        b.trim(cx, sill, z, width + 0.19, 0.093, 0.084, 0xc3b29a, 'stone')
        for (const sign of [-1, 1]) {
          const x = cx + (sign * width) / 2
          const bottom = [x, sill, z],
            corner = [x, head, z]
          const back = [x, head, zAt(head)]
          b.quad('metal', 0x56616a, bottom, corner, back, back)
          b.quad('metal', 0x56616a, corner, tip, [cx, peak, zAt(peak)], back)
          b.quad(
            'metal',
            0x858782,
            [x + sign * 0.105, head - 0.014, z + 0.085],
            [cx, peak + 0.04, z + 0.085],
            [cx, peak, z],
            corner,
          )
        }
      }
    }
  }
}

// The crest follows the full outline. Stop before the first meeting
// of opposing slopes so parallel wings retain their hips and valleys.
function hipped(b, plan, style, eave, h, elevation) {
  const color = pitchColors[style]
  const inset = Math.min(plan.inset * 0.935, 9.7)
  const slopes = [[0.77, eave]]
  if (style === 'slate' && inset > 2.65) {
    const depth = Math.min(inset * 0.37, 1.66)
    const rise = (h - eave) * 0.75
    slopes.push([-depth, eave + rise])
    dormers(b, plan, eave, depth, rise, elevation.pitch ?? 3.8, elevation.rhythm ?? 3)
    course(b, plan, [-depth + 0.049, eave + rise], [-depth - 0.021, eave + rise + 0.073], 0x5b6670, 'metal')
  }
  slopes.push([-inset, h])
  course(b, plan, [0, eave - 0.24], [0.76, eave - 0.24], 0xbeb29c)
  // From above, the slope hides the coping. Carry the light to the
  // exposed gutter without brightening the tiles or the ridge.
  course(b, plan, [0.76, eave - 0.24], [0.77, eave], 0x39434b, 'metal', 3, [0.27, 0.12, 0.55, 0.48])
  for (let i = 1; i < slopes.length; i++) {
    course(b, plan, slopes[i - 1], slopes[i], color, 'tiles', 2.55)
    for (const { a, left } of plan.edges) {
      const rib = ([r, y], s) => [a.x + r * left.x + s * left.y, y + 0.05, a.y + r * left.y - s * left.x]
      b.quad(
        'metal',
        0x445059,
        rib(slopes[i - 1], -0.069),
        rib(slopes[i - 1], 0.069),
        rib(slopes[i], 0.069),
        rib(slopes[i], -0.069),
      )
    }
  }
  deck(b, outline(setback(plan, inset)), h, color, 'tiles', 2.55)
  course(b, plan, [-inset + 0.11, h + 0.04], [-inset - 0.11, h + 0.04], 0x303e4a, 'metal')
}

function onRoof(b, ring, x, z, w, d) {
  for (const u of [x - w / 2, x, x + w / 2]) {
    for (const v of [z - d / 2, z, z + d / 2]) {
      if (!contains(ring, b.x + b.axis[0] * u + b.axis[1] * v, b.z + b.axis[0] * v - b.axis[1] * u))
        return false
    }
  }
  return true
}

// Intersect strips with each wing separately, so a raised bed or a bank of
// collectors can never bridge across the open part of a U-shaped court.
function spans(ring, x) {
  const cuts = []
  for (let i = 0; i < ring.length; i++) {
    const [a, za] = ring.at(i - 1),
      [c, zc] = ring[i]
    if (a < x !== c < x) cuts.push(za + ((zc - za) * (x - a)) / (c - a))
  }
  cuts.sort((a, b) => a - b)
  const intervals = []
  for (let i = 1; i < cuts.length; i += 2) intervals.push([cuts[i - 1], cuts[i]])
  return intervals
}

function localRing(b, plan, inset) {
  const [c, s] = b.axis
  return setback(plan, inset).map(([x, z]) => [(x - b.x) * c - (z - b.z) * s, (x - b.x) * s + (z - b.z) * c])
}

function clerestory(b, x, y, z, n) {
  const half = n * 1.12,
    peak = y + 1.72
  b.box(x, y + 0.26, z, half * 2 + 0.28, 0.52, 4.7, 0xb6a997)
  b.box(x, peak, z, half * 2 + 0.21, 0.16, 0.19, 0x575b5a, 'metal')
  for (const sign of [-1, 1]) {
    const end = z + sign * 2.18,
      u = x + sign * half
    const tip = [u, peak, z]
    b.quad('metal', 0x587987, [u, y + 0.52, z + 2.18], [u, y + 0.52, z - 2.18], tip, tip)
    for (let i = 0; i < n; i++) {
      const a = x - half + 2.24 * i,
        c = a + 2.24
      b.quad('metal', 0x89a4ab, [a, y + 0.52, end], [c, y + 0.52, end], [c, peak, z], [a, peak, z])
      b.quad(
        'metal',
        0xe2d6bf,
        [a, y + 0.55, end],
        [a + 0.09, y + 0.55, end],
        [a + 0.09, peak + 0.03, z],
        [a, peak + 0.03, z],
      )
    }
  }
}

function panelBank(b, x, y, z, n) {
  const width = n * 2.24
  b.box(x, y + 0.12, z, width + 0.28, 0.24, 4.57, 0x726e64)
  for (let row = 0; row < 2; row++) {
    const v = z + 2.15 - row * 2.22
    b.box(x, y + 0.51, v - 1.97, width, 0.56, 0.13, 0x565b5e)
    for (let i = 0; i < n; i++) {
      const l = x - width / 2 + 2.24 * i,
        r = l + 2.19
      const tint = (i + row) % 3 ? 0x344f67 : 0x40586d
      b.quad('metal', tint, [l, y + 0.24, v], [r, y + 0.24, v], [r, y + 0.82, v - 2], [l, y + 0.82, v - 2])
      b.quad(
        'trim',
        0xb8b9b3,
        [r, y + 0.26, v],
        [r + 0.05, y + 0.26, v],
        [r + 0.05, y + 0.84, v - 2],
        [r, y + 0.84, v - 2],
      )
    }
  }
}

function beds(b, x, y, z, width, seed) {
  b.box(x, y + 0.13, z, width, 0.26, 4.85, 0xd8cdbc)
  b.box(x, y + 0.29, z, width - 0.45, 0.07, 4.41, 0x625639)
  const w = width - 0.48
  b.quad(
    'hedge',
    0xb5cd77,
    [x - w / 2, y + 0.34, z + 2.2],
    [x + w / 2, y + 0.34, z + 2.2],
    [x + w / 2, y + 0.34, z - 2.2],
    [x - w / 2, y + 0.34, z - 2.2],
    [0, 0, w / 2.8, 4.4],
  )
  for (const v of [-1.76, 1.76]) planter(b, x, y + 0.34, z + v, w, seed + (v < 0 ? 0 : 1))
  // Small raised groups of shrubs in the bed give the roof a broken edge.
  for (let i = 0; i < Math.floor(width / 2.55); i++) {
    const cx = x - width / 2 + 1.56 + 2.55 * i
    const size = 1 + ((seed + i * 3) % 5) * 0.22
    const high = y + 0.33 + size
    for (let k = 0; k < 6; k++) {
      const point = (j, up) => {
        const a = (Math.PI * j) / 3,
          r = up ? 0.72 : 1.26
        return [cx + r * Math.cos(a), up ? high : y + 0.34, z + r * Math.sin(a)]
      }
      const a = point(k, true),
        c = point(k + 1, true)
      const peak = [cx, high + 0.35, z]
      b.quad('hedge', 0xb1ce88, point(k + 1, false), point(k, false), a, c)
      b.quad('hedge', 0xe2ea9c, c, a, peak, peak)
    }
  }
}

function roofPlots(b, plan, y, seed, garden, inset, reserved) {
  const ring = localRing(b, plan, Math.min(plan.inset * 0.78, inset + 0.56))
  const xs = ring.map((point) => point[0])
  const left = Math.min(...xs),
    width = Math.max(...xs) - left
  const count = Math.max(1, Math.ceil(width / (garden ? 17.6 : 23.8)))
  const cell = width / count
  const bay = Math.min(garden ? 10.6 : 15.8, cell - 2.25)
  if (bay < 5) return
  for (let i = 0; i < count; i++) {
    const x = left + cell * (i + 0.5)
    if (i) {
      const cut = x - cell / 2
      for (const [lo, hi] of spans(ring, cut)) {
        if (hi - lo < 4.8) continue
        b.box(
          cut,
          y + 0.036,
          (lo + hi) / 2,
          garden ? 1.44 : 0.66,
          0.072,
          hi - lo,
          garden ? 0xc9b598 : 0xaba698,
        )
      }
    }
    const a = spans(ring, x - bay / 2),
      c = spans(ring, x + bay / 2)
    for (const [low, high] of spans(ring, x)) {
      const mid = (low + high) / 2
      const start = a.find(([p, q]) => p < mid && mid < q)
      const end = c.find(([p, q]) => p < mid && mid < q)
      if (!start || !end) continue
      const lo = Math.max(start[0], low, end[0])
      let hi = Math.min(start[1], high, end[1])
      if (Math.abs(x) < (reserved + bay) / 2 && lo < -1) hi = Math.min(hi, -9.2)
      const depth = hi - lo
      if (depth < 5.9) continue
      const n = Math.max(1, Math.floor(depth / (garden ? 15 : 18)))
      for (let j = 0; j < n; j++) {
        const key = seed + i * 3 + j
        const z = lo + (depth * (j + 0.5)) / n
        if (garden && (i > 0 || count === 1)) beds(b, x, y, z, bay, key)
        else {
          const modules = Math.floor((bay - 0.38) / 2.24)
          if (Math.abs(x) <= cell * 0.51 && depth > 12) clerestory(b, x, y, z, modules)
          else panelBank(b, x, y, z, modules)
        }
      }
    }
  }
}

function roofGallery(b, plan, y, seed, garden, inset) {
  align(b, plan.longest)
  const ring = setback(plan, 0.8)
  const span = Math.min(34, 0.68 * plan.longest.length)
  roofPlots(b, plan, y, seed, garden, inset, span)
  // Put the equipment enclosure at the end with the deeper return wing.
  const width = Math.min(13.2, span * 0.52)
  const leading = plan.edges.indexOf(plan.longest)
  const side =
    plan.edges.at(leading - 1).length > plan.edges[(leading + 1) % plan.edges.length].length ? -1 : 1
  const x = (span - width) * 0.5 * side
  const height = Math.min(2.1, 1.15 + plan.inset * 0.077)
  if (onRoof(b, ring, x, -5, width + 0.7, 6.9)) {
    b.box(x, y + height / 2, -5, width, height, 6, 0x596369)
    b.box(x, y + height, -5, width + 0.46, 0.18, 6.4, 0xc3c1b6)
    b.box(x, y + height + 0.12, -5, width - 0.58, 0.08, 5.52, 0x9a9a90)
    for (let i = 0.18; i < height - 0.15; i += 0.23) b.panel(x, y + i, -1.98, width - 0.46, 0.11, 0xb3b5ad)
  }
  const n = Math.floor((span - width - 0.7) / 4.08)
  for (let i = 0; i < n; i++) {
    const u = (span * 0.5 - 2.1 - i * 4.08) * -side
    if (!onRoof(b, ring, u, -5, 3.98, 6.42)) continue
    if (garden) {
      planter(b, u, y, -3.35, 3.95, seed + i)
      b.box(u, y + 0.08, -5.9, 4.08, 0.16, 3.9, 0xae9579)
      for (const v of [-7.45, -4.34]) b.box(u - 1.78, y + 1.15, v, 0.14, 2.3, 0.14, 0x77503a)
      for (const v of [-7.45, -4.34]) b.box(u, y + 2.37, v, 4.08, 0.14, 0.17, 0x785442)
      for (let j = 0; j < 5; j++) b.box(u - 1.6 + j * 0.8, y + 2.52, -5.9, 0.23, 0.16, 3.88, 0xd0b694)
    } else {
      b.box(u, y + 0.19, -5, 3.86, 0.38, 5.92, 0x756e64)
      for (let j = 0; j < 3; j++) {
        const z = -2.16 - j * 1.93
        b.quad(
          'metal',
          0x6c8693,
          [u - 1.8, y + 0.38, z],
          [u + 1.8, y + 0.38, z],
          [u + 1.8, y + 1.01, z - 1.72],
          [u - 1.8, y + 1.01, z - 1.72],
        )
        b.box(u, y + 0.67, z - 1.72, 3.6, 0.67, 0.1, 0x455360)
      }
    }
  }
}

// The podium meets the three glazed crowns built in pavilions.js.
function drum(b, lot, deckY) {
  const { x, z, h, style } = lot
  const [cx, cz, r] =
    style === 'dome' ? [119.35, -170.05, 10.7] : style === 'cupola' ? [x - 3, z + 7, 11.52] : [x, z, 10.32]
  const ring = Array.from({ length: 36 }, (_, i) => {
    const a = (i * Math.PI) / 18
    return [cx + r * Math.sin(a), cz + r * Math.cos(a)]
  })
  const plan = outline(ring)
  if (style !== 'dome') {
    const top = style === 'cupola' ? h + 0.18 : h
    course(b, plan, [0.64, deckY], [0.64, deckY + 0.18], 0xb4aa93)
    course(b, plan, [0.64, deckY + 0.18], [0, top], 0x9d7552, 'metal')
    return
  }
  b.x = cx
  b.z = cz
  b.face(0)
  for (const side of [-1, 1]) clerestory(b, side * 25, deckY, 0, 8)
  const y = h - 0.25
  course(b, plan, [0, deckY], [0, y + 1.56], 0x665148, 'metal')
  belt(b, plan, y + 0.17, 0.31, 0.59, 0xe5d6be)
  belt(b, plan, y + 1.49, 0.21, 0.33, 0xe5d6be)
  for (const edge of plan.edges) {
    align(b, edge)
    b.panel(0, y + 0.89, 0.015, edge.length - 0.28, 0.98, 0xf6ebde, 'bays', [
      0,
      b.topStorey,
      1,
      b.topStorey + 1,
    ])
    b.post(-edge.length / 2, y + 0.87, 0.02, 0.24, 1.12, 0.23, 0xf4e4c6)
  }
}

// The hall next to the plaza station has two fanlights and a barrel vault.
// The middle strip admits daylight between the standing seams.
function vault(b, lot) {
  const { x, z, w, d, yaw, h } = lot
  const y = roofHeight(lot),
    half = w / 2 + 0.52
  b.x = x
  b.z = z
  b.axis = [Math.cos(yaw), Math.sin(yaw)]
  const section = (u, a, offset = 0) => [
    u,
    y + (h - y + offset) * Math.sin(a),
    (d / 2 + 0.49 + offset) * Math.cos(a),
  ]
  const segments = 24
  for (let i = 0; i < segments; i++) {
    const a = (Math.PI * i) / segments,
      end = (Math.PI * (i + 1)) / segments
    const sky = i >= 8 && i < 16
    b.quad(
      sky ? 'roofGlass' : 'metal',
      sky ? 0x7096a6 : 0x527977,
      section(-half, a),
      section(half, a),
      section(half, end),
      section(-half, end),
    )
    for (const sign of [-1, 1]) {
      const x = (sign * w) / 2
      const p = section(x, a),
        q = section(x, end),
        center = [x, y, 0]
      b.quad('roofGlass', 0x496473, center, p, q, q)
      b.quad(
        'metal',
        0xd1b589,
        section(x, a, 0.043),
        section(x + sign * 0.51, a, 0.043),
        section(x + sign * 0.51, end, 0.043),
        section(x, end, 0.043),
      )
      if (i && i % 2 === 0) {
        const [u, v, z] = section(x, a)
        b.box(u + 0.062 * sign, (y + v) / 2, z, 0.13, v - y, 0.103, 0xd6b883, 'metal')
      }
    }
    for (let j = -8; j <= 8; j++) {
      const u = (j * half) / 8,
        width = j % 4 === 0 ? 0.14 : 0.057
      b.quad(
        'metal',
        j % 4 ? 0x354842 : 0xc8b798,
        section(u - width, a, 0.087),
        section(u + width, a, 0.087),
        section(u + width, end, 0.087),
        section(u - width, end, 0.087),
      )
    }
  }
}

export function roofHeight({ h, style, elevation }) {
  if (style === 'arcstation') return h - 4.2
  if (pitchColors[elevation?.roof ?? style]) return h - Math.min(3.55, h * 0.19)
  return h
}

// Five short rooflights along the long return of the A courtyard. Keep
// the service strip inside the coping even where the roof steps back.
function courtyardRoof(b, plan, y) {
  deck(b, plan, y, 0xecdab8, 'trim')
  align(b, plan.longest)
  const spacing = plan.longest.length / 6.65
  for (let i = -2; i <= 2; i++) {
    const x = i * spacing + 0.13
    b.box(x, y + 0.062, -2.95, 4.48, 0.16, 5.58, 0x897b68, 'metal')
    b.box(x, y + 0.192, -2.95, 4.27, 0.18, 5.39, 0xede3cd)
    b.box(x, y + 0.299, -2.95, 4.02, 0.067, 5.14, 0xbfc9cb, 'roofGlass')
    for (const side of [-1, 1]) {
      b.box(x + side * 1.99, y + 0.34, -2.95, 0.094, 0.086, 5.19, 0xded8c9, 'metal')
      b.box(x, y + 0.34, -2.95 + side * 2.56, 4.06, 0.086, 0.092, 0xded8c9, 'metal')
    }
    b.box(x, y + 0.34, -2.95, 0.068, 0.059, 5.12, 0x797f80, 'metal')
    for (const run of [-1, 1]) b.box(x, y + 0.34, -2.95 + run * 0.86, 3.95, 0.064, 0.067, 0xa7a7a0, 'metal')
  }
}

export function roof(b, lot, plan, seed) {
  const { style, district, h } = lot
  if (style === 'arcstation') return vault(b, lot)
  const profile = lot.elevation?.roof ?? style
  if (pitchColors[profile]) return hipped(b, plan, profile, roofHeight(lot), h, lot.elevation)
  const y = style === 'cascade' ? h - 0.25 : h - 0.52
  if (style === 'cascade') {
    deck(b, plan, y, 0x626c71)
    return
  }
  const garden =
    (['A', 'B'].includes(district) && ['terrace', 'ivory', 'cloister', 'brick'].includes(style)) ||
    (style === 'terrace' && plan.inset > 7 && plan.longest.length > 48) ||
    (district === 'H' && style === 'brick')
  const cap = style === 'towercourt' ? 0x9b5f42 : 0xd4d1c5
  const courtyard = district === 'A' && style === 'palazzo'
  const inset = Math.min(courtyard ? 0.74 : garden ? 2.92 : 1.66, plan.inset * 0.66)
  const shadow = Math.min(0.98, 0.32 + (inset - 0.32) * 0.5)
  course(b, plan, [0, h], [-0.32, h], cap)
  course(b, plan, [-0.32, h], [-0.32, y], 0x887f73)
  course(b, plan, [-0.32, y], [-shadow, y], 0x847f77, 'tiles', 1.25)
  course(b, plan, [-shadow, y], [-inset, y], 0xd6d1c3, 'tiles', 1.75)
  const center = outline(setback(plan, inset))
  if (courtyard) return courtyardRoof(b, center, y)
  if (garden) {
    course(b, center, [0, y], [0, y + 0.12], 0x796c54)
    deck(b, center, y + 0.12, 0xaac779, 'lawn', 5.8)
  } else {
    const finish = lot.elevation?.finish ?? style
    deck(b, center, y, finish === 'glass' ? 0x99a5a8 : finish === 'brick' ? 0xc4b9a5 : 0xb6b6b2)
  }
  if (['cupola', 'lantern', 'dome'].includes(style)) drum(b, lot, y)
  else roofGallery(b, plan, y + (garden ? 0.12 : 0), seed, garden, inset)
}

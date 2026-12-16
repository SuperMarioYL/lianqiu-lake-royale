import * as T from 'three'
import { courtWidth, courtDepth, courtWalls, courtOutline } from './court-outline.js'
import { exteriorGlass, masonryFinish, trimLight } from './landmark-finishes.js'

const { sin, cos, PI, sqrt, abs, max, min } = Math
const { lerp } = T.MathUtils

// Baked strips share vertices along curves but have independent normals at
// reveals and cornices. One draw per finish, independent of the window count.
class Facade {
  batches = {}
  sheet(finish, tint, columns, rows, point) {
    const batch = (this.batches[finish] ??= { position: [], uv: [], color: [], index: [] })
    const { position, uv, color, index } = batch
    const rgb = new T.Color(tint)
    // Adjacent vertices collapse to a fan on cap centres and at the two
    // ends of the glazed opening. Reuse their index for a smooth joint.
    const prev = []
    for (let j = 0; j <= rows; j++) {
      let left, diagonal
      for (let i = 0; i <= columns; i++) {
        const u = i / columns,
          v = j / rows
        const [x, y, z, s = u, t = v, light = 1] = point(u, v)
        const below = prev[i]
        const same = (k) =>
          abs(x - position[k * 3]) + abs(y - position[k * 3 + 1]) + abs(z - position[k * 3 + 2]) < 1e-6
        const k = i && same(left) ? left : j && same(below) ? below : position.length / 3
        if (k === position.length / 3) {
          position.push(x, y, z)
          color.push(rgb.r * light, rgb.g * light, rgb.b * light)
          uv.push(s, t)
        }
        if (i && j && diagonal !== k) {
          if (diagonal !== below && below !== k) index.push(diagonal, below, k)
          if (diagonal !== left && left !== k) index.push(diagonal, k, left)
        }
        diagonal = below
        left = prev[i] = k
      }
    }
  }
  finish(group, materials) {
    for (const [key, batch] of Object.entries(this.batches)) {
      const geo = new T.BufferGeometry()
      for (const name of ['position', 'uv', 'color']) {
        geo.setAttribute(name, new T.Float32BufferAttribute(batch[name], name === 'uv' ? 2 : 3))
      }
      geo.setIndex(batch.index)
      geo.computeVertexNormals()
      const mesh = new T.Mesh(geo, materials[key])
      mesh.name = group.name + ' · ' + key
      mesh.castShadow = mesh.receiveShadow = key !== 'light'
      group.add(mesh)
    }
  }
}

// Aligned panel reveals on aluminium.
function cladding() {
  const size = 256,
    pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const shadow = x < 2 || y < 2
      const edge = x === 2 || y === 2
      const grain = (x * 271 + y * 479 + x * y * 7) % 29
      const shade = shadow ? 107 : edge ? 255 : 245 + grain * 0.22
      const i = (y * size + x) * 4
      pixels[i] = pixels[i + 1] = pixels[i + 2] = shade
      pixels[i + 3] = 255
    }
  const texture = new T.DataTexture(pixels, size, size)
  texture.generateMipmaps = true
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.anisotropy = 4
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.needsUpdate = true
  return texture
}

// Longitude describes an asymmetric superellipse. Varying the enclosure's
// centreline rather than squashing a sphere gives the building its bent plan.
function pearl(b, w, d, h) {
  // The lake photograph shows the glazing wrapping past the west end;
  // the opposite end keeps a deep white return.
  const first = -1.215,
    last = 0.712
  const steel = 0xc4d3dc,
    silver = 0xffffff,
    reveal = 0x172833
  function position(angle, latitude, offset = 0) {
    const a = sin(angle),
      c = cos(angle)
    const r = (abs(a) ** 2.6 + abs(c) ** 2.6) ** (-1 / 2.6)
    // A long, almost flat roof flows into the rolled end caps. The plan
    // at the waist still follows the asymmetric shoreline footprint.
    const scale = abs(latitude) >= PI / 2 - 1e-6 ? 0 : cos(latitude)
    const x = (18 * scale ** 0.27 + offset) * r * a,
      u = x / 18
    const z = (8.5 * scale ** 0.88 + offset) * r * c + 1.65 * u * u - 1.4 * u - 0.75
    const y = 7.22 + 6.78 * sin(latitude)
    return [x, y, z]
  }
  // Unroll the maximum girth into metres. Constant polar angle increments
  // would squeeze both the white cladding and the mullions around each end.
  const arc = [0],
    segments = 240,
    stepAngle = (PI * 2) / segments
  let [px, , pz] = position(first, 0)
  for (let i = 1; i <= segments; i++) {
    const [x, , z] = position(first + stepAngle * i, 0)
    arc.push(arc[i - 1] + Math.hypot(((x - px) * w) / 36, ((z - pz) * d) / 19))
    px = x
    pz = z
  }
  const perimeter = arc[segments]
  const panelCount = Math.round(perimeter / 2.5)
  const lengthAt = (a) => {
    const k = (a - first) / stepAngle,
      i = min(segments - 1, Math.floor(k))
    return lerp(arc[i], arc[i + 1], k - i)
  }
  function shell(angle, latitude, offset = 0) {
    const u = (panelCount * lengthAt(angle)) / perimeter
    const v = (latitude * (d + h)) / 10
    return [...position(angle, latitude, offset), u, v, sin(latitude) * 0.16 + 0.96]
  }
  // The two rolled lips close around the glazing like an unbroken bezel.
  function lip(angle, side) {
    const t = (angle - first) / (last - first)
    const cap = t <= 0 || t >= 1 ? 1 : max(0, (abs(t - 0.5) - 0.39) / 0.11)
    return -0.088 + 0.067 * sin(PI * t) + 0.742 * side * sqrt(max(0, 1 - cap * cap))
  }
  const through = (u) => lerp(first, last, 0.5 - 0.5 * cos(u * PI))
  for (const side of [-1, 1]) {
    const end = side === 1 ? PI / 2 : -1.09
    b.sheet('shell', silver, 96, 20, (u, v) => {
      const angle = through(u),
        edge = lip(angle, side)
      const lat = side > 0 ? lerp(edge, end, v) : lerp(end, edge, v)
      return shell(angle, lat)
    })
    b.sheet('metal', steel, 96, 6, (u, v) => {
      const angle = through(u),
        bend = (side > 0 ? 1 - v : v) * PI * 0.5
      return shell(angle, lip(angle, side) - side * 0.021 * sin(bend), -0.24 * (1 - cos(bend)))
    })
    b.sheet('metal', reveal, 96, 1, (u, v) => {
      const angle = through(u)
      return shell(angle, lip(angle, side) - side * 0.021, -0.24 - 0.16 * (side > 0 ? 1 - v : v))
    })
  }
  // Preserve the same two meridian subdivisions at the ends of the visor.
  // A differently sampled back surface would leave hairline cracks in the roof.
  b.sheet('shell', silver, 120, 40, (u, v) =>
    shell(
      lerp(last, first + 2 * PI, u),
      v < 0.5 ? lerp(-1.09, -0.088, v * 2) : lerp(-0.088, PI / 2, v * 2 - 1),
    ),
  )
  b.sheet('meeting', 0x2e878a, 96, 32, (u, v) => {
    const angle = through(u)
    const p = position(angle, lerp(lip(angle, -1), lip(angle, 1), v), -0.36)
    return [...p, (7 * lengthAt(angle)) / lengthAt(last), 0.5 + (p[1] - 7.22) / 10.36]
  })
  // Each aluminium rib follows the changing vertical curvature of its pane.
  for (let i = 1; i <= 13; i++) {
    const dist = (lengthAt(last) * i) / 14
    const k = arc.findIndex((x) => x >= dist)
    const a = first + stepAngle * (k - 1 + (dist - arc[k - 1]) / (arc[k] - arc[k - 1]))
    const span = (0.03 * stepAngle) / (arc[k] - arc[k - 1])
    const bottom = lip(a, -1) + 0.018,
      top = lip(a, 1) - 0.018
    b.sheet('metal', 0x5e7b81, 5, 22, (u, v) => {
      const phi = PI * (u - 0.5)
      return shell(a + sin(phi) * span, lerp(bottom, top, v), -0.365 + 0.06 * cos(phi))
    })
  }
  for (const lat of [-0.465, -0.24, 0, 0.24, 0.465]) {
    const width = lat === 0 ? 0.047 : 0.005
    const inset = 0.11 * (1 - sqrt(1 - ((abs(lat + 0.088) + width) / 0.742) ** 2))
    b.sheet('metal', lat === 0 ? 0x15222a : 0x587779, 96, 1, (u, v) => {
      const a = lerp(first, last, lerp(inset, 1 - inset, u))
      return shell(a, lat + (v - 0.5) * width, lat === 0 ? -0.275 : -0.337)
    })
  }
  // Low, dark recessed entry below the silver skin. Layered plinth noses
  // follow the footprint of the envelope rather than meeting it in a box.
  const step = (a, y, scale) => {
    const [x, , z] = shell(a, 0)
    return [x * scale, y, z * scale]
  }
  for (const [bottom, top, radius, tint] of [
    [0, 0.15, 0.995, 0xb7b7b0],
    [0.15, 0.3, 0.957, 0xf0f0ec],
    [0.3, 0.46, 0.935, 0xd2d7db],
    [0.46, 0.54, 0.927, 0x687578],
    [0.54, 1.32, 0.918, 0xf5f7f9],
  ]) {
    b.sheet('metal', tint, 144, 1, (u, v) => step(u * 2 * PI, lerp(bottom, top, v), radius))
    b.sheet('metal', tint, 144, 1, (u, v) => step(u * 2 * PI, top, lerp(radius, 0, v)))
  }
  b.sheet('light', 0xc2e8f7, 144, 1, (u, v) => step(u * 2 * PI, 1.15 + v * 0.088, 0.921))
  b.sheet('metal', steel, 144, 1, (u, v) => step(u * 2 * PI, 1.24 + v * 0.06, 0.924))
  // A sheltered street-side entrance under the silver overhang. The service
  // glazing follows the bend of the wall at ground level.
  const portal = (x, y, offset) => [x, y, -8.68 - 0.078 * x + 0.008 * x * x - offset]
  for (let i = -5; i < 5; i++) {
    const left = i * 1.25
    b.sheet('glazing', i % 2 ? 0x274358 : 0x263f4c, 2, 1, (u, v) => [
      ...portal(left + 1.25 * u, 0.38 + 3.7 * v, 0.05),
      (5 - i - u) / 2,
      v,
    ])
    b.sheet('metal', steel, 1, 1, (u, v) => portal(left + 0.082 * u, 0.38 + 3.7 * v, 0.09))
    if (i === -1 || i === 0) {
      b.sheet('metal', 0xd8b77e, 1, 1, (u, v) => portal(0.22 + i * 0.5 + 0.06 * u, 1.03 + 1.21 * v, 0.155))
    }
  }
  for (const y of [0.5, 2.92, 3.97]) {
    b.sheet('metal', steel, 22, 1, (u, v) => portal(lerp(-6.25, 6.25, u), y + 0.084 * v, 0.093))
  }
  for (const x of [-6.25, 6.25]) {
    b.sheet('metal', steel, 1, 1, (u, v) => portal(x, 0.38 + v * 3.7, lerp(-3, 0.1, u)))
    for (let i = 0; i < 5; i++) {
      b.sheet('metal', reveal, 1, 1, (u, v) =>
        portal(x * 1.003, 0.64 + 0.036 * u + i * 0.72, lerp(-1.95, 0.1, v)),
      )
    }
  }
  for (let k = -3; k <= 3; k++) {
    b.sheet('light', 0xd5eff7, 1, 1, (u, v) => portal(1.73 * k + u * 1.22 - 0.61, 3.975, 0.76 + v * 0.18))
  }
  for (const y of [3.99, 4.15]) {
    b.sheet('metal', steel, 32, 1, (u, v) =>
      portal(lerp(-6.7, 6.7, u), y, lerp(-2.15, 1.65 - 0.45 * ((u - 0.5) * 2) ** 2, v)),
    )
  }
  b.sheet('metal', silver, 32, 1, (u, v) =>
    portal(lerp(-6.7, 6.7, u), 3.99 + 0.16 * v, 1.65 - 0.45 * ((u - 0.5) * 2) ** 2),
  )
}

const brick = 0xa95239,
  shadeBrick = 0x8f402f,
  clay = 0xb15c40
const coal = 0x202829,
  zinc = 0x465052,
  bronze = 0xa27f54,
  capstone = 0xc4b49c
const ivory = 0xf5e7cf,
  limestone = 0xddd1bc,
  warm = 0xffbd75

// D6. Work in metres at the nominal site dimensions so that the window
// spacing, arch voussoirs and brick courses remain in scale on the curve.
function crescent(b) {
  // Sweep a horizontal or vertical profile, closing the reveal if it
  // projects beyond the glazing. No unseen back face behind the windows.
  function band(face, l, r, base, top, back, out, tint, finish = 'metal') {
    const n = face.radius ? Math.max(1, Math.ceil((r - l) / sqrt(0.12 * face.radius))) : 1
    const strip = (low, high, start, end) => {
      b.sheet(finish, tint, n, 1, (u, v) => {
        const t = lerp(l, r, u),
          y = lerp(low, high, v)
        const point = face.at(t, y, lerp(start, end, v))
        if (finish === 'glazing') return [...point, Math.floor(l) + u, Math.floor(base / 4) + v]
        return [...point, t / 2.15, (y + (start === end ? 0 : lerp(start, end, v))) / 2.73]
      })
    }
    strip(base, top, out, out)
    // Slim glazing bars need just their front, not a separate six-sided
    // volume for every mullion in every bay.
    if (back === out || finish === 'light' || (out - back < 0.19 && min(top - base, r - l) < 0.14)) return
    if (r - l > 0.14) {
      strip(top, top, out, back)
      strip(base, base, back, out)
    }
    if (top - base < 0.14) return
    for (const s of [l, r]) {
      b.sheet('metal', tint, 1, 1, (u, v) =>
        face.at(s, lerp(base, top, v), lerp(back, out, s === l ? u : 1 - u)),
      )
    }
  }
  const run = (face, base, height, out, tint, finish = 'metal') =>
    band(face, 0, face.length, base, base + height, out, out, tint, finish)
  const slab = (face, base, height, back, out, tint) =>
    band(face, 0, face.length, base, base + height, back, out, tint)

  function arch(face, index, count) {
    const bay = face.length / count,
      center = (index + 0.5) * bay
    const radius = bay * 0.394,
      spring = 2.55,
      rise = 1.78
    const arc = (t, delta, depth, top = false) => {
      const a = (t - 0.5) * PI
      const s = center + (radius + delta) * sin(a)
      const y = top ? 5.04 : spring + (rise + delta) * cos(a)
      return [...face.at(s, y, depth), s / 2.15, y / 2.73]
    }
    b.sheet('brick', shadeBrick, 16, 1, (u, v) => arc(u, 0, 0.005, !!v))
    b.sheet('metal', 0x7a573e, 16, 1, (u, v) => arc(u, 0, lerp(-1.05, 0.005, v)))
    b.sheet('metal', 0xd8b78d, 16, 1, (u, v) => arc(u, v * 0.223, 0.063))
    b.sheet('metal', capstone, 16, 1, (u, v) => arc(u, 0.223 + 0.062 * v, 0.095))
    b.sheet('light', warm, 16, 1, (u, v) => arc(u, -0.035, -0.035 - 0.13 * v))
    // A keystone on the crown and recessed glazed doors under the arches.
    b.sheet('metal', ivory, 2, 1, (u, v) => arc(0.5 + (u - 0.5) * (0.053 + 0.023 * v), 0.38 * v, 0.13))
    for (const side of [-1, 1]) {
      const edge = center + side * radius,
        joint = center + side * 0.5 * bay
      const l = min(edge, joint),
        r = max(edge, joint)
      band(face, l, r, 0.51, spring - 0.15, -1.04, 0, brick, 'brick')
      band(face, l, r, spring + 0.05, 5.04, -1.04, 0, shadeBrick, 'brick')
      band(face, l, r, 0.01, 0.51, -1.055, 0.12, capstone)
      band(face, l, r, spring - 0.15, spring + 0.05, -1.055, 0.126, limestone)
      const frame = center + side * bay * 0.21
      band(face, frame - 0.04, frame + 0.04, 0.17, spring + 1.53, -1.13, -0.97, bronze)
      const handle = center + side * 0.148
      band(face, handle - 0.03, handle + 0.03, 0.98, 1.79, -1.06, -0.88, 0xe3bf86)
    }
    band(
      face,
      center - radius - 0.025,
      center + radius + 0.025,
      0.08,
      4.39,
      -1.075,
      -1.075,
      0x172c39,
      'glazing',
    )
    band(face, center - 0.044, center + 0.044, 0.18, 4.34, -1.11, -0.985, coal)
    band(face, center - radius, center + radius, 2.42, 2.51, -1.11, -0.965, bronze)
    band(face, center - radius, center + radius, 0.02, 0.18, -1.1, 0.1, capstone)
  }

  // Lower levels have individually punched windows with dark recessed heads
  // and sill pans. The upper galleries have continuous, taller glazing.
  function windows(face, base, levels, pitch, type) {
    const stone = type === 'stone',
      punched = type === 'brick'
    const count = Math.max(1, Math.round(face.length / (stone ? 3.35 : punched ? 4.21 : 4.5)))
    const bay = face.length / count
    const width = punched ? 1.02 : stone ? 0.47 : 0.3
    const trim = stone ? ivory : punched ? brick : 0x956340
    const fill = stone ? limestone : punched ? clay : 0x633b30
    const finish = stone ? 'stone' : punched ? 'brick' : 'metal'
    const depth = stone ? -0.64 : punched ? -0.45 : -0.27
    for (let i = 0; i <= count; i++) {
      const s = bay * i
      const l = max(0, s - width / 2),
        r = min(face.length, s + width / 2)
      band(face, l, r, base, base + levels * pitch, depth - 0.04, 0.04, trim, finish)
      if (stone) {
        band(face, l, r, base + 0.12, base + levels * pitch, -0.01, 0.22, ivory)
        band(face, l, r, base, base + 0.65, -0.12, 0.28, capstone)
      }
      if (i === count) continue
      const left = r,
        right = s + bay - width / 2
      for (let j = 0; j < levels; j++) {
        const bottom = base + pitch * j,
          ceiling = bottom + pitch
        const low = bottom + (punched ? 0.84 : stone && j === 0 ? 0.21 : 0.38)
        const high = ceiling - (punched ? 0.68 : 0.36)
        band(face, left, right, bottom, low, depth, -0.027, fill, finish)
        band(face, left, right, high, ceiling, depth, -0.042, trim, finish)
        const pane = [0x1b2a35, 0x1a3035, 0x253846, 0x20303d][(j * 7 + i * 13) % 4]
        band(face, left, right, low, high, depth, depth, pane, 'glazing')
        band(face, left, right, low - 0.094, low + 0.08, depth - 0.01, 0.057, punched ? coal : bronze)
        band(face, left, right, high - 0.102, high + 0.013, depth - 0.01, -0.038, coal)
        const panes = stone ? 2 : punched ? 3 : 4
        for (let k = 0; k <= panes; k++) {
          const m = lerp(left, right, k / panes)
          band(face, m - 0.036, m + 0.036, low, high, depth - 0.022, depth + 0.12, coal)
        }
        band(face, left, right, high - 0.59, high - 0.515, depth - 0.02, depth + 0.138, coal)
        if (!punched)
          band(face, left, right, high - 0.17, high - 0.108, depth + 0.09, depth + 0.15, 0xffdfab, 'light')
      }
    }
  }
  // Triangulate the stepped roof as a concave polygon to leave the yard open.
  function cap(faces, y, tint) {
    const ring = courtOutline(faces)
    const points = ring.map(([x, z]) => new T.Vector2(x, z))
    for (const [i, j, k] of T.ShapeUtils.triangulateShape(points, [])) {
      b.sheet('metal', tint, 1, 1, (u, v) => {
        const [x, z] = ring[v ? j : u ? k : i]
        return [x, y, z]
      })
    }
  }
  function terrace(face, y) {
    const posts = Math.ceil(face.length / 2)
    for (let i = 0; i < posts; i++) {
      const x = (i * face.length) / posts
      band(face, x, x + 0.052, y, y + 0.92, -0.33, -0.27, coal)
    }
    for (const r of [0.37, 0.64, 0.91]) run(face, y + r, 0.044, -0.26, bronze)
  }
  const lower = courtWalls()
  const annex = lower.filter((face) => face.wing)
  for (const face of lower) {
    if (face.wing) continue
    const count = Math.max(1, Math.round(face.length / 5.45))
    for (let i = 0; i < count; i++) arch(face, i, count)
    slab(face, 5.04, 0.22, -1.04, 0.24, capstone)
    run(face, 5.042, 0.104, 0.26, warm, 'light')
    slab(face, 5.26, 0.14, -0.52, 0.13, shadeBrick)
    windows(face, 5.4, 3, 3.92, 'brick')
    slab(face, 17.16, 0.32, -0.48, 0.18, shadeBrick)
    run(face, 17.19, 0.143, 0.22, warm, 'light')
    slab(face, 17.48, 0.13, -0.27, 0.27, capstone)
    terrace(face, 17.61)
  }
  cap(lower, 17.58, 0x756d62)
  // The two step-backs each carry a wraparound metal canopy. Light sources
  // sit under the projecting top coping rather than in the masonry.
  for (const [inset, y] of [
    [1.92, 17.57],
    [3.55, 21.94],
  ]) {
    const faces = courtWalls(inset)
    for (const face of faces) {
      if (face.wing) continue
      if (face.reveal) {
        run(face, y, 4.39, 0, shadeBrick, 'brick')
        continue
      }
      windows(face, y, 1, 3.96, 'gallery')
      slab(face, y + 3.96, 0.28, -0.42, 0.62, 0x9e7958)
      run(face, y + 4.0, 0.151, 0.65, 0xffcf93, 'light')
      slab(face, y + 4.24, 0.15, -0.27, 0.71, limestone)
      if (inset < 3) terrace(face, y + 4.39)
    }
    cap(faces, y + 4.36, 0x565955)
  }

  // The pale wing follows the rounded end and returns into the court.
  for (const face of annex) {
    windows(face, 0, 6, 4.34, 'stone')
    for (const y of [4.34, 13.02, 21.7, 26.04]) {
      slab(face, y - 0.13, 0.215, -0.45, 0.28, capstone)
      run(face, y - 0.105, 0.132, 0.303, 0xffca87, 'light')
    }
    slab(face, 26.125, 0.57, -0.48, 0.12, limestone)
    slab(face, 26.695, 0.19, -0.4, 0.33, ivory)
    run(face, 26.72, 0.123, 0.362, 0xffdfad, 'light')
  }
  for (const face of annex.filter((f) => !f.radius && f.length > 22)) {
    const bay = face.length / Math.round(face.length / 3.35)
    const door = bay * 3.5
    // The recessed entry has a double bronze frame and a lit projecting lip.
    for (const side of [-1, 1]) {
      const jamb = door + side * 1.18,
        handle = door + side * 0.16
      band(face, jamb - 0.065, jamb + 0.065, 0.18, 3.07, -0.64, -0.14, bronze)
      band(face, handle - 0.033, handle + 0.033, 1.01, 2.04, -0.64, -0.22, 0xe9bb73)
    }
    band(face, door - 1.27, door + 1.27, 2.93, 3.07, -0.68, -0.12, bronze)
    band(face, door - bay * 1.5, door + bay * 1.5, 3.65, 3.87, -0.11, 0.53, zinc)
    band(face, door - bay * 1.5, door + bay * 1.5, 3.665, 3.738, 0.57, 0.57, 0xffdfab, 'light')
  }
  const paleRoof = courtWalls(3.55).filter((f) => f.wing || f.reveal)
  cap(paleRoof, 26.81, 0x60605e)
  for (const face of paleRoof) if (face.reveal) run(face, 26.3, 0.57, 0, limestone, 'stone')
  const edge = paleRoof.at(-1)
  const a = edge.at(edge.length, 26.25),
    c = paleRoof[0].at(0, 26.25)
  b.sheet('metal', limestone, 1, 1, (u, v) => [lerp(a[0], c[0], u), 26.25 + 0.56 * v, lerp(a[2], c[2], u)])

  // A raised, curved roof lantern follows the outside arc. Its inner rim
  // remains on the roof, so the open court is visible from above.
  const sweep = lower[0]
  const roof = (u, v, y) => sweep.at(sweep.length * (0.043 + 0.914 * u), y, -6.5 - 11.2 * v)
  for (const side of [0, 1]) {
    b.sheet('glazing', 0x253746, 82, 1, (u, v) => [...roof(u, side, 26.28 + 0.985 * v), u * 24, v])
    b.sheet('metal', bronze, 82, 1, (u, v) => roof(u, side, 27.265 + 0.235 * v))
    b.sheet('light', warm, 82, 1, (u, v) => roof(u, side === 1 ? 1.003 : -0.003, 27.26 + 0.085 * v))
    b.sheet('metal', zinc, 1, 1, (u, v) => roof(side, u, 26.28 + 1.22 * v))
    for (let j = 0; j <= 36; j++) {
      b.sheet('metal', bronze, 1, 1, (u, v) =>
        roof(j / 36 + u * 0.0011, side === 1 ? 1.005 : -0.005, 26.28 + 1.03 * v),
      )
    }
  }
  b.sheet('metal', 0x97968b, 82, 1, (u, v) => roof(u, v, 27.5))

  // Clerestories along the two straight wings stay parallel to the facade.
  for (const face of lower.filter((f) => !f.radius && f.length > 40)) {
    const level = face.wing ? 26.81 : 26.3
    const count = Math.floor((face.length - 11) / 6)
    for (let i = 0; i < count; i++) {
      const panel = (u, v, y) => face.at(5 + 6 * i + 5.25 * u, y, -9 - v * 5.4)
      b.sheet('metal', 0x476177, 1, 1, (u, v) => panel(u, v, level + 0.33 + v * 0.29))
      for (const side of [0, 1]) {
        b.sheet('metal', zinc, 1, 1, (u, v) => panel(side, u, level + (0.33 + u * 0.29) * v))
        b.sheet('metal', 0x938d80, 1, 1, (u, v) => panel(u, side, level + (0.33 + side * 0.29) * v))
      }
      for (let j = 1; j < 4; j++) {
        b.sheet('metal', 0xc4bfb7, 1, 1, (u, v) => panel(j / 4 + u * 0.02, v, level + 0.37 + v * 0.29))
      }
    }
  }
}

export function buildLandmarks(scene, buildings) {
  const surface = (roughness, metalness, map = null) =>
    new T.MeshStandardMaterial({
      roughness,
      metalness,
      map,
      vertexColors: true,
      side: T.DoubleSide,
    })
  const materials = {
    shell: surface(0.68, 0.03, cladding()),
    glazing: exteriorGlass('office'),
    meeting: exteriorGlass('meeting'),
    light: trimLight(),
    metal: surface(0.56, 0.15),
    brick: masonryFinish(true),
    stone: masonryFinish(),
  }
  for (const { style, x, z, w, d, h, yaw } of buildings) {
    if (style !== 'pearl' && style !== 'crescent') continue
    const b = new Facade(),
      group = new T.Group()
    if (style === 'pearl') {
      pearl(b, w, d, h)
      group.name = '湖景胶囊会议中心'
      group.scale.set(w / 36, h / 14, d / 19)
    } else {
      crescent(b)
      group.name = '弧岸楼'
      group.scale.set(w / courtWidth, h / 27.5, d / courtDepth)
    }
    b.finish(group, materials)
    group.rotation.y = yaw
    group.position.set(x, 0, z)
    scene.add(group)
  }
}

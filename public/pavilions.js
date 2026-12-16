// The waterfront halls use their own sections and roof profiles. Build them
// into the same district buffers as the surrounding streets.
import * as T from 'three'
import { dusk } from './daylight.js'

const tau = Math.PI * 2
const chalk = 0xf8f6ed,
  bronze = 0xb7814d,
  amber = 0xffcb83,
  nickel = 0xc6cace
const steel = 0x253440,
  tint = 0xabcbd9
const { cos, sin, abs, sqrt, max, min } = Math

function local(block, lot, angle = 0) {
  block.x = lot.x
  block.z = lot.z
  const a = lot.yaw + angle
  block.axis = [cos(a), sin(a)]
}

function beam(b, p, q, width, color, finish = 'metal') {
  const axis = new T.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize()
  const u = new T.Vector3(0, 1, 0)
  if (abs(axis.y) > 0.98) u.set(0, 0, 1)
  u.cross(axis)
    .normalize()
    .multiplyScalar(width * 0.5)
  const v = axis.clone().cross(u)
  const point = (a, i) => {
    const s = i === 1 || i === 2 ? 1 : -1,
      t = i > 1 ? 1 : -1
    return [a[0] + s * u.x + t * v.x, a[1] + s * u.y + t * v.y, a[2] + s * u.z + t * v.z]
  }
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4
    b.quad(finish, color, point(p, i), point(p, j), point(q, j), point(q, i))
  }
}
function ring(b, at, n, finish, color, repeat = 1, rows = 1) {
  for (let i = 0; i < n; i++) {
    const a = (i * tau) / n,
      c = ((i + 1) * tau) / n
    b.quad(finish, color, at(a, 0), at(c, 0), at(c, 1), at(a, 1), [
      (i * repeat) / n,
      0,
      ((i + 1) * repeat) / n,
      rows,
    ])
  }
}
function cornice(b, x, z, r, y, h, d, color, finish = 'metal', n = 72) {
  const point = (a, rr, yy) => [x + rr * sin(a), yy, z + rr * cos(a)]
  ring(b, (a, t) => point(a, r, y + h * t), n, finish, color)
  if (r === d) {
    const top = [x, y + h, z],
      bottom = [x, y, z]
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n,
        c = ((i + 1) * tau) / n
      b.quad(finish, color, point(a, r, y + h), point(c, r, y + h), top, top)
      b.quad(finish, color, point(c, r, y), point(a, r, y), bottom, bottom)
    }
  } else {
    ring(b, (a, t) => point(a, r - t * d, y + h), n, finish, color)
    ring(b, (a, t) => point(a, r - d + t * d, y), n, finish, color)
  }
}

const shellRibs = 40,
  shellFacetsPerBay = 3

// H6. The lowest part of the rolled eave faces the track on the +X bank,
// towards +Z. The opposite return is shallower and offset from that axis.
function shell(b, lot) {
  local(b, lot)
  const rx = lot.w / 2,
    rz = lot.d / 2,
    n = shellRibs * shellFacetsPerBay
  // Use ellipse coordinates throughout so resizing the lot keeps the roll,
  // the rising tip and the glazed strips on a single continuous surface.
  const height = (x, z) => {
    const crown = sqrt(max(0, 1 - x * x - z * z))
    const low = max(0, 0.8 * x + 0.6 * z - 1.55 * (z * crown) ** 2),
      wing = max(0, 0.6 * x - 0.8 * z) * max(0, x),
      back = max(0, -0.93 * x - 0.37 * z)
    const rise = (0.044 + 0.08 * max(0, z) ** 2) * crown + 0.102 * max(0, -z) ** 7
    return lot.h * (1.025 + rise - 0.033 * z - 0.58 * low ** 2.5 - 0.3 * wing ** 2 - 0.36 * back ** 3)
  }
  const lip = (a) => height(sin(a), cos(a))
  const rim = (a, r, y) => [rx * sin(a) * r, y, rz * cos(a) * r]
  const white = 0xfffefa,
    pearl = 0xdbe2e5,
    sill = 0.48,
    soffit = 0.94

  // Ceramic UVs carry two light levels: cool on the fins, warmer on the
  // steps. Each tread picks up the wash from the riser behind it.
  for (let i = 0; i < 3; i++) {
    const r = 1 - i * 0.023,
      h = sill / 3
    const width = i === 2 ? r - 0.8 : 0.023
    ring(b, (a, t) => rim(a, r, (i + t) * h), n, 'shellCeramic', i ? white : pearl, 0, i === 1 ? 0.87 : 0.31)
    ring(b, (a, t) => rim(a, r - t * width, (i + 1) * h), n, 'shellCeramic', white, 0, i === 2 ? 0.46 : 0.23)
  }
  // The sign of V distinguishes sill from head. Its magnitude gives the
  // local height at both vertices, keeping the inner gallery level across
  // the diagonal of each trapezoidal pane.
  for (let i = 0; i < n; i++) {
    const a = (i * tau) / n,
      c = ((i + 1) * tau) / n,
      left = lip(a) - soffit - sill,
      right = lip(c) - soffit - sill,
      u = i / shellFacetsPerBay,
      v = (i + 1) / shellFacetsPerBay
    b.quad(
      'shellGlass',
      0x8cb8be,
      rim(a, 0.8, sill),
      rim(c, 0.8, sill),
      rim(c, 0.862, sill + right),
      rim(a, 0.862, sill + left),
      [u, -left, v, -right, v, right, u, left],
    )
  }
  ring(b, (a, t) => rim(a, 0.862 + 0.12 * t, lip(a) - soffit), n, 'metal', 0xb2bbbe)
  ring(b, (a, t) => rim(a, 0.982, lip(a) - soffit + 0.04 * t), n, 'shellCeramic', white, 0, 0.98)
  for (let i = 0; i < 3; i++) {
    const r = 1 - 0.006 * i,
      fall = 0.3 * i
    ring(b, (a, t) => rim(a, r, lip(a) - fall - 0.2 * (1 - t)), n, 'porcelain', white)
    ring(b, (a, t) => rim(a, r - 0.006 * (1 - t), lip(a) - fall - 0.3 + 0.1 * t), n, 'metal', 0x84939b)
  }

  // Seat the curved heads just inside the faceted soffit. Its chords
  // depart from the analytic eave by up to 0.016 at the rib corners.
  const seat = 0.0015 * lot.h
  const faceLight = [
    [1, 1],
    [0.48, 0.11],
    [0.07, 0.07],
    [0.11, 0.48],
  ]
  const wash = (t) => 0.83 + 0.3 * (2 * t - 1) ** 2
  for (let i = 0; i < shellRibs; i++) {
    const angle = (i * tau) / shellRibs
    const section = (t) => {
      const half = 0.01 + 0.005 * t * t,
        inner = 0.816 + 0.038 * t + 0.084 * t * t,
        outer = 0.837 + 0.047 * t + 0.093 * t * t
      const at = (a, r) => rim(a, r, sill + t * (lip(a) - soffit + seat - sill))
      return [
        at(angle - half, outer),
        at(angle + half, outer),
        at(angle + half, inner),
        at(angle - half, inner),
      ]
    }
    let p = section(0)
    for (let j = 1; j <= 7; j++) {
      const q = section(j / 7),
        low = wash((j - 1) / 7),
        high = wash(j / 7)
      for (let k = 0; k < 4; k++) {
        const next = (k + 1) % 4,
          [left, right] = faceLight[k]
        const uv = [left * low, 0, right * low, 0, right * high, 0, left * high, 0]
        b.quad('shellCeramic', k === 0 ? white : pearl, p[k], p[next], q[next], q[k], uv)
      }
      p = q
    }
  }

  // Slice the roof along X, from one exact eave sample to its mirror.
  // The thirteen split rooflights replace strips of skin, so the glazed
  // flanks and white caps share edges even as their height fades to zero.
  const steps = 40
  const row = (i) => {
    const a = (i * tau) / n,
      z = cos(a)
    return Array.from({ length: steps + 1 }, (_, j) => {
      const x = -sin(a) * cos((j * Math.PI) / steps)
      return [x * rx, height(x, z), z * rz]
    })
  }
  const lift = Array.from({ length: steps + 1 }, (_, j) => {
    const t = abs(cos((j * Math.PI) / steps))
    return 0.56 * max(0, min(1, (t - 0.08) / 0.15, (0.9 - t) / 0.15))
  })
  const flank = (p, q, h) => {
    if (!h) return p
    return [p[0] + 0.23 * (q[0] - p[0]), p[1] + 0.23 * (q[1] - p[1]) + h, p[2] + 0.23 * (q[2] - p[2])]
  }
  // Each glazed flank ends in a single triangle at the foot of the strip.
  const pane = (p, q, u, v) => {
    if (p === v) b.quad('roofGlass', 0x7293a1, p, q, u, u)
    else if (q === u) b.quad('roofGlass', 0x7293a1, p, q, v, v)
    else b.quad('roofGlass', 0x7293a1, p, q, u, v)
  }
  const roof = (tone, a, c, d, e) => b.quad('shellCeramic', tone, a, c, d, e, [0, 0, 0, 0])
  const start = [0, lip(0), rz],
    end = [0, lip(Math.PI), -rz]
  let p = row(1)
  for (let j = 0; j < steps; j++) roof(pearl, start, p[j + 1], p[j], p[j])
  for (let i = 1; i < n / 2 - 1; i++) {
    const q = row(i + 1),
      strip = i >= 14 && i <= 38 && i % 2 === 0
    for (let j = 0; j < steps; j++) {
      const a = p[j],
        c = p[j + 1],
        d = q[j + 1],
        e = q[j]
      if (!strip || (!lift[j] && !lift[j + 1])) {
        roof(pearl, a, c, d, e)
        continue
      }
      const u = flank(a, e, lift[j]),
        v = flank(c, d, lift[j + 1]),
        w = flank(d, c, lift[j + 1]),
        x = flank(e, a, lift[j])
      pane(a, c, v, u)
      roof(white, u, v, w, x)
      pane(x, w, d, e)
    }
    p = q
  }
  for (let j = 0; j < steps; j++) roof(pearl, p[j], p[j + 1], end, end)
}

// Bronze ribs meet at a small lantern. The gold mesh is distinct from the
// darker glass panes so both sun and the illuminated frame read at night.
function cupola(b, x, z, base, r, rise) {
  const n = 32
  const point = (a, f, extra = 0) => {
    const t = f * 1.48,
      radius = r * cos(t) + extra
    return [x + radius * sin(a + f * 0.17), base + rise * sin(t), z + radius * cos(a + f * 0.17)]
  }
  for (let j = 0; j < 10; j++) {
    ring(b, (a, t) => point(a, (j + t) / 10), n, 'roofGlass', 0x95c1ce)
    ring(b, (a, t) => point(a, (j + 0.06 * t) / 10, 0.045), n, 'metal', 0xcfaa78)
    for (let i = 0; i < n; i++) {
      const a = (i * tau) / n
      const p = point(a, j / 10, 0.05),
        q = point(a, (j + 1) / 10, 0.05)
      beam(b, p, q, i % 4 ? 0.077 : 0.156, bronze)
      if (i % 2 === 0) beam(b, point(a, j / 10, 0.15), point(a, (j + 1) / 10, 0.15), 0.046, amber, 'light')
      if (j < 7) beam(b, p, point(a + tau / n, (j + 1) / 10, 0.04), 0.032, bronze)
    }
  }
  cornice(b, x, z, r + 0.35, base - 0.26, 0.4, 0.75, bronze)
  cornice(b, x, z, r + 0.38, base - 0.07, 0.052, 0.07, amber, 'light')
  cornice(b, x, z, r * 0.14, base + rise * 0.99, 0.4, r * 0.14, bronze, 'metal', 24)
  b.box(x, base + rise + 0.99, z, 0.16, 1.55, 0.16, bronze, 'metal')
}

function rotunda(b, lot, entrance, arch) {
  const { w, d, h } = lot,
    top = h - 1.7
  for (let i = 0; i < 4; i++) {
    local(b, lot, (i * tau) / 4)
    const width = i % 2 ? d : w,
      depth = (i % 2 ? w : d) / 2
    b.panel(0, top * 0.5, depth - 1.1, width - 2, top, 0xebb678, 'stone', [0, 0, width / 4, top / 4])
    b.trim(0, 0.29, depth - 1.2, width, 0.56, 1.24, 0x998476)
    const pitch = (width - 1.35) / 9
    for (let j = 0; j < 9; j++) {
      const cx = (j - 4) * pitch
      for (let k = 0; k < 2; k++) {
        const low = k === 0 ? 0.65 : top * 0.5 + 0.48
        const head = (k + 1) * top * 0.5 - 0.76 - (k ? 1.52 : 0.35)
        b.panel(cx, (head + low) / 2, depth - 1.02, pitch - 0.42, head - low, tint, 'bays', [
          j + 3,
          0,
          j + 4,
          1,
        ])
        if (k) arch(b, cx, head, depth - 1, pitch - 0.42, 1.52, chalk, tint, 16)
        if (j === 4 && !k) entrance(b, cx, depth - 0.98, pitch - 0.45, 'classic')
        if (!k) {
          const x = cx - pitch / 2
          b.post(x, top * 0.5, depth - 1, 0.55, top, 1, chalk, 'stone')
          b.post(x, top * 0.5, depth + 0.004, 0.08, top - 0.8, 0.036, amber, 'light')
        }
      }
    }
    b.post(pitch * 4.5, top * 0.5, depth - 1, 0.55, top, 1, chalk, 'stone')
    for (const y of [top * 0.5, top]) {
      b.trim(0, y, depth - 1, width + 0.3, 0.75, 1.3, 0xde9456)
      b.trim(0, y + 0.39, depth - 0.15, width + 1, 0.126, 0.75, chalk)
      b.panel(0, y + 0.07, depth + 0.31, width + 0.3, 0.099, 0xffd979, 'light')
    }
  }
  local(b, lot)
  b.box(0, top + 0.58, 0, w + 0.55, 0.4, d + 0.55, 0xb99171)
  b.box(0, top + 1, 0, w - 3, 1, d - 3, 0xd29b56)
  cupola(b, 0, 0, h - 0.22, min(w, d) * 0.346, 8.7)
}

// A repeating diamond roof, with genuine valley and hip edges. The four
// elevations carry the triangular fold down into the timber mullions.
function glassMarket(b, lot, entrance) {
  const { w, d, h } = lot
  const count = 12,
    across = 4,
    px = d / count,
    pz = w / across,
    eave = h - 4.85
  const timber = 0x9d643b,
    oak = 0xcca06b,
    finished = 0xf6d2a1
  for (let i = 0; i < 4; i++) {
    local(b, lot, -Math.PI / 2 + (i * Math.PI) / 2)
    const n = i % 2 ? across : count,
      size = i % 2 ? pz : px,
      edge = (i % 2 ? d : w) / 2
    b.box(0, 0.34, edge - 0.23, n * size, 0.68, 0.56, 0x817569, 'stone')
    for (let j = 0; j < n; j++) {
      const x = (j - n / 2 + 0.5) * size
      const a = x - size / 2,
        c = x + size / 2,
        z = edge + 0.03
      b.panel(x, (eave + 0.65) / 2, edge - 0.19, size, eave - 0.65, 0xb8deef, 'bays', [
        j * 2,
        0,
        j * 2 + 2,
        2,
      ])
      const peak = [x, h, z],
        right = [c, eave, z]
      b.quad('roofGlass', 0x567088, [a, eave, z], right, peak, peak)
      for (const mx of [a, c]) beam(b, [mx, eave, z + 0.09], [x, h + 0.06, z + 0.09], 0.317, oak)
      for (let k = 0; k < 6; k++) {
        const u = a + (k * size) / 6,
          y = eave + (h - eave) * (1 - abs(k / 3 - 1))
        b.post(u, (y + 0.49) / 2, z - 0.23, k ? 0.113 : 0.4, y - 0.49, k ? 0.29 : 0.59, k ? bronze : timber)
        if (!k) b.post(u, (eave + 0.48) / 2, z + 0.362, 0.08, eave - 0.48, 0.025, finished, 'light')
      }
      for (const y of [4.4, 8.68, eave]) {
        b.trim(x, y, z - 0.19, size, 0.16, 0.31, timber)
        if (y === 4.4) b.panel(x, y - 0.094, z + 0.13, size, 0.044, amber, 'light')
      }
      if (j % 4 === 1) entrance(b, x, z + 0.09, 3.45, 'glass')
    }
  }
  local(b, lot, -Math.PI / 2)
  for (let i = 0; i < count; i++)
    for (let j = 0; j < across; j++) {
      const x = (i - count / 2) * px,
        z = (j - across / 2) * pz
      const centre = [x + px / 2, eave + 1.05, z + pz / 2]
      const border = [
        [x, eave, z],
        [x + px / 2, h, z],
        [x + px, eave, z],
        [x + px, h, z + pz / 2],
        [x + px, eave, z + pz],
        [x + px / 2, h, z + pz],
        [x, eave, z + pz],
        [x, h, z + pz / 2],
      ]
      for (let k = 0; k < 8; k++) {
        const p = border[k],
          q = border[(k + 1) % 8]
        b.quad('roofGlass', k % 2 ? 0x536779 : 0x81939c, q, p, centre, centre)
        beam(b, p, centre, 0.115, steel)
        beam(b, p, q, 0.15, steel)
        if (k % 2 === 0)
          beam(
            b,
            centre,
            p.map((v, c) => (v + q[c]) * 0.5),
            0.04,
            nickel,
          )
      }
    }
}

// D7 has a curved, light-coloured roof in both the visitor diagram and the
// westward aerial. The lower storey follows the entire splayed footprint.
function barrelHall(b, lot, entrance) {
  const { ring: base, h } = lot
  const belt = 3.85,
    span = 38.3,
    depth = 21.22
  const flank = 0x556774
  for (let i = 0; i < base.length; i++) {
    const [x, z] = base[i],
      [u, v] = base[(i + 1) % base.length]
    const length = Math.hypot(x - u, z - v)
    b.axis = [(u - x) / length, (z - v) / length]
    b.x = (x + u) * 0.5
    b.z = (z + v) * 0.5
    b.panel(0, belt / 2, 0, length, belt, flank, 'stone', [0, 0, length / 4, 1])
    const bays = Math.max(2, Math.round(length / 3.9)),
      pitch = length / bays
    for (let j = 0; j < bays; j++) {
      const mid = (j - (bays - 1) / 2) * pitch
      if (length > 74 && Math.abs(mid) < 2.15) entrance(b, mid, 0.018, pitch - 0.08, 'glass')
      else b.panel(mid, 1.94, 0.025, pitch - 0.17, 3.29, 0xb0cbd3, 'bays', [j, 0, j + 1, 1])
      b.post(mid - pitch / 2 + 0.07, 1.9, 0.02, 0.12, 3.8, 0.18, nickel, 'metal')
    }
    b.trim(0, belt - 0.08, -0.2, length + 0.4, 0.28, 0.98, chalk)
    b.panel(0, belt - 0.255, 0.73, length, 0.054, amber, 'light')
    b.trim(0, 0.155, 0, length, 0.31, 0.24, 0xb4b9b4, 'stone')
  }
  // Close the slab over both triangular ends.
  local(b, lot)
  const point = (i) => [base[i][0] - lot.x, belt, base[i][1] - lot.z]
  for (let i = 0; i < base.length; i++) {
    const c = [0, belt, 0]
    b.quad('metal', 0xa6a59e, point(i), point((i + 1) % base.length), c, c)
  }
  local(b, lot, -Math.PI / 2)
  b.z = 191.3
  // Cross-section samples have a common step for the ridge, the strip
  // skylights, the stone reveal and the bronze cap of each glazing bay.
  const surface = (x, z, shift = 0) => [x, belt + 0.63 + (h - belt - 0.74) * (1 - (x / span) ** 2) + shift, z]
  const n = 64
  for (let i = 0; i < n; i++) {
    const a = span * ((2 * i) / n - 1),
      c = span * ((2 * (i + 1)) / n - 1)
    for (let k = 0; k < 7; k++) {
      const st = depth * (k / 3.5 - 1),
        en = depth * ((k + 1) / 3.5 - 1)
      const light = k === 2 || k === 4
      const A = surface(a, st),
        B = surface(c, st),
        C = surface(c, en),
        D = surface(a, en)
      b.quad(light ? 'roofGlass' : 'porcelain', light ? 0x466573 : 0xdcdcd7, A, D, C, B)
      if (k !== 0) beam(b, A, B, 0.077, 0x87929d)
    }
    if (i % 2 === 0) beam(b, surface(a, -depth), surface(a, depth), 0.052, 0x78818b)
    for (const side of [-1, 1]) {
      const z = depth * side
      const p = surface(a, z, -0.61),
        q = surface(c, z, -0.61)
      const edge = side > 0
      b.quad('bays', 0xa6bbc2, [a, belt, z], [c, belt, z], q, p, [
        i / 4,
        1,
        (i + 1) / 4,
        1,
        (i + 1) / 4,
        1 + (q[1] - belt) / 5.7,
        i / 4,
        1 + (p[1] - belt) / 5.7,
      ])
      const outer = z + side * 0.62
      const v = surface(a, outer, -0.61),
        w = surface(c, outer, -0.61)
      b.quad('porcelain', chalk, v, w, surface(c, outer), surface(a, outer))
      b.quad('metal', 0x856243, p, q, w, v)
      b.quad('porcelain', chalk, surface(a, z), surface(c, z), surface(c, outer), surface(a, outer))
      beam(b, v, w, 0.081, amber, 'light')
      if (i % 2 === 0 && i > 0) {
        const high = p[1] - belt
        b.box(
          a,
          belt + high / 2,
          z + 0.09 * side,
          i % 8 ? 0.112 : 0.22,
          high,
          0.26,
          edge ? 0x454e51 : steel,
          'metal',
        )
        if (i % 8 === 0) b.box(a, belt + high / 2, z + 0.23 * side, 0.029, high, 0.03, amber, 'light')
      }
    }
  }
  for (const side of [-1, 1]) b.box(span * side, belt + 0.32, 0, 0.38, 0.74, depth * 2 + 0.7, chalk)
}

// The terracotta stepped tower rises out of the southern courtyard block.
// Keep the small crown within the roof plate so the paths below stay open.
function peakTower(b, lot) {
  const top = lot.h + 13.6
  for (let k = 0; k < 4; k++) {
    local(b, lot, -Math.PI / 6 + (k * Math.PI) / 2)
    b.x = 294
    b.z = 507
    const width = 15.6,
      z = width * 0.5,
      mid = (lot.h + top - 0.59) * 0.5
    b.panel(0, mid, z, width, top - lot.h + 0.59, 0xdc7952, 'brick', [0, 0, 4.5, 4.3])
    for (let i = -2; i <= 2; i++) {
      const x = i * 2.58
      b.panel(x, mid, z + 0.03, 2.16, top - lot.h - 0.73, 0xc1d1d6, 'bays', [i + 2, 5, i + 3, 8])
      b.post(x - 1.21, mid, z + 0.05, 0.19, top - lot.h, 0.26, 0xe39563)
      b.panel(x - 1.21, mid, z + 0.314, 0.038, top - lot.h - 0.31, 0xffc876, 'light')
    }
    for (let j = 0; j <= 3; j++) {
      const y = lot.h + (top - lot.h) * (j / 3)
      b.trim(0, y, z + 0.07, width + 0.2, 0.23, 0.29, j === 3 ? chalk : 0x9b5034)
    }
    b.trim(0, top - 0.48, z, width + 0.64, 0.18, 0.48, 0x552e23)
    b.panel(0, top - 0.44, z + 0.49, width + 0.56, 0.08, 0xffd888, 'light')
    b.post(-7.46, mid, z, 0.46, top - lot.h + 0.4, 0.47, chalk, 'stone')
  }
  b.box(0, top + 0.24, 0, 16.8, 0.4, 16.8, 0xebe2d6)
  b.box(0, top + 0.59, 0, 12.4, 0.37, 12.4, 0x4c5d69)
  for (let k = -4; k <= 4; k++) b.box(0, top + 0.81, k * 1.23, 11.7, 0.11, 1, 0x3f5165, 'roofGlass')
}

export function pavilionMaterials() {
  const metal = new T.MeshStandardMaterial({
    metalness: 0.58,
    roughness: 0.31,
    vertexColors: true,
    side: T.DoubleSide,
  })
  const porcelain = new T.MeshStandardMaterial({
    metalness: 0.15,
    roughness: 0.34,
    vertexColors: true,
    side: T.DoubleSide,
  })
  const roofGlass = new T.MeshStandardMaterial({
    metalness: 0.53,
    roughness: 0.16,
    vertexColors: true,
    side: T.DoubleSide,
  })
  // Both H6 finishes use the campus clock. No additional light objects or
  // transparent passes are needed for the reflected hall and its terrace.
  function shellFinish(name, material, lighting) {
    material.customProgramCacheKey = () => name
    material.onBeforeCompile = (shader) => {
      shader.uniforms.night = dusk
      shader.vertexShader =
        'varying vec3 vShell;\n' +
        shader.vertexShader.replace(
          '#include <uv_vertex>',
          '#include <uv_vertex>\nvShell=vec3(uv,abs(uv.y));',
        )
      shader.fragmentShader =
        'uniform float night; varying vec3 vShell;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          '{\n' + lighting + '\n}\n#include <opaque_fragment>',
        )
    }
    return material
  }
  const shellCeramic = shellFinish(
    'shell-ceramic',
    porcelain.clone(),
    /* glsl */ `
    vec3 fins=vec3(.80,.93,1.06)*vShell.x;
    vec3 steps=vec3(1.,.81,.60)*vShell.y;
    outgoingLight=mix(outgoingLight,outgoingLight*vec3(.52,.62,.73)+fins+steps,night);
  `,
  )
  const shellGlass = shellFinish(
    'shell-glass',
    new T.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.18,
      roughness: 0.16,
      side: T.DoubleSide,
    }),
    /* glsl */ `
    // The recessed gallery is 5.2 deep, with 3.9-wide bays. Unlike the
    // ceiling, both the sightline and back wall are measured from the sill.
    vec2 size=vec2(3.9,vShell.z);
    vec2 paneUV=vec2(vShell.x,.5+.5*vShell.y/vShell.z);
    vec2 pixel=fwidth(paneUV);
    vec3 eye=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
    vec3 wn=inverseTransformDirection(normal,viewMatrix);
    // Restore the change of normal across each flat mesh facet, otherwise
    // the rear colonnade jumps at the joints as the train passes.
    float turn=(fract(vShell.x*${shellFacetsPerBay}.0)-.5)*${tau / (shellRibs * shellFacetsPerBay)};
    vec3 tangent=normalize(vec3(wn.z,0.,-wn.x));
    wn=normalize(wn+tangent*turn);
    vec3 right=normalize(vec3(wn.z,0.,-wn.x));
    float facing=clamp(dot(eye,wn),.09,1.);
    vec2 slope=-vec2(dot(eye,right),eye.y)/(facing*size);
    float vertical=mix(paneUV.y,1.-paneUV.y,step(0.,slope.y))/max(abs(slope.y),.00001);
    float depth=min(5.2,vertical);
    vec2 hit=paneUV+depth*slope;
    float floorHit=step(vertical,5.2)*step(slope.y,0.);
    float ceiling=step(vertical,5.2)*step(0.,slope.y);

    // Warm pools of light span several bays. Columns and ceiling strips
    // are behind the curved curtain wall, independent of its mullions.
    vec2 aa=clamp(pixel*(.5+.07*depth)/max(.4,facing),.001,.2);
    float column=abs(fract(hit.x+.5)-.5);
    float pier=1.-smoothstep(.054-aa.x,.054+aa.x,column);
    float lightSlot=1.-smoothstep(.012-aa.y,.012+aa.y,abs(hit.y-.84));
    float warm=.5+.5*cos(hit.x*${(5 * tau) / shellRibs});
    vec3 lamp=mix(vec3(.92,.97,1.),vec3(1.,.76,.50),warm);
    float wash=.32+.24*hit.y+.25*smoothstep(.52,.9,hit.y);
    vec3 wall=mix(vec3(.062,.095,.106)*(.61+.64*hit.y),lamp*wash,night);
    wall+=lamp*lightSlot*(.06+.72*night);
    float architrave=1.-smoothstep(2.5-aa.y*size.y,2.5+aa.y*size.y,hit.y*size.y);
    float aisle=architrave*smoothstep(.086-aa.x,.086+aa.x,column);
    wall*=1.-.41*aisle;
    wall*=1.-.70*pier;
    float rail=abs(fract(depth/2.25)-.5);
    float strip=1.-smoothstep(.034-aa.x,.034+aa.x,rail);
    vec3 soffit=lamp*(.15+.38*night+strip*(.18+.75*night));
    vec3 inside=mix(wall,soffit,ceiling);
    inside=mix(inside,lamp*(.058+.095*night),floorHit);

    vec3 sky=vec3(.14,.22,.28);
    #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
      sky=textureCubeUV(envMap,envMapRotation*reflect(-eye,wn),.10).rgb;
    #endif
    vec3 reflected=sky*diffuseColor.rgb*(1.-.88*night);
    float fresnel=.34-.16*night+.57*pow(1.-facing,4.);
    vec3 pane=mix(inside,reflected,fresnel)+totalSpecular*.25;
    vec2 margin=abs(fract(paneUV*vec2(2.,1.)+.5)-.5)*size*vec2(.5,1.);
    float px=max(.001,.5*pixel.x*size.x);
    float joint=1.-smoothstep(.036-px,.036+px,min(margin.x,margin.y));
    outgoingLight=mix(pane,vec3(.022,.038,.045)+totalSpecular*.13,joint*min(1.,.036/px));
  `,
  )
  return { metal, porcelain, roofGlass, shellCeramic, shellGlass }
}
export function buildPavilion(b, lot, entrance, arch) {
  switch (lot.style) {
    case 'vault':
      if (lot.district !== 'D') return false
      barrelHall(b, lot, entrance)
      break
    case 'shell':
      shell(b, lot)
      break
    case 'rotunda':
      rotunda(b, lot, entrance, arch)
      break
    case 'gables':
      glassMarket(b, lot, entrance)
      break
    default:
      return false
  }
  return true
}
export function crown(b, lot) {
  local(b, lot)
  switch (lot.style) {
    case 'towercourt':
      if (lot.z < 525) peakTower(b, lot)
      break
    case 'dome':
      cupola(b, 119.35 - lot.x, -170.05 - lot.z, lot.h + 1.45, 10.6, 7.65)
      break
    case 'cupola':
      cupola(b, -3, 7, lot.h + 0.28, 11.5, 9.5)
      break
    case 'lantern':
      cupola(b, 0, 0, lot.h + 0.08, 10.3, 6.7)
      break
  }
}

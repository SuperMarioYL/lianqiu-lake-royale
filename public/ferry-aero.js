import * as T from 'three'
import { shellUV, foilUV, podUV } from './ferry-finish.js'
import {
  Panels,
  PI,
  cos,
  sin,
  lerp,
  sides,
  number07,
  ivory,
  cool,
  cobalt,
  alloy,
  night,
  orange,
  honey,
  slate,
  cream,
} from './ferry-mesh.js'

// Each pair of sections defines a continuously tapered airfoil. The rounded
// leading edge, cambered upper skin and finite trailing edge meet at the tip.
function wing(p, side, tail) {
  const { paint, detail, glow, beacon } = p
  // Span, centre elevation, leading edge, trailing edge, maximum thickness.
  const sections = tail
    ? [
        [0, 3.92, 7.78, 11.13, 0.34],
        [3.86, 4.15, 8.51, 11.29, 0.246],
        [5.21, 4.26, 9.14, 11.4, 0.157],
        [5.47, 4.27, 9.37, 11.38, 0.1],
      ]
    : [
        [1.43, 3.05, -4.03, 1.07, 0.66],
        [5.63, 3.19, -3.94, 0.87, 0.592],
        [12.15, 3.63, -2.31, 0.23, 0.31],
        [12.91, 3.72, -2.12, 0.17, 0.258],
        [13.72, 3.84, -1.85, 0.09, 0.21],
        [14.19, 4.1, -1.53, 0.06, 0.122],
        [14.52, 4.95, -0.75, 0.02, 0.082],
      ]
  const n = sections.length - 1
  for (let k = 0; k < n; k++) {
    const at = (u, t, surface = 1, offset = 0) => {
      const a = sections[k],
        b = sections[k + 1]
      const span = lerp(a[0], b[0], u)
      const z = lerp(lerp(a[2], b[2], u), lerp(a[3], b[3], u), t)
      const thickness = lerp(a[4], b[4], u)
      const crown = 1.27 * Math.sqrt(t) * (1 - t) + 0.026 * t + 0.005
      const y = lerp(a[1], b[1], u) + thickness * (surface * crown + 0.45 * t * (1 - t))
      return [span * side, y + offset * surface, z]
    }
    const sideColor = tail ? [cool, ivory, orange][k] : [ivory, ivory, honey, orange, cobalt, orange][k]
    for (const face of sides) {
      const patch = (color, from, to, count) =>
        paint.sheet(color, 2, count, (u, t) => at(u, lerp(from, to, t), face))
      patch(k === n - 1 ? orange : cobalt, 0, 0.011, 3)
      patch(k === n - 1 ? orange : k === n - 2 ? honey : alloy, 0.011, 0.036, 2)
      patch(sideColor, 0.036, 0.69, 10)
      patch(k < n - 1 ? slate : sideColor, 0.69, 0.709, 1)
      patch(k < n - 2 ? cool : sideColor, 0.709, 0.955, 2)
      patch(k < n - 2 ? alloy : sideColor, 0.955, 1, 1)
      if (k < n - 1) {
        for (const [line, end] of [
          [0.18, 0.465],
          [0.53, 0.87],
        ]) {
          detail.sheet(alloy, 1, 5, (u, t) => at(line + 0.004 * u, lerp(0.073, 0.69, t), face, 0.007))
          detail.sheet(slate, 1, 3, (u, t) => at(end + 0.008 * u, lerp(0.706, 1, t), face, 0.006))
        }
      }
    }
    paint.patch(slate, at(0, 1, -1), at(1, 1, -1), at(1, 1), at(0, 1))
    if (k === n - 1) paint.sheet(honey, 1, 12, (u, t) => at(1, t, u * 2 - 1))
    if (!tail && k === 0) {
      // Anti-slip walk and its painted borders follow the camber all the
      // way to the root. Break the stripe where the access panels open.
      const strip = (ink, a, b, start, end, lift = 0.012) =>
        detail.sheet(ink, 1, 12, (u, t) => at(lerp(a, b, u), lerp(start, end, t), 1, lift))
      strip(0x839198, 0.136, 0.225, 0.136, 0.669)
      strip(slate, 0.13, 0.137, 0.136, 0.669, 0.018)
      strip(alloy, 0.217, 0.225, 0.136, 0.669, 0.019)
      strip(0x51687b, 0.23, 0.235, 0.136, 0.669, 0.018)
      for (const t of [0.194, 0.36, 0.524]) {
        detail.patch(
          honey,
          at(0.159, t, 1, 0.022),
          at(0.198, t, 1, 0.022),
          at(0.205, t + 0.024, 1, 0.022),
          at(0.166, t + 0.024, 1, 0.022),
        )
      }
      const fillet = (u, t, face) => {
        const [x, y, z] = at(0.018 + 0.163 * u, 0.047 + 0.622 * t, face, 0.012)
        const taper = Math.sin(t * PI) ** 0.8
        return [x, y + face * (0.021 + 0.192 * (1 - u) ** 2 * taper), z]
      }
      for (const face of sides) {
        paint.sheet(cool, 4, 14, (u, t) => fillet(u, t, face))
        detail.sheet(alloy, 1, 14, (u, t) => fillet(0.951 + 0.049 * u, t, face))
      }
      // Recessed metal inspection hatch on the lower surface.
      detail.sheet(0x617789, 2, 7, (u, t) => at(0.217 + 0.163 * u, 0.295 + 0.231 * t, -1, 0.011))
      detail.sheet(0xb0bbc0, 2, 7, (u, t) => at(0.227 + 0.143 * u, 0.305 + 0.211 * t, -1, 0.016))
      detail.sheet(slate, 1, 1, (u, t) => at(0.274 + 0.041 * u, 0.331 + 0.012 * t, -1, 0.024))
    }
    if (!tail && k === 1) {
      for (const u of [0.09, 0.52, 0.86]) {
        const [x, y, z] = at(u, 0.825, -1)
        detail.loft(
          cobalt,
          [
            [-0.59, 0.062],
            [-0.26, 0.115],
            [0.12, 0.11],
            [0.54, 0.056],
            [0.78, 0.01],
          ],
          8,
          ([s, r], a) => [x + r * cos(a), y - 0.035 + r * sin(a) * 1.1, z + s],
        )
      }
      number07(detail, cobalt, (u, v) => at(0.626 - 0.23 * u, 0.64 - v * 0.5, -side, 0.034))
      for (const k of [0, 0.15, 0.3]) {
        const stripe = (t, r) => at(0.43 + k + t * 0.135 + 0.059 * r, 0.575 - 0.42 * t, side, 0.029)
        detail.sheet(k === 0.3 ? orange : cobalt, 1, 6, (u, v) => stripe(v, u))
      }
    }
  }
  if (!tail) {
    const x = 14.25 * side
    const light = side === 1 ? 0x39ffb2 : 0xff432f
    paint.rod(cobalt, [x, 4.22, -1.4], [x, 4.22, -0.35], 0.078, 0.048)
    glow.rod(light, [x, 4.22, -1.47], [x, 4.22, -1.36], 0.043, 0.088)
    beacon.rod(cream, [x, 4.22, -0.36], [x, 4.22, -0.18], 0.051, 0.039)
    glow.box(light, 14.515 * side, 4.958, -0.34, 0.048, 0.041, 0.55)
  }
}

function fin(p, side) {
  const { paint, detail, glow } = p
  // Twin endplates keep the centre of the boarding camera clear.
  const station = (v, t, face, offset = 0) => {
    const depth = 0.022 + Math.sqrt(t) * (1 - t) * lerp(0.38, 0.21, v)
    return [
      side * (3.76 + 0.63 * v + face * (depth + offset)),
      3.16 + 4.52 * v,
      lerp(lerp(7.49, 10.05, v), lerp(11.35, 11.67, v), t),
    ]
  }
  for (const face of sides) {
    const panel = (color, low, high, a, b, n = 9) =>
      paint.sheet(color, n, 1, (u, v) => station(lerp(low, high, v), lerp(a, b, u), face))
    panel(cool, 0, 0.065, 0, 1)
    panel(cobalt, 0.065, 0.81, 0, 0.756)
    panel(slate, 0.065, 0.81, 0.756, 0.77, 1)
    panel(cobalt, 0.065, 0.81, 0.77, 1, 3)
    panel(honey, 0.81, 0.854, 0, 1)
    panel(orange, 0.854, 1, 0, 1)
    detail.sheet(orange, 16, 1, (u, v) => station(0.25 + u * 0.22 + v * 0.04, u, face, 0.008))
    detail.sheet(honey, 16, 1, (u, v) => station(0.23 + u * 0.22 + v * 0.008, u, face, 0.009))
    number07(detail, ivory, (u, v) =>
      station(0.532 + 0.18 * v, side * face > 0 ? 0.725 - u * 0.276 : 0.321 + u * 0.276, face, 0.018),
    )
  }
  for (const v of [0, 1]) paint.sheet(v ? honey : alloy, 9, 1, (u, t) => station(v, u, t * 2 - 1))
  for (const t of [0, 1]) paint.sheet(t ? slate : cool, 1, 1, (u, v) => station(v, t, u * 2 - 1))
  glow.rod(cream, [side * 4.39, 7.66, 11.62], [side * 4.39, 7.67, 11.76], 0.06, 0.037)
}

const engineX = 4.55
const engineY = 2.81
const engineZ = -5.19

function power(p, side) {
  const { paint, detail, glow } = p
  const x = side * engineX,
    y = engineY
  const shell = (skin, c, rings) =>
    skin.loft(c, rings, 20, ([z, r, h = r, d = 0], a) => [x + r * cos(a), y + h * sin(a) + d, z], false)
  shell(paint, slate, [
    [-5.09, 0.474],
    [-5.02, 0.671],
  ])
  shell(paint, alloy, [
    [-5.02, 0.671],
    [-4.976, 0.726],
  ])
  shell(paint, orange, [
    [-4.976, 0.726],
    [-4.8, 0.806],
    [-4.63, 0.835],
  ])
  shell(paint, honey, [
    [-4.63, 0.835],
    [-4.51, 0.843],
  ])
  shell(paint, ivory, [
    [-4.51, 0.843],
    [-3.92, 0.84, 0.871],
    [-3.11, 0.819, 0.894],
    [-1.84, 0.764, 0.816],
    [-0.53, 0.622, 0.704],
    [0.43, 0.454, 0.522],
    [1.08, 0.311, 0.361],
    [1.24, 0.217, 0.256],
  ])
  shell(paint, slate, [
    [1.24, 0.217, 0.256],
    [1.47, 0.146, 0.169],
    [1.54, 0.025, 0.038],
  ])
  // Fastened band at the removable cowl and a brushed ring at the tail.
  for (const [z, r, h] of [
    [-3.92, 0.84, 0.871],
    [-1.84, 0.764, 0.816],
    [0.43, 0.454, 0.522],
  ]) {
    shell(detail, slate, [
      [z - 0.017, r + 0.009, h + 0.009],
      [z + 0.008, r + 0.009, h + 0.009],
    ])
    shell(detail, alloy, [
      [z + 0.008, r + 0.011, h + 0.011],
      [z + 0.036, r + 0.011, h + 0.011],
    ])
  }
  // Deep air intake, spinner and rolled edge around the forward opening.
  paint.rod(night, [x, y, -5.077], [x, y, -4.89], 0.566, 0.58, 24)
  shell(detail, alloy, [
    [-5.103, 0.459],
    [-5.098, 0.482],
    [-5.075, 0.54],
  ])
  paint.rod(slate, [x, y, -5.37], [x, y, -5.021], 0.249, 0.285, 20)
  shell(paint, cobalt, [
    [-5.763, 0.011],
    [-5.716, 0.139],
    [-5.593, 0.21],
    [-5.49, 0.238],
  ])
  shell(paint, honey, [
    [-5.49, 0.238],
    [-5.443, 0.244],
  ])
  shell(paint, slate, [
    [-5.443, 0.244],
    [-5.342, 0.25],
  ])
  // Chin intake and a shadowed vent below the engine fairing.
  const lower = (c, rings) =>
    detail.loft(c, rings, 14, ([z, w, h, d], a) => [x + w * cos(a), y + h * sin(a) + d, z], false)
  lower(cobalt, [
    [-4.773, 0.338, 0.151, -0.798],
    [-4.69, 0.392, 0.215, -0.81],
    [-4.46, 0.417, 0.211, -0.795],
    [-3.39, 0.326, 0.19, -0.755],
    [-2.68, 0.13, 0.05, -0.772],
  ])
  lower(alloy, [
    [-4.78, 0.307, 0.118, -0.798],
    [-4.773, 0.338, 0.151, -0.798],
  ])
  lower(night, [
    [-4.78, 0.307, 0.118, -0.798],
    [-4.674, 0.3, 0.113, -0.796],
    [-4.672, 0.01, 0.008, -0.796],
  ])
  for (let i = -2; i <= 2; i++) detail.box(slate, x + i * 0.086, y - 0.794, -4.742, 0.016, 0.161, 0.044)
  for (const s of sides) {
    for (let i = 0; i < 6; i++)
      detail.box(slate, x + s * 0.8, y - 0.251, -4.434 + i * 0.087, 0.029, 0.18, 0.035, 0.22)
    detail.rod(alloy, [x + s * 0.412, y - 0.553, -1.48], [x + s * 0.507, y - 0.675, -0.53], 0.179, 0.144, 12)
    detail.rod(night, [x + s * 0.507, y - 0.675, -0.529], [x + s * 0.51, y - 0.68, -0.509], 0.118, 0.117, 12)
  }
  glow.box(cream, x, y - 0.974, -4.28, 0.284, 0.045, 0.177)
}

function rotor() {
  const blade = new Panels()
  for (let i = 0; i < 5; i++) {
    const offset = (i * 2 * PI) / 5
    const sections = [
      [0.166, 0.093, 0.05, 0.82],
      [0.36, 0.107, 0.07, 0.72],
      [0.72, 0.162, 0.071, 0.49],
      [1.19, 0.158, 0.04, 0.31],
      [1.58, 0.121, -0.013, 0.19],
      [1.733, 0.101, -0.061, 0.155],
      [1.812, 0.075, -0.099, 0.139],
      [1.914, 0.028, -0.135, 0.097],
    ]
    const ring = ([r, w, a, t], v) => {
      const angle = offset + a
      const u = cos(v) * w,
        thickness = sin(v) * (0.006 + 0.111 * w)
      const y = u * cos(t) + thickness * sin(t)
      return [
        r * cos(angle) - y * sin(angle),
        r * sin(angle) + y * cos(angle),
        u * sin(t) - thickness * cos(t),
      ]
    }
    blade.loft(night, sections.slice(0, 6), 8, ring)
    blade.loft(honey, sections.slice(5, 7), 8, ring, false)
    blade.loft(orange, sections.slice(6), 8, ring)
  }
  return blade.geometry()
}

// Sweep a short translucent arc behind the moving blades. Alpha is stored
// per vertex, so the fading edge works without a texture or extra framebuffer.
function propellerWake() {
  const atlas = new Panels(),
    alpha = []
  for (let i = 0; i < 5; i++) {
    const angle = (i * 2 * PI) / 5
    for (const [from, to, c] of [
      [0.39, 1.733, night],
      [1.733, 1.814, honey],
      [1.814, 1.907, orange],
    ]) {
      atlas.sheet(c, 6, 3, (u, v) => {
        const r = lerp(from, to, v),
          a = angle - 0.146 * (r - 1) - 0.39 * u
        alpha.push(0.245 * (1 - u) ** 1.7 * T.MathUtils.smoothstep(r, 0.39, 0.82))
        return [r * cos(a), r * sin(a), 0.009]
      })
    }
  }
  const g = atlas.geometry(),
    color = g.attributes.color,
    rgba = []
  for (let i = 0; i < color.count; i++) {
    rgba.push(color.getX(i), color.getY(i), color.getZ(i), alpha[i])
  }
  g.setAttribute(
    'color',
    new T.Uint8BufferAttribute(
      Uint8Array.from(rgba, (c) => Math.round(c * 255)),
      4,
      true,
    ),
  )
  return g
}

export function airfoils(p) {
  for (const side of sides) {
    wing(p, side, false)
    p.paint.unwrap(foilUV(false))
    wing(p, side, true)
    p.paint.unwrap(foilUV(true))
    fin(p, side)
    p.paint.unwrap(shellUV)
    power(p, side)
    p.paint.unwrap(podUV(side * engineX, engineY))
  }
  return { blades: rotor(), wake: propellerWake(), x: engineX, y: engineY, z: engineZ }
}

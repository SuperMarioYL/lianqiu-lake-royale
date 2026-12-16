import * as T from 'three'
import { dusk } from './daylight.js'
import { wetness } from './rainlight.js'
import { enamel, shellUV } from './ferry-finish.js'
import { livery } from './ferry-markings.js'
import { airfoils } from './ferry-aero.js'
import { landingDeck } from './ferry-cabin.js'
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

// Local -Z is forward. Y=0 is the floor, not the centre of the fuselage.
// [station Z, half-width, waist bottom, waist top, keel, crown].
const nose = [
  [-11.85, 0.048, 0.54, 0.6, 0.51, 0.63],
  [-11.77, 0.42, 0.44, 0.73, 0.323, 0.897],
  [-11.62, 0.683, 0.347, 0.8, 0.159, 1.077],
  [-11.28, 0.99, 0.239, 0.902, -0.104, 1.25],
  [-10.8, 1.282, 0.17, 1.008, -0.363, 1.485],
  [-10.38, 1.464, 0.154, 1.177, -0.521, 1.813],
  [-9.35, 1.73, 0.15, 1.709, -0.853, 2.895],
  [-8.81, 1.834, 0.15, 1.969, -0.969, 3.206],
  [-8.129, 1.895, 0.15, 2.104, -1.024, 3.384],
  [-7.37, 1.91, 0.15, 2.14, -1.035, 3.424],
]
const mid = [4.35, 1.91, 0.15, 2.14, -1.035, 3.424]
const tail = [
  mid,
  [5.503, 1.876, 0.221, 2.152, -0.674, 3.451],
  [6.232, 1.819, 1.066, 2.188, -0.135, 3.49],
  [7.268, 1.694, 2.57, 2.857, 2.41, 3.649],
  [7.539, 1.634, 2.912, 3.048, 2.729, 3.735],
  [8.12, 1.523, 3.042, 3.349, 2.864, 3.859],
  [9.11, 1.237, 3.217, 3.608, 3.006, 4.046],
  [10.296, 0.696, 3.491, 3.742, 3.365, 4.068],
  [11.367, 0.257, 3.7, 3.822, 3.665, 3.985],
  [11.738, 0.059, 3.79, 3.84, 3.765, 3.866],
]

function roof([z, w, , shoulder, , crown], a, offset = 0) {
  return [(w + offset) * sin(a), shoulder + (crown - shoulder + offset) * cos(a), z]
}
function belly([z, w, base, , keel], a) {
  return [w * sin(a), base - (base - keel) * cos(a), z]
}
function waist(r, s, v) {
  return [r[1] * s, lerp(r[2], r[3], v), r[0]]
}

function cabinWindow(z, extra = 0) {
  const shape = new T.Shape()
  const r = 0.135 + extra,
    a = 0.079,
    b = 0.153,
    y = 1.406
  shape.moveTo(z + a, y + b + r)
  shape.lineTo(z - a, y + b + r)
  shape.quadraticCurveTo(z - a - r, y + b + r, z - a - r, y + b)
  shape.lineTo(z - a - r, y - b)
  shape.quadraticCurveTo(z - a - r, y - b - r, z - a, y - b - r)
  shape.lineTo(z + a, y - b - r)
  shape.quadraticCurveTo(z + a + r, y - b - r, z + a + r, y - b)
  shape.lineTo(z + a + r, y + b)
  shape.quadraticCurveTo(z + a + r, y + b + r, z + a, y + b + r)
  shape.closePath()
  return shape
}

function windowBand(p, side) {
  const { paint, detail, cabin, glow } = p
  const at = (layer, shape, color, offset) => {
    const g = new T.ShapeGeometry(shape, 3).rotateY(-PI / 2)
    layer.shape(color, g, offset * side, 0, 0)
  }
  const panel = new T.Shape()
  panel.moveTo(-7.37, 0.15)
  panel.lineTo(4.35, 0.15)
  panel.lineTo(4.35, 2.14)
  panel.lineTo(-7.37, 2.14)
  panel.closePath()
  for (const z of [-5.74, -4.73, -3.72, -2.71, -1.7, -0.69, 0.32, 1.33, 2.34, 3.35]) {
    panel.holes.push(cabinWindow(z, 0.048))
    const rim = cabinWindow(z, 0.076)
    rim.holes.push(cabinWindow(z, 0))
    at(detail, rim, cobalt, 1.922)
    const trim = cabinWindow(z, 0.105)
    trim.holes.push(cabinWindow(z, 0.068))
    at(detail, trim, alloy, 1.921)
    // A short return meets both cabin trims and hides the back of the paint.
    const contour = cabinWindow(z, 0.044).getPoints(3)
    for (let j = 1; j < contour.length; j++) {
      const a = contour[j - 1],
        b = contour[j]
      if (a.distanceToSquared(b) < 1e-10) continue
      const u = 1.749 * side,
        v = 1.926 * side
      detail.patch(slate, [u, a.y, a.x], [v, a.y, a.x], [v, b.y, b.x], [u, b.y, b.x])
    }
    at(p.windows, cabinWindow(z, 0.044), 0x487796, 1.894)
    glow.box(cream, side * 1.899, 1.648, z, 0.006, 0.026, 0.174)
  }
  at(paint, panel, ivory, 1.91)
  at(cabin, panel, 0x526473, 1.756)
  for (const [y, w, c] of [
    [0.235, 0.17, cobalt],
    [0.397, 0.135, orange],
    [0.522, 0.068, honey],
  ]) {
    paint.box(c, 1.915 * side, y, -1.51, 0.024, w, 11.72)
  }
  for (const z of [-6.6, 3.345]) {
    const x = 1.919 * side
    for (const s of sides) {
      detail.box(slate, x, 1.116, z + 0.436 * s, 0.01, 1.646, 0.027)
      detail.box(slate, x, 1.116 + 0.823 * s, z, 0.01, 0.025, 0.889)
    }
    detail.box(orange, x + side * 0.018, 0.951, z - 0.29, 0.033, 0.06, 0.18)
    detail.box(slate, x + side * 0.018, 0.953, z - 0.29, 0.036, 0.031, 0.135)
  }
  number07(detail, cobalt, (u, v) => [1.926 * side, 1.103 + v * 0.46, -6.61 + side * (0.725 - u) * 0.46])
  // Aft-side amber sash, sweeping up from the belly to the open door.
  const line = (k, u) => [side * lerp(1.926, 1.87, u), k + u * 1.18, lerp(4.35, 5.738, u)]
  for (const [y, h, c] of [
    [0.17, 0.155, cobalt],
    [0.329, 0.14, orange],
    [0.508, 0.055, honey],
  ]) {
    paint.sheet(c, 2, 1, (u, t) => line(y + t * h, u))
  }
}

function cockpit({ paint, glass, detail, cabin, glow }) {
  // Replace the middle of the upper nose skin with six open panes. The
  // rolled frame, windshield and interior are at different physical depths.
  const wrap = (z, a, offset = 0) => {
    const j = nose.findIndex((r) => r[0] >= z - 1e-8)
    if (j < 0) return roof([z, ...mid.slice(1)], a, offset)
    const lo = nose[j - 1],
      hi = nose[j],
      t = (z - lo[0]) / (hi[0] - lo[0])
    return roof(
      lo.map((x, i) => lerp(x, hi[i], t)),
      a,
      offset,
    )
  }
  for (const s of sides) {
    const frame = (a, b, offset = 0) => {
      const tilt = Math.min(a, 8 * (1 - a))
      const angle = s * (PI * 0.5 * a - 0.473 * tilt * b)
      const z = lerp(-10.38 + 1.82 * a * a, -9.35 + 1.73 * a * a, b)
      return wrap(z, angle, offset)
    }
    // Back the two joints in the curved shell. Their sections have
    // different spacing on either side of the apertures.
    for (const z of [-10.8, -7.37]) {
      paint.sheet(ivory, 20, 1, (u, v) => wrap(z + 0.063 * (v - 0.5), s * u * PI * 0.5, -0.016))
    }
    const front = (a, t) => wrap(lerp(-10.8, -10.38 + 1.82 * a * a, t), s * PI * 0.5 * a)
    const rear = (a, t) =>
      wrap(lerp(-9.35 + 1.73 * a * a, -7.37, t), s * (PI * 0.5 * a - 0.473 * Math.min(a, 8 * (1 - a))))
    // Share the cut line between the roof and the rubber seals.
    const sectors = [
      [0, 0.02],
      [0.02, 0.442],
      [0.442, 0.486],
      [0.486, 0.702],
      [0.702, 0.738],
      [0.738, 0.884],
      [0.884, 1],
    ]
    for (const [i, [a, b]] of sectors.entries()) {
      const n = [1, 9, 1, 5, 1, 4, 5][i]
      const span = (u) => lerp(a, b, u)
      paint.sheet(ivory, n, 5, (u, v) => front(span(u), v))
      paint.sheet(ivory, n, 4, (u, v) => rear(span(u), v))
      if (i % 2 === 0) {
        paint.sheet(i === 6 ? ivory : slate, n, 6, (u, v) => frame(span(u), v))
        if (i !== 6) detail.sheet(alloy, n, 6, (u, v) => frame(span(0.18 + 0.64 * u), v, 0.017))
        continue
      }
      for (const [base, top, color] of [
        [0, 0.082, night],
        [0.912, 1, slate],
      ]) {
        paint.sheet(color, n, 1, (u, v) => frame(span(u), lerp(base, top, v)))
        detail.sheet(alloy, n, 1, (u, v) => frame(span(u), base + 0.012 + 0.021 * v, 0.009))
      }
      glass.sheet(i === 1 ? 0x47778b : 0x365e75, n, 6, (u, v) => frame(span(u), 0.082 + 0.83 * v))
      for (const edge of [0, 1]) {
        detail.sheet(night, 1, 6, (u, v) =>
          frame(span(edge + (edge ? -1 : 1) * u * 0.016), 0.082 + 0.83 * v, 0.004),
        )
      }
      detail.sheet(0x69a0b1, n, 1, (u, v) => frame(span(u), 0.875 + 0.016 * v, 0.005))
    }
    for (let i = 5; i < nose.length; i++) {
      const lo = nose[i - 1][0],
        hi = nose[i][0]
      paint.sheet(ivory, 1, 1, (u, v) => {
        const [x, y, z] = wrap(lerp(lo, hi, u), s * PI * 0.5, -0.021)
        return [x, y + (v - 0.5) * 0.157, z]
      })
    }
    // The wiper follows the lower curvature rather than cutting through it.
    detail.sheet(night, 9, 1, (u, v) => frame(0.068 + 0.326 * u, 0.15 + 0.017 * v + 0.059 * u, 0.028))
    detail.sheet(slate, 5, 1, (u, v) => frame(0.45 - 0.212 * u, 0.028 + 0.137 * u + 0.022 * v, 0.042))
    detail.rod(alloy, frame(0.448, 0.043, 0.027), frame(0.448, 0.043, 0.068), 0.041, 0.032, 8)
    cabin.sheet(0x0d1e2a, 8, 1, (u, v) => {
      const z = lerp(-10.31, -7.48, u)
      const [x, edge] = wrap(z, s * PI * 0.5, -0.038)
      return [x, lerp(1.08, edge - 0.04, v), z]
    })
    cabin.box(0x162735, s * 0.62, 1.718, -8.242, 0.554, 0.986, 0.212, -0.116)
    cabin.box(0x182d3b, s * 0.62, 2.305, -8.182, 0.449, 0.279, 0.198, -0.08)
    cabin.box(0x344957, s * 0.62, 2.422, -8.179, 0.408, 0.035, 0.214, -0.08)
    cabin.box(night, s * 0.611, 1.775, -9.376, 0.839, 0.232, 0.529, 0.046)
    for (let j = 0; j < 4; j++)
      glow.box(j === 2 ? 0xffb44e : 0x5ba59d, s * (0.435 + 0.086 * j), 1.901, -9.224, 0.057, 0.008, 0.014)
  }
  cabin.box(0x0f1d25, 0, 1.42, -9.12, 2.71, 0.579, 0.806)
  cabin.box(0x182630, 0, 1.218, -8.409, 2.658, 0.11, 1.346)
  cabin.sheet(night, 18, 1, (u, v) => {
    const [x, y, z] = roof(nose.at(-1), (u - 0.5) * PI)
    return [x * 0.991, 1 + (y - 1) * v, z - 0.021]
  })
}

function body(p) {
  const { paint, detail, glow } = p
  const sections = [...nose, ...tail]
  const panel = (rows, fn, ink) =>
    paint.sheet(ink, 32, rows.length - 1, (u, t) =>
      fn(rows[Math.round(t * (rows.length - 1))], (u - 0.5) * PI),
    )
  panel(nose.slice(0, 5), roof, ivory)
  panel([nose.at(-1), ...tail], roof, ivory)
  panel([...nose, mid, tail[1]], belly, cobalt)
  panel(tail.slice(4), belly, cool)
  for (const s of sides) {
    paint.sheet(ivory, nose.length - 1, 1, (u, v) => waist(nose[Math.round(u * (nose.length - 1))], s, v))
    livery(detail, s, nose)
  }
  for (let j = nose.length + 1; j < sections.length; j++) {
    const a = sections[j - 1],
      b = sections[j]
    for (const s of sides) paint.patch(ivory, waist(a, s, 0), waist(b, s, 0), waist(b, s, 1), waist(a, s, 1))
  }
  // Lower shell angles towards the rear hinge. Leave the upper part of
  // the loading portal completely open.
  const below = tail[1],
    sill = [6.25, 1.734, -0.092, 0, -0.175]
  paint.sheet(cobalt, 24, 1, (u, t) => belly(t ? sill : below, (u - 0.5) * PI))
  for (const s of sides) {
    paint.patch(
      cool,
      waist(below, s, 0),
      waist(sill, s, 0),
      [s * 1.734, 0.176, 6.25],
      [s * 1.852, 0.666, 5.866],
    )
    windowBand(p, s)
  }
  for (const step of [nose[0], tail.at(-1)]) {
    const [z, r, , , keel, crown] = step
    paint.box(cool, 0, (crown + keel) / 2, z, r * 2, crown - keel, 0.015)
  }
  // Pressed seams wrap the fuselage, with a second set around the radome.
  for (const z of [-6.25, -4.23, -2.205, -0.188, 1.835, 3.854]) {
    const end = nose.at(-1)
    detail.sheet(cool, 22, 1, (u, v) => roof([z + v * 0.019, ...end.slice(1)], (u - 0.5) * PI, 0.01))
    for (const s of sides) detail.box(cool, 1.914 * s, 1.333, z, 0.009, 1.536, 0.014)
  }
  // Carry the livery into the nose without stretching a decal around it.
  for (let j = 0; j < nose.length - 1; j++) {
    for (const sign of sides) {
      const edge = (n, d) => [sign * (n[1] + 0.009), n[2] + d, n[0]]
      const a = nose[j],
        b = nose[j + 1]
      const taper = Math.min(1, (j + 0.22) / 5.22),
        next = Math.min(1, (j + 1.22) / 5.22)
      for (const [lo, hi, color] of [
        [0.001, 0.17, cobalt],
        [0.174, 0.314, orange],
        [0.338, 0.408, honey],
      ]) {
        paint.patch(color, edge(a, lo * taper), edge(a, hi * taper), edge(b, hi * next), edge(b, lo * next))
      }
    }
  }
  cockpit(p)
  const fillet = [
    [-4.29, 0.095, 3.395, 0.052],
    [-3.96, 1.46, 3.143, 0.308],
    [-3.43, 1.82, 3.067, 0.444],
    [-2.05, 1.957, 3.073, 0.538],
    [-0.463, 1.853, 3.141, 0.405],
    [0.978, 1.563, 3.097, 0.316],
    [1.54, 0.14, 3.359, 0.073],
  ]
  paint.loft(ivory, fillet, 20, ([z, w, y, h], a) => [
    w * cos(a),
    sin(a) > 0 ? y + h * sin(a) : y + Math.max(0.006, 3.16 - y) * sin(a) ** 2,
    z,
  ])
  for (const sign of sides) {
    // A faired landing light with a recessed lens and rolled rim.
    const axis = sign * 1.181
    detail.loft(
      cobalt,
      [
        [-11.038, 0.137],
        [-10.961, 0.157],
        [-10.762, 0.141],
        [-10.531, 0.054],
      ],
      12,
      ([z, r], a) => [axis + r * cos(a), 0.731 + 0.846 * r * sin(a), z],
    )
    detail.rod(alloy, [axis, 0.731, -11.049], [axis, 0.731, -11.035], 0.103, 0.11, 16)
    glow.rod(cream, [axis, 0.731, -11.056], [axis, 0.731, -11.049], 0.086, 0.092, 16)
  }
  // Conformal main gear fairings, tyre door reveals and polished struts.
  for (const s of sides) {
    const axis = s * 1.738
    paint.loft(
      cobalt,
      [
        [-3, 0.047],
        [-2.64, 0.31],
        [-1.95, 0.472],
        [-1.3, 0.566],
        [0.68, 0.557],
        [1.73, 0.411],
        [2.57, 0.17],
        [2.94, 0.032],
      ],
      16,
      ([z, r], a) => [axis + r * cos(a), -0.153 + r * 1.05 * sin(a), z],
    )
    detail.box(slate, 1.789 * s, -0.706, -0.25, 0.55, 0.052, 2.03)
    detail.box(alloy, 1.796 * s, -0.735, -0.25, 0.375, 0.023, 1.877)
    detail.box(night, 1.796 * s, -0.749, -0.25, 0.021, 0.016, 1.715)
    for (const z of [-1.048, 0.549]) {
      detail.box(0x405569, 1.796 * s, -0.749, z, 0.352, 0.012, 0.045)
      detail.box(0x667882, 1.916 * s, -0.756, z, 0.067, 0.016, 0.084)
    }
    paint.rod(orange, [axis + s * 0.54, -0.159, -1.36], [axis + s * 0.54, -0.159, 0.43], 0.045)
    glow.box(cream, s * 0.235, -1.009, -3.54, 0.27, 0.04, 0.133)
  }
  for (let i = 0; i < 6; i++) {
    const z = -6.46 + i * 1.952
    detail.sheet(slate, 13, 1, (u, v) => belly([z + v * 0.019, 1.922, 0.15, 2.14, -1.047], (u - 0.5) * 2.21))
  }
  detail.box(slate, 0, -1.036, 0.535, 0.299, 0.055, 0.521)
  glow.rod(0xff4335, [0, -1.062, 0.535], [0, -1.16, 0.535], 0.122, 0.075)
  paint.box(night, 0, -0.949, -7.724, 0.462, 0.1, 2.087)
  detail.box(alloy, 0, -1.004, -7.724, 0.411, 0.028, 1.96)
  paint.box(cool, 0, 3.535, 0.975, 0.064, 0.449, 0.304, 0.33)
  glow.rod(0xff331e, [0, 3.579, -2.475], [0, 3.71, -2.475], 0.122, 0.079)
}

// A tile of overlapping raised treads. Keep the dimensions in metres so
// the pattern stays continuous across the hinge and fades into its mipmaps.
function tread({ geometry, material }) {
  const n = 128,
    data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const u = (4 * i) / n,
        v = (4 * j) / n
      const x = (u % 1) - 0.5,
        y = (v % 1) - 0.5
      const a = (Math.floor(u) + Math.floor(v)) % 2 === 0 ? 1 : -1
      const d = ((x + y * a) / 0.707) ** 2 + ((x - y * a) / 0.163) ** 2
      const height = 1 - T.MathUtils.smoothstep(d, 0.42, 1.05)
      const index = (i + j * n) * 4
      data[index] = Math.round(height * 215)
      data[index + 1] = Math.round(183 - height * 39)
      data[index + 2] = Math.round(103 + height * 31)
      data[index + 3] = 255
    }
  const map = new T.DataTexture(data, n, n)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  const pos = geometry.attributes.position,
    uv = []
  for (let j = 0; j < pos.count; j++) uv.push(pos.getX(j) / 0.258, pos.getZ(j) / 0.258)
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  material.bumpMap = material.roughnessMap = map
  material.bumpScale = 0.003
  material.roughness = 0.736

  // Diffuse pools below the ceiling strips, fading at the open ramp.
  // This tiny secondary UV atlas follows the coachwork, independent of the
  // environment probe. The moving aircraft never touches the static sun map.
  const w = 96,
    h = 256,
    lamps = new Uint8Array(w * h * 4)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = Math.abs(((i + 0.5) * 4) / w - 2),
        z = ((j + 0.5) * 18) / h - 8
      const aisle = Math.exp(-2.7 * (x - 0.74) ** 2) * (0.76 + 0.24 * cos(((z + 0.17) * 2 * PI) / 1.5))
      const seat = 1 - 0.86 * T.MathUtils.smoothstep(x, 1, 1.37)
      const spill = (0.146 + 0.43 * aisle) * seat * (1 - T.MathUtils.smoothstep(z, 4.9, 7.41))
      const border = T.MathUtils.smoothstep(z, 4.46, 7.11)
      const line = Math.exp(-53 * (x - 1.18) ** 2) * border * 0.7
      const arrow =
        x < 0.84 && z > 6.72 && z < 8.72 ? 0.15 * Math.exp(-13 * Math.abs(((z + x) % 0.63) - 0.268)) : 0
      const k = (j * w + i) * 4
      lamps[k] = 255 * (spill + 0.074 * line)
      lamps[k + 1] = 255 * (spill * 0.849 + arrow + line)
      lamps[k + 2] = 255 * (spill * 0.72 + 0.71 * (arrow + line))
      lamps[k + 3] = 255
    }
  const lightMap = new T.DataTexture(lamps, w, h)
  lightMap.magFilter = lightMap.minFilter = T.LinearFilter
  lightMap.channel = 1
  lightMap.needsUpdate = true
  const secondary = []
  for (let i = 0; i < pos.count; i++) secondary.push((pos.getX(i) + 2) / 4, (pos.getZ(i) + 8) / 18)
  geometry.setAttribute('uv1', new T.Float32BufferAttribute(secondary, 2))
  material.emissiveMap = lightMap
}

function finish(root, p, materials) {
  const near = new T.Group()
  const lod = new T.LOD()
  lod.addLevel(near, 0)
  lod.addLevel(new T.Group(), 155, 0.13)
  root.add(lod)
  for (const [name, layer] of Object.entries(p)) {
    const mesh = new T.Mesh(layer.geometry(), materials[name])
    mesh.name = '云梭 07 · ' + name
    if (name === 'deck') tread(mesh)
    const parent = name === 'detail' || name === 'cabin' || name === 'exit' ? near : root
    parent.add(mesh)
  }
}

export function createFerry() {
  const root = new T.Group()
  root.name = '云梭 07'
  const p = Object.fromEntries(
    ['paint', 'cabin', 'detail', 'deck', 'glass', 'windows', 'glow', 'beacon', 'exit'].map((key) => [
      key,
      new Panels(),
    ]),
  )
  body(p)
  p.paint.unwrap(shellUV)
  const rotor = airfoils(p)
  landingDeck(p)
  p.paint.unwrap(shellUV)
  const base = { vertexColors: true, side: T.DoubleSide }
  const skin = (metalness, roughness) => new T.MeshStandardMaterial({ ...base, metalness, roughness })
  const light = () => new T.MeshBasicMaterial(base)
  const materials = {
    paint: skin(0.49, 0.42),
    cabin: skin(0.115, 0.529),
    detail: skin(0.49, 0.383),
    deck: skin(0.433, 0.57),
    glass: new T.MeshStandardMaterial({
      ...base,
      transparent: true,
      opacity: 0.55,
      roughness: 0.095,
      metalness: 0.66,
      depthWrite: false,
      forceSinglePass: true,
    }),
    windows: new T.MeshStandardMaterial({
      ...base,
      transparent: true,
      opacity: 0.64,
      metalness: 0.43,
      roughness: 0.15,
      depthWrite: false,
      forceSinglePass: true,
    }),
    glow: light(),
    beacon: light(),
    exit: light(),
  }
  enamel(materials.paint)
  finish(root, p, materials)
  const wake = new T.MeshBasicMaterial({
    ...base,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
  })
  const blades = sides.map((side) => {
    const layer = new T.Mesh(rotor.blades, materials.detail)
    const blur = new T.Mesh(rotor.wake, wake)
    blur.name = '云梭 07 · 桨影'
    layer.add(blur)
    layer.name = '云梭 07 · 桨叶'
    layer.position.set(side * rotor.x, rotor.y, rotor.z)
    layer.scale.x = side
    root.add(layer)
    return layer
  })
  function update(time, boardingSeconds = 0) {
    for (const mesh of blades) mesh.rotation.z = mesh.scale.x * time * 14.83
    const low = dusk.value
    const wet = wetness.value
    // The scene already controls the HDR sky intensity. Moisture narrows
    // highlights without tinting the lamps or the dry interior.
    materials.paint.roughness = 0.428 - 0.14 * wet
    materials.paint.color.setScalar(1 - 0.045 * wet)
    materials.detail.roughness = 0.383 - 0.064 * wet
    materials.glass.roughness = 0.121 - 0.05 * wet
    materials.glass.opacity = 0.48 + 0.071 * wet + 0.081 * low
    materials.windows.roughness = 0.151 - 0.063 * wet
    materials.cabin.emissive.setRGB(0.044, 0.06, 0.087).multiplyScalar(1 + 0.21 * low)
    materials.deck.emissive.setScalar(0.108 + 0.44 * low)
    materials.glass.emissive.setRGB(0.004 + 0.027 * low, 0.013 + 0.031 * low, 0.024 + 0.009 * low)
    materials.windows.emissive.setRGB(0.019 + low * 0.74, 0.05 + low * 0.527, 0.072 + low * 0.247)
    materials.glow.color.setScalar(1.36 + low * 0.84)
    const beat = T.MathUtils.euclideanModulo(time, 1.4)
    materials.beacon.color.setScalar((beat < 0.1 || Math.abs(beat - 0.216) < 0.035 ? 3.15 : 0.21) * (1 + low))
    const pulse = boardingSeconds > 0 ? 0.4 + 0.6 * (0.5 - 0.5 * cos(time * 7)) : 0
    materials.exit.color.setRGB(0.09, 1, 0.73).multiplyScalar(0.44 + pulse * 2.12)
  }
  update(0)
  return { root, update }
}

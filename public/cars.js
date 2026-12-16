import * as THREE from 'three'
import { vehicleSpec } from './fleet.js'
import { enamel, glass, lampFinish, polishSides, trimFinish, upholstery } from './car-finishes.js'
import { contactMaterial, finishWheel, vehicleDetail, wheelFinish } from './car-detail.js'

// Standard-wheelbase M9 proportions, in metres. The origin is centred on
// the road under the body, with the nose pointing along local -Z.
const axles = [-1.605, 1.52]
const tire = 0.408
const paints = [
  [0x29598c, 0xc5d2db],
  [0x883443, 0xf0d6bb],
  [0x225956, 0xb9bbad],
  [0xe6e4df, 0x29323d],
  [0x50362e, 0xe4c093],
  [0x252b3b, 0x7b808d],
  [0x658e99, 0xdfdedb],
  [0x595068, 0xc7c5d4],
]
const black = 0x101822,
  silver = 0xdce6eb,
  alloy = 0x8798a6
const { PI, cos, sin, abs } = Math
const { lerp, clamp, damp } = THREE.MathUtils

// Each parametric patch shares normals internally. A new patch makes a
// deliberate crease. All patches of the same finish use one draw call.
class Panels {
  positions = []
  colors = []
  indices = []
  sides = []

  patch(color, cols, rows, sample, flip = false, collapsedEdges = '') {
    const base = this.positions.length / 3
    const tint = new THREE.Color(color)
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const [x, y, z, light = 1] = sample(i / cols, j / rows, i, j)
        this.positions.push(x, y, z)
        this.colors.push(tint.r * light, tint.g * light, tint.b * light)
        if (i === cols || j === rows) continue
        const a = base + j * (cols + 1) + i,
          b = a + cols + 1
        // Skip triangles collapsed at the poles of domes or tips of tapered panels.
        const first = (collapsedEdges === 'rows' && j === 0) || (collapsedEdges === 'cols' && i === 0)
        const last =
          (collapsedEdges === 'rows' && j === rows - 1) || (collapsedEdges === 'cols' && i === cols - 1)
        if (!first) this.indices.push(a, flip ? b : a + 1, flip ? a + 1 : b)
        if (!last) this.indices.push(b, flip ? b + 1 : a + 1, flip ? a + 1 : b + 1)
      }
    }
  }

  dome(color, x, y, z, rx, ry, rz) {
    this.patch(
      color,
      12,
      5,
      (u, v) => {
        const a = 2 * PI * u,
          b = (v - 0.5) * PI
        return [x + rx * sin(a) * cos(b), y + ry * sin(b), z + rz * cos(a) * cos(b)]
      },
      false,
      'rows',
    )
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
}

const endZ = 2.32
const sill = 0.225
const belt = (z) => (z < -1.2 ? 1.118 - 0.085 * ((z + 1.2) / 1.12) ** 2 : 1.118 + (0.058 * (z + 1.2)) / 3.52)
const bump = (x, span) => Math.exp(-((x / span) ** 2))
// The wheels sit beneath two broad bulges. A softer, concave section
// between them catches the reflection of the road below the door crease.
function width(y, z) {
  const wheel = bump(z - axles[0], 0.46) + bump(z - axles[1], 0.46)
  const shoulder = y - belt(z) + 0.088
  return (
    0.982 +
    0.018 * wheel -
    0.037 * ((y - 0.79) / 0.55) ** 2 -
    0.012 * bump(y - 0.58, 0.135) +
    0.012 * bump(y - 0.419, 0.047) +
    0.009 * bump(shoulder, 0.026) -
    0.035 * (Math.max(0, shoulder) / 0.088) ** 2
  )
}
const roof = (z) => 1.725 - 0.03 * ((z - 0.78) / 1.3) ** 2
const roofZ = (end, t) =>
  end === -1 ? lerp(-1.2, -0.39, t) - 0.038 * sin(t * PI) : lerp(endZ, 2.075, t) + 0.056 * sin(t * PI)

// Corner radii continue around the ends, so strips of trim and the LED
// signature wrap around the same surface as the nose and tailgate.
function fascia(end, u, y, depth = 0) {
  const corner = (clamp((abs(u) - 0.68) / 0.32, 0, 1) * PI) / 2
  const arc = Math.min(abs(u), 0.68) + 0.32 * sin(corner)
  const sculpt = 0.018 * bump(y - 0.655, 0.085) + 0.024 * bump(y - 0.26, 0.054)
  const z = endZ + (0.3225 - 0.048 * arc ** 2 - 0.09 * (y - 0.77) ** 2 - sculpt) * cos(corner)
  return [
    Math.sign(u) * (width(y, end * endZ) * arc + depth * sin(corner)),
    y,
    end * (z + depth * cos(corner)),
  ]
}

function glazing(s, z, t, offset = 0) {
  const x = lerp(width(belt(z), z), 0.815, t) + 0.031 * sin(t * PI)
  return [s * (x + offset), lerp(belt(z), roof(z), t), z, 0.45 + 0.7 * t]
}

const crown = (u) => 0.065 * (1 - u * u) + 0.026 * u * u * (1 - u ** 14)

function screen(end, u, t) {
  const [x, y, z] = glazing(1, roofZ(end, t), t)
  const curve = 1 - u * u
  return [
    x * u,
    y + lerp(0.065 * curve, crown(u), t),
    z + end * lerp(0.135, 0.055, t) * curve,
    0.65 + 0.6 * t,
  ]
}

function sidePanels({ body, cap, trim, windows, lights }, sign) {
  const flip = sign > 0
  const outer = (z, y, offset = 0) => [sign * (width(y, z) + offset), y, z]
  const stations = [[-endZ, sill]]
  for (const axle of axles) {
    const arch = [[axle - 0.466, sill]]
    for (let i = 0; i <= 24; i++) {
      const a = (PI * i) / 24
      arch.push([axle - 0.46 * cos(a), tire + 0.46 * sin(a)])
    }
    arch.push([axle + 0.466, sill])
    const start = stations.at(-1)[0]
    const steps = Math.ceil((arch[0][0] - start) / 0.154)
    for (let i = 1; i < steps; i++) stations.push([lerp(start, arch[0][0], i / steps), sill])
    stations.push(...arch)

    // Recess the lining behind the wheels and roll the lip outwards.
    trim.patch(
      black,
      arch.length - 1,
      1,
      (u, v, i) => {
        const [z, y] = arch[i]
        return outer(z, y, -0.32 * v)
      },
      flip,
    )
    trim.patch(
      0x090d14,
      arch.length - 1,
      1,
      (u, v, i) => {
        const [z, y] = arch[i]
        return [sign * 0.741, y - v * 0.139, z]
      },
      !flip,
    )
    trim.patch(
      0x1b252e,
      arch.length - 1,
      3,
      (u, v, i) => {
        const [z, y] = arch[i]
        const r = 1 + v * 0.055
        return outer(axle + (z - axle) * r, tire + (y - tire) * r, 0.003 + 0.006 * sin(v * PI))
      },
      flip,
    )
  }
  stations.push([2.157, sill])
  stations.push([endZ, sill])
  // Match the highlight across changes in tessellation at the wheel wells.
  const levels = [
    0, 0.085, 0.154, 0.18, 0.217, 0.25, 0.3, 0.385, 0.55, 0.707, 0.816, 0.857, 0.884, 0.902, 0.933, 0.972, 1,
  ]
  const panelY = (z, base, t) => {
    const top = belt(z)
    return t > 0.88 ? top - 0.735 * (1 - t) : lerp(base, top - 0.0882, t / 0.88)
  }
  const sideStart = body.positions.length / 3
  body.patch(
    0xffffff,
    stations.length - 1,
    levels.length - 1,
    (u, v, i, j) => {
      const [z, bottom] = stations[i]
      const y = panelY(z, bottom, levels[j])
      return [...outer(z, y), 0.46 + 0.55 * (y - sill) + 0.16 * bump(y - 0.415, 0.052)]
    },
    flip,
  )
  body.sides.push([sideStart, body.positions.length / 3])

  // Door gaps, kick plates, inset handles and the track livery.
  const stripe = (color, z0, z1, y, h, offset) =>
    trim.patch(color, Math.ceil((z1 - z0) * 6), 1, (u, v) => outer(lerp(z0, z1, u), y + v * h, offset), flip)
  for (const [a, b] of [
    [-endZ, -2.08],
    [-1.13, 1.045],
    [2, endZ],
  ]) {
    stripe(black, a, b, sill, 0.095, 0.006)
    stripe(silver, a, b, 0.29, 0.022, 0.012)
  }
  trim.patch(
    silver,
    20,
    1,
    (u, v) => {
      const z = (2 * u - 1) * endZ
      return outer(z, belt(z) - 0.018 * (1 - v), 0.005)
    },
    flip,
  )
  for (const z of [-1.065, 0.105, 1.072]) {
    trim.patch(
      black,
      1,
      levels.length - 2,
      (u, v, i, j) => {
        const dz = z > 1 ? -0.111 * (1 - v) - 0.049 * sin(v * PI) : 0.012 * sin(v * PI)
        const pz = z + dz + 0.008 * u
        return outer(pz, panelY(pz, sill, levels[j + 1]), 0.004)
      },
      flip,
    )
  }
  for (const z of [-0.185, 0.83]) {
    const y = belt(z) - 0.165
    trim.dome(black, sign * width(y, z), y, z, 0.011, 0.031, 0.123)
    trim.dome(silver, sign * (width(y, z) + 0.01), y + 0.009, z, 0.012, 0.015, 0.113)
    stripe(0x43545d, z + 0.059, z + 0.066, y, 0.017, 0.023)
  }
  if (sign < 0) {
    trim.patch(
      black,
      24,
      1,
      (u, v) => {
        const ring = (a) => Math.sign(a) * abs(a) ** 0.46
        const z = 1.944 + (0.125 + 0.005 * v) * ring(cos(u * PI * 2))
        const y = 0.94 + (0.078 + 0.005 * v) * ring(sin(u * PI * 2))
        return outer(z, y, 0.006)
      },
      flip,
    )
  }
  stripe(0xf6b046, -1.02, 0.585, 0.383, 0.014, 0.005)
  for (let i = 0; i < 3; i++) {
    trim.patch(
      i === 0 ? 0xffad38 : silver,
      1,
      4,
      (u, v) => outer(0.61 + i * 0.078 + u * 0.052 + 0.082 * v, 0.383 + v * 0.11, 0.005),
      flip,
    )
  }

  const glassPanel = (panels, color, left, right, low, high, offset, count) => {
    panels.patch(
      color,
      count,
      high - low > 0.35 ? 7 : 2,
      (u, v) => {
        const t = lerp(low, high, v)
        return glazing(sign, lerp(left(t), right(t), u), t, offset)
      },
      flip,
    )
  }
  const front = (t) => roofZ(-1, t),
    rear = (t) => roofZ(1, t)
  glassPanel(windows, 0x304759, front, rear, 0, 1, 0, 24)
  glassPanel(cap, 0xffffff, front, rear, 0, 0.048, 0.006, 20)
  glassPanel(trim, silver, front, rear, 0.046, 0.08, 0.009, 20)
  glassPanel(trim, black, front, rear, 0.08, 0.103, 0.009, 20)
  glassPanel(trim, black, front, rear, 0.883, 0.943, 0.006, 20)
  glassPanel(trim, silver, front, rear, 0.918, 0.944, 0.009, 20)
  glassPanel(cap, 0xffffff, front, rear, 0.943, 1, 0.006, 20)
  for (const [z, w, lean] of [
    [0.09, 0.128, 0.042],
    [1.148, 0.117, 0.079],
  ]) {
    const pillar = (t) => z + lean * t
    glassPanel(
      trim,
      0x10151b,
      (t) => pillar(t) - w / 2,
      (t) => pillar(t) + w / 2,
      0.082,
      0.915,
      0.008,
      1,
    )
    glassPanel(
      trim,
      0x485461,
      (t) => pillar(t) - 0.003,
      (t) => pillar(t) + 0.003,
      0.082,
      0.915,
      0.012,
      1,
    )
  }
  glassPanel(trim, black, front, (t) => front(t) + 0.12 + 0.13 * bump(t, 0.285), 0.05, 0.93, 0.009, 1)
  glassPanel(cap, 0xffffff, front, (t) => front(t) + 0.074, 0, 1, 0.009, 1)
  glassPanel(
    trim,
    black,
    (t) => rear(t) - 0.151 - 0.13 * t - 0.14 * bump(1 - t, 0.17),
    rear,
    0.078,
    0.926,
    0.008,
    3,
  )
  // Outboard mirrors, chrome rails and turn strips.
  trim.dome(black, sign * 1.002, 1.232, -0.803, 0.103, 0.035, 0.042)
  cap.dome(0xffffff, sign * 1.102, 1.272, -0.798, 0.118, 0.064, 0.084)
  trim.dome(0x435f72, sign * 1.102, 1.272, -0.751, 0.105, 0.06, 0.04)
  lights.dome(0xffc268, sign * 1.115, 1.26, -0.868, 0.082, 0.008, 0.015)
  trim.patch(
    silver,
    12,
    6,
    (u, v) => {
      const z = lerp(-0.292, 2.056, u)
      const foot = 0.916 * Math.min(1, 12 * u, 12 * (1 - u))
      return [
        sign * (0.728 + 0.021 * cos(v * 2 * PI)),
        roof(z) + 0.031 + foot * (0.027 + 0.014 * sin(v * 2 * PI)),
        z,
      ]
    },
    flip,
  )
}

function panoramicRoof({ cap, trim, windows }) {
  function panel(batch, color, x0, x1, t0, t1) {
    const rows = Math.max(1, Math.ceil((t1 - t0) * 9))
    const cols = Math.max(2, Math.ceil((x1 - x0) * 10))
    batch.patch(
      color,
      cols,
      rows,
      (u, v) => {
        const x = lerp(x0, x1, u),
          t = lerp(t0, t1, v)
        const z = lerp(-0.39, 2.075, t)
        return [x * 0.815, roof(z) + crown(x), z + 0.055 * (2 * t - 1) * (1 - x * x)]
      },
      true,
    )
  }
  panel(cap, 0xffffff, -1, 1, 0, 0.089)
  panel(cap, 0xffffff, -1, 1, 0.882, 1)
  for (const s of [-1, 1]) {
    panel(cap, 0xffffff, 0.902 * s - 0.098, 0.902 * s + 0.098, 0.089, 0.882)
    panel(trim, black, 0.783 * s - 0.021, 0.783 * s + 0.021, 0.089, 0.882)
  }
  panel(trim, black, -0.762, 0.762, 0.089, 0.115)
  panel(windows, 0x20303b, -0.762, 0.762, 0.115, 0.508)
  panel(trim, black, -0.762, 0.762, 0.508, 0.551)
  panel(windows, 0x20303b, -0.762, 0.762, 0.551, 0.853)
  panel(trim, black, -0.762, 0.762, 0.853, 0.882)
  cap.dome(0xffffff, 0, 1.751, -0.352, 0.226, 0.094, 0.175)
  trim.dome(black, 0, 1.773, -0.468, 0.153, 0.044, 0.066)
}

function cabin() {
  const cabin = new Panels()
  // Padded sections with a trapezoidal shoulder and rolled edges. The
  // seat backs recline towards +Z, leaving the headrests just below the roof.
  function padded(color, x, y, z, w, h, d, recline = 0) {
    const contours = [
      [-0.5, 0],
      [-0.5, 0.8],
      [-0.37, 1],
      [0.34, 1],
      [0.48, 0.83],
      [0.5, 0],
    ]
    const edge = (t) => Math.sign(t) * Math.abs(t) ** 0.32
    cabin.patch(
      color,
      8,
      5,
      (u, v, i, j) => {
        const [height, radius] = contours[j]
        const a = PI * (u * 2 + 0.125)
        return [
          x + 0.5 * w * radius * edge(sin(a)),
          y + h * height,
          z + height * recline + 0.5 * d * radius * edge(cos(a)),
          0.42 + 0.55 * v,
        ]
      },
      false,
      'rows',
    )
  }
  padded(black, 0, 0.675, 0.48, 1.316, 0.33, 3.95)
  padded(0x31313b, 0, 1.052, -1.06, 1.862, 0.235, 0.55)
  padded(0x86543a, 0, 1.079, -0.81, 1.82, 0.071, 0.06)
  padded(0x1e3444, 0.13, 1.124, -0.81, 0.76, 0.184, 0.044, -0.04)
  padded(0x66452f, 0, 0.88, -0.284, 0.333, 0.307, 0.94)
  padded(black, 0, 1.677, -0.446, 0.038, 0.162, 0.034, -0.045)
  padded(black, 0, 1.606, -0.445, 0.229, 0.069, 0.061)
  for (const s of [-1, 1]) {
    padded(0x4d382f, s * 0.882, 0.927, 0.547, 0.154, 0.4, 3.43)
    for (const p of [0.115, 1.177]) padded(black, s * 0.779, 1.417, p, 0.073, 0.547, 0.104, 0.055)
    for (const z of [0.02, 0.908, 1.72]) {
      const x = s * 0.432
      padded(0xad7353, x, 0.788, z - 0.208, 0.567, 0.144, 0.567)
      padded(0xb97e57, x, 1.088, z, 0.55, 0.612, 0.193, 0.113)
      padded(0x8d583e, x, 1.137, z - 0.071, 0.345, 0.409, 0.079, 0.069)
      padded(0xca936c, x, 1.449, z + 0.058, 0.312, 0.236, 0.204, 0.027)
    }
  }
  // Driver's wheel, a small instrument cluster on the left and the shelf
  // beneath the rear window remain legible through the smoked glazing.
  padded(black, -0.438, 1.142, -0.848, 0.308, 0.118, 0.1)
  padded(0x272833, -0.433, 1.126, -0.613, 0.32, 0.097, 0.091)
  cabin.patch(0x191923, 24, 6, (u, v) => {
    const a = PI * 2 * u,
      b = PI * 2 * v
    const r = 0.168 + 0.023 * cos(b),
      dy = r * sin(a)
    return [-0.433 + r * cos(a), 1.126 + dy, -0.613 + 0.023 * sin(b) - dy * 0.285]
  })
  padded(black, 0, 1.072, 2.182, 1.91, 0.255, 0.657)
  return cabin.geometry()
}

function ends({ body, cap, trim, windows, lights }, end) {
  const flip = end < 0
  const edge = belt(end * endZ)
  body.patch(
    0xffffff,
    48,
    14,
    (u, v) => [...fascia(end, u * 2 - 1, lerp(sill, edge, v)), 0.54 + 0.5 * v],
    flip,
  )
  const deck = (u, v) => {
    const [x, y, z] = fascia(end, u, edge)
    const w = x / width(y, end * endZ)
    const [, ty, tz] = screen(end, w, 0)
    const pz = lerp(z, tz, v)
    const edgeZ = lerp(end * endZ, roofZ(end, 0), v)
    const py =
      belt(edgeZ) +
      (ty - belt(roofZ(end, 0))) * v +
      (end < 0 ? (0.031 * (1 - w * w) + 0.013 * bump(abs(w) - 0.65 - 0.052 * v, 0.095)) * sin(v * PI) : 0)
    return [w * width(belt(edgeZ), edgeZ), py, pz]
  }
  cap.patch(0xffffff, 48, end < 0 ? 7 : 1, (u, v) => deck(u * 2 - 1, v), flip, end > 0 ? 'cols' : '')
  if (end < 0) {
    for (const s of [-1, 1]) {
      trim.patch(
        0x394651,
        1,
        10,
        (u, v) => {
          const [x, y, z] = deck(s * (0.722 + 0.06 * v + 0.004 * u), v)
          return [x, y + 0.003, z]
        },
        flip !== s < 0,
      )
    }
  }
  windows.patch(0x304958, 20, 8, (u, v) => screen(end, u * 2 - 1, v), flip)
  for (const t of [0, 0.933]) {
    trim.patch(
      black,
      20,
      1,
      (u, v) => {
        const [x, y, z] = screen(end, u * 2 - 1, t + v * 0.067)
        return [x, y + 0.004, z + end * 0.004]
      },
      flip,
    )
  }
  for (const side of [-1, 1]) {
    trim.patch(
      black,
      1,
      6,
      (u, v) => {
        const [x, y, z] = screen(end, side * (0.965 + u * 0.035), v)
        return [x, y, z + end * 0.006]
      },
      flip !== side < 0,
    )
  }

  const band = (batch, color, a, b, y, h, offset) => {
    const cols = Math.max(1, Math.ceil((b - a) * 24))
    batch.patch(
      color,
      cols,
      h > 0.15 ? 2 : 1,
      (u, v) => {
        const k = lerp(a, b, u)
        return fascia(end, k, y + h * v, offset)
      },
      flip,
    )
  }
  const line = end < 0 ? 0.91 : 1.066
  const glow = end < 0 ? 0xe5fbff : 0xff312f
  band(trim, silver, -1, 1, edge - 0.018, 0.018, 0.007)
  band(trim, black, -1, 1, line - 0.058, 0.126, 0.011)
  band(trim, silver, -1, 1, line - 0.033, 0.012, 0.024)
  band(lights, glow, -1, 1, line, 0.036, 0.019)
  for (const s of [-1, 1]) {
    // Tapered light pods and rows of lens elements.
    const pod = (u, v, offset) =>
      fascia(end, s * (0.433 + u * 0.54), line - (0.074 + 0.111 * sin(u * PI)) * (1 - v), offset)
    trim.patch(black, 14, 2, (u, v) => pod(u, v, 0.014), flip !== s < 0)
    lights.patch(glow, 14, 1, (u, v) => pod(u, v * 0.074, 0.021), flip !== s < 0)
    for (let i = end < 0 ? 4 : 0; i < 10; i++) {
      const k = s * (0.529 + i * 0.04)
      band(lights, glow, k - 0.014, k + 0.014, line - 0.111, 0.05 - abs(i - 4) * 0.005, 0.025)
    }
    if (end < 0) {
      // Projector lenses recessed in the dark wing and a swept C-shaped
      // chrome edge on the lower intake.
      for (const x of [0.543, 0.625]) {
        const lens = (u, v) =>
          fascia(
            end,
            s * (x + cos(u * 2 * PI) * 0.037 * v),
            line - 0.083 + sin(u * 2 * PI) * 0.032 * v,
            0.027 + 0.005 * (1 - v),
          )
        trim.patch(alloy, 16, 1, (u, v) => lens(u, 0.73 + 0.27 * v), s < 0)
        lights.patch(0xb6e6ff, 16, 1, (u, v) => lens(u, 0.001 + 0.729 * v), s < 0)
      }
      for (const [color, x, w, depth] of [
        [black, 0.73, 0.122, 0.014],
        [silver, 0.726, 0.016, 0.025],
      ]) {
        trim.patch(
          color,
          4,
          6,
          (u, v) =>
            fascia(
              end,
              s * (x + 0.048 * sin(v * PI) - 0.055 * (1 - v) ** 4 + w * u),
              lerp(0.337, 0.653, v),
              depth,
            ),
          flip !== s < 0,
        )
      }
    } else {
      band(lights, 0xff3925, s * 0.664 - 0.124, s * 0.664 + 0.124, 0.404, 0.032, 0.02)
      trim.patch(
        black,
        1,
        5,
        (u, v) => fascia(end, s * (0.647 + 0.12 * v + 0.01 * u), lerp(0.55, 0.892, v), 0.012),
        s < 0,
      )
    }
  }
  band(trim, black, -1, 1, sill, 0.098, 0.008)
  band(trim, silver, -0.91, 0.91, 0.297, 0.03, 0.016)
  if (end === -1) {
    band(trim, 0x080e14, -0.694, 0.694, 0.325, 0.247, 0.013)
    band(trim, silver, -0.698, 0.698, 0.572, 0.012, 0.016)
    for (let row = 0; row < 5; row++) {
      for (let i = -11; i <= 11; i++) {
        const u = 0.056 * i + 0.026 * (row % 2)
        band(trim, alloy, u - 0.014, u + 0.014, 0.355 + row * 0.044, 0.013, 0.023)
      }
    }
  } else {
    band(trim, silver, -0.72, 0.72, 0.56, 0.022, 0.016)
    band(trim, black, -0.72, 0.72, 0.544, 0.013, 0.012)
    trim.patch(black, 10, 1, (u, v) => {
      const [x, y, z] = screen(1, lerp(-0.38, 0.12, u), 0.071 + v * 0.031)
      return [x, y, z + 0.018]
    })
    cap.dome(0xffffff, 0, 1.731, 2.12, 0.85, 0.042, 0.17)
    lights.dome(0xff3025, 0, 1.732, 2.276, 0.373, 0.014, 0.019)
  }
}

function wheelGeometry() {
  const rim = new Panels()
  const slices = 48
  // Revolve the cross section around +X, including tread grooves and rim.
  const profile = (color, rows) =>
    rim.patch(color, slices, rows.length - 1, (u, v, i, j) => {
      const [x, r, light] = rows[j]
      return [x, r * cos(u * 2 * PI), r * sin(u * 2 * PI), light]
    })
  const rubber = [
    [-0.14, 0.04, 0.28],
    [-0.14, 0.35, 0.41],
    [-0.126, 0.391, 0.57],
    [-0.105, 0.406],
    [-0.048, tire],
    [0.048, tire],
    [0.105, 0.406],
    [0.126, 0.391],
    [0.139, 0.368],
    [0.146, 0.339, 0.79],
    [0.146, 0.311, 0.71],
    [0.14, 0.282, 0.49],
  ]
  profile(0x303136, rubber)
  profile(silver, [
    [0.14, 0.283, 0.56],
    [0.155, 0.275],
    [0.154, 0.264],
    [0.123, 0.252, 0.53],
  ])
  profile(0x18222c, [
    [0.123, 0.254],
    [0.105, 0.214],
    [0.105, 0.03],
  ])
  for (let i = 0; i < 20; i++) {
    const start = (i * PI) / 10
    rim.patch(i % 2 ? silver : alloy, 3, 2, (u, v) => {
      const angle = start + u * (0.133 + 0.113 * v) - 0.084 * v
      const r = 0.059 + 0.207 * (1 - v)
      const bevel = u < 0.1 || u > 0.9
      return [0.154 - v * 0.016 - 0.01 * Number(bevel), r * cos(angle), r * sin(angle), bevel ? 0.47 : 1]
    })
  }
  profile(silver, [
    [0.139, 0.073],
    [0.156, 0.063],
    [0.156, 0.05],
    [0.149, 0.042, 0.15],
    [0.149, 0.001, 0.22],
  ])
  return finishWheel(rim.geometry(), slices, [8, 14, 20, 29, 47, 76, 94, 101, 109, 115, 121, 126])
}

function plates() {
  const positions = []
  for (const s of [-1, 1]) {
    const y = s < 0 ? 0.463 : 0.726
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      positions.push(s * u * 0.2715, y + v * 0.079, s * 2.665)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2))
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7])
  return g
}

function plateMaterial() {
  if (typeof document === 'undefined') return new THREE.MeshBasicMaterial({ color: black })
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 112
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#132436'
  ctx.fillRect(0, 0, 384, 112)
  ctx.lineWidth = 3
  ctx.strokeStyle = '#c2dbdf'
  ctx.strokeRect(6, 6, 372, 100)
  ctx.fillStyle = '#eef7fa'
  ctx.font = 'bold 60px "PingFang SC", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('练秋湖 · M9', 192, 59)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return new THREE.MeshBasicMaterial({ map })
}

function makeParts() {
  const panels = {
    body: new Panels(),
    cap: new Panels(),
    trim: new Panels(),
    windows: new Panels(),
    lights: new Panels(),
  }
  for (const s of [-1, 1]) {
    sidePanels(panels, s)
    ends(panels, s)
    panels.trim.patch(black, 1, 1, (u, v) => [s * 0.678, sill + 0.65 * v, lerp(-endZ, endZ, u)], s > 0)
  }
  panels.trim.patch(black, 1, 1, (u, v) => [(2 * u - 1) * 0.953, sill, (2 * v - 1) * endZ])
  panoramicRoof(panels)
  const parts = { wheel: wheelGeometry(), plate: plates(), cabin: cabin() }
  for (const [name, panel] of Object.entries(panels)) parts[name] = panel.geometry()
  polishSides(parts.body, panels.body.sides, (z, y) => width(y, z))
  parts.plateFinish = plateMaterial()
  parts.footprint = new THREE.PlaneGeometry(2.96, 6.22).rotateX(-PI / 2)
  // Keep the light bars, bumper lips and plates within the homologated body
  // length without distorting either wheel opening or moving the axles.
  const end = vehicleSpec(0).length / 2
  const shoulder = 2.16
  for (const part of ['body', 'cap', 'trim', 'lights', 'plate']) {
    const points = parts[part].attributes.position
    for (let i = 0; i < points.count; i++) {
      const z = points.getZ(i)
      if (abs(z) > shoulder) {
        const factor = (end - shoulder) / (2.66545 - shoulder)
        points.setZ(i, Math.sign(z) * (shoulder + (abs(z) - shoulder) * factor))
      }
    }
  }
  parts.shadow = contactMaterial(2.96, 6.22, axles, 0.845)
  return parts
}

let shared
export function createCar(index) {
  const parts = (shared ??= makeParts())
  const root = new THREE.Group()
  root.name = 'M9-' + index
  const car = new THREE.Group()
  root.add(car)
  function mount(geometry, material, shadow = false) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    car.add(mesh)
    return mesh
  }
  const [coat, accent] = paints[index % paints.length]
  mount(parts.body, enamel(coat), true)
  mount(parts.cap, enamel(accent), true)
  mount(parts.trim, trimFinish)
  const windows = mount(parts.windows, glass)
  const interior = mount(parts.cabin, upholstery)
  const lamps = lampFinish()
  mount(parts.lights, lamps)
  mount(parts.plate, parts.plateFinish)
  const shadow = new THREE.Mesh(parts.footprint, parts.shadow)
  shadow.position.y = 0.023
  root.add(shadow)

  const wheels = new THREE.InstancedMesh(parts.wheel, wheelFinish, 4)
  wheels.castShadow = wheels.receiveShadow = true
  wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  root.add(wheels)
  const transform = new THREE.Matrix4()
  const rotation = new THREE.Euler(0, 0, 0, 'YXZ')
  let roll = 0,
    lastSteer
  const detail = vehicleDetail(root, wheels, windows, interior)
  function update(dt, speed, steer, driven, camera) {
    detail(camera)
    lamps.emissiveIntensity = driven ? 1.68 : 0.42
    car.rotation.z = damp(car.rotation.z, clamp(steer * speed * 0.0018, -0.035, 0.035), 8, dt)
    if (speed === 0 && lastSteer === steer) return
    roll = (roll - (dt * speed) / tire) % (2 * PI)
    lastSteer = steer
    for (let i = 0; i < 4; i++) {
      const s = i % 2 === 0 ? 1 : -1
      rotation.set(s * roll, (s < 0 ? PI : 0) - (i < 2 ? 0.42 * steer : 0), 0)
      transform.makeRotationFromEuler(rotation)
      transform.setPosition(s * 0.845, tire, axles[i >> 1])
      wheels.setMatrixAt(i, transform)
    }
    wheels.instanceMatrix.needsUpdate = true
  }
  update(0, 0, 0, false)
  return { root, update }
}

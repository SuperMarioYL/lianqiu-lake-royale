import * as T from 'three'
import { vehicleSpec } from './fleet.js'
import { enamel, glass, lampFinish, polishSides, trimFinish, upholstery } from './car-finishes.js'
import { contactMaterial, finishWheel, vehicleDetail, wheelFinish } from './car-detail.js'

// Luxeed S7 Max. Metres, road at y=0, nose along local -Z.
// https://hima.auto/zhijie/s7/configuration/
const { sin, cos, abs, PI } = Math
const { lerp, clamp } = T.MathUtils
const model = vehicleSpec(1)
const axles = [-1.526, model.wheelbase - 1.526]
const radius = 0.36425 // 245/45 R20
const sill = 0.164
const endZ = 2.07
const front = -1.155,
  back = 1.91
const white = 0xffffff,
  ink = 0x10151e,
  rubber = 0x2a2e36,
  chrome = 0xc4d1da
const sides = [-1, 1]
const hump = (x, w) => Math.exp(-((x / w) ** 2))

// One indexed buffer per finish. Separate patches preserve the hard folds
// at the wheel lips, lights, window reveals and belt line.
class Skin {
  pos = []
  colors = []
  sides = []
  triangles = []

  patch(color, nx, ny, at, flip = false, weldSeam = true) {
    const c = new T.Color(color)
    const rows = new Int32Array(nx + 1)
    const coincides = (index, x, y, z) =>
      abs(this.pos[3 * index] - x) < 1e-6 &&
      abs(this.pos[3 * index + 1] - y) < 1e-6 &&
      abs(this.pos[3 * index + 2] - z) < 1e-6
    const tri = (a, b, d) => {
      if (a !== b && b !== d && a !== d) this.triangles.push(a, flip ? d : b, flip ? b : d)
    }
    let previous
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const [x, y, z, k = 1] = at(i / nx, j / ny, i, j)
        // Weld the poles of rounded components and the tapered tips of windows.
        // The first and last column of a closed surface also share a normal.
        const left = rows[i - 1],
          above = rows[i]
        if (i && coincides(left, x, y, z)) rows[i] = left
        else if (j && coincides(above, x, y, z)) rows[i] = above
        else if (weldSeam && i === nx && coincides(rows[0], x, y, z)) rows[i] = rows[0]
        else {
          rows[i] = this.pos.length / 3
          this.pos.push(x, y, z)
          this.colors.push(c.r * k, c.g * k, c.b * k)
        }
        if (i && j) {
          tri(previous, above, left)
          tri(left, above, rows[i])
        }
        previous = above
      }
  }

  oval(color, x, y, z, rx, ry, rz, shape = 1) {
    const curve = (v) => Math.sign(v) * Math.abs(v) ** shape
    const small = Math.max(rx, ry, rz) < 0.15
    this.patch(color, small ? 8 : 12, small ? 4 : 6, (u, v) => {
      const a = u * PI * 2,
        b = (v - 0.5) * PI
      const radius = v === 0 || v === 1 ? 0 : cos(b)
      return [x + curve(radius * sin(a)) * rx, y + curve(sin(b)) * ry, z + curve(radius * cos(a)) * rz]
    })
  }

  finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    g.setIndex(this.triangles)
    g.computeVertexNormals()
    return g
  }
}

// The waist climbs towards the tail. The extra crown of the front fenders
// disappears into the two lengthwise hood creases.
function belt(z) {
  const t = clamp((-z - 1.16) / 0.91, 0, 1)
  return 0.921 + 0.025 * z - 0.111 * t * t + 0.026 * hump(z + 1.56, 0.32) + 0.034 * hump(z - 1.89, 0.47)
}
function flank(z, y) {
  const v = (y - sill) / (belt(z) - sill)
  const hips = hump(z - axles[0], 0.58) + hump(z - axles[1], 0.56)
  const flankWidth = 0.93772 + 0.023 * hips - 0.071 * (1 - v) ** 3 - 0.024 * hump(v - 0.32, 0.14)
  return flankWidth + 0.014 * hump(v - 0.78, 0.16) - 0.065 * v ** 15 - 0.036 * (abs(z) / endZ) ** 10
}
function side(s, z, y, depth = 0) {
  return [s * (flank(z, y) + depth), y, z]
}
const roofSpan = (z) => 1 - (((z - front) / (back - front)) * 2 - 1) ** 2
const upper = (z) => belt(z) + 0.449 * roofSpan(z) * (1 - 0.09 * z)
const roofWidth = (z) => flank(z, belt(z)) - 0.19 * roofSpan(z)
function edge(s, z, v, lift = 0) {
  const x = lerp(flank(z, belt(z)), roofWidth(z), v) + 0.023 * sin(PI * v) * roofSpan(z)
  return [s * (x + lift), lerp(belt(z), upper(z), v), z]
}
function roof(u, z, lift = 0) {
  const crown = (1 - u * u) * (0.041 + 0.023 * roofSpan(z)) + 0.018 * (u * u - u ** 10)
  return [
    u * roofWidth(z),
    upper(z) + crown + lift,
    z + (1 - u * u) * lerp(-0.19, 0.155, (z - front) / (back - front)),
  ]
}

function doors({ paint, glass, trim, lit }, s) {
  const flip = s > 0
  const stations = [[-endZ, sill]]
  for (const z of axles) {
    const outline = [[z - 0.406, sill]]
    for (let i = 0; i <= 26; i++) {
      const angle = (i * PI) / 26
      outline.push([z - 0.403 * cos(angle), radius + 0.401 * sin(angle)])
    }
    outline.push([z + 0.406, sill])
    const last = stations.at(-1)[0]
    for (let i = 1; last + i * 0.105 < outline[0][0] - 0.02; i++) stations.push([last + i * 0.105, sill])
    stations.push(...outline)
    trim.patch(ink, outline.length - 1, 1, (u, v, i) => side(s, ...outline[i], -0.325 * v), flip)
    paint.patch(
      white,
      outline.length - 1,
      3,
      (u, v, i) => {
        const [a, b] = outline[i],
          k = 1 + 0.048 * v
        const p = side(
          s,
          z + (a - z) * k,
          Math.max(sill, radius + (b - radius) * k),
          0.002 + 0.009 * sin(v * PI),
        )
        return [...p, 0.61 + 0.39 * v]
      },
      flip,
    )
  }
  stations.push([1.966, sill], [endZ, sill])
  const levels = [
    0, 0.066, 0.094, 0.13, 0.18, 0.28, 0.36, 0.47, 0.62, 0.75, 0.8, 0.84, 0.87, 0.9, 0.935, 0.968, 0.989, 1,
  ]
  const sideStart = paint.pos.length / 3
  paint.patch(
    white,
    stations.length - 1,
    levels.length - 1,
    (u, v, i, j) => {
      const [z, floor] = stations[i],
        y = lerp(floor, belt(z), levels[j])
      return [...side(s, z, y), 0.39 + 0.7 * y - 0.15 * hump(y - 0.375, 0.055)]
    },
    flip,
  )
  paint.sides.push([sideStart, paint.pos.length / 3])
  const band = (color, z0, z1, bottom, top, depth = 0.006) => {
    trim.patch(
      color,
      Math.ceil((z1 - z0) * 10),
      1,
      (u, v) => {
        const z = lerp(z0, z1, u)
        return side(s, z, lerp(bottom(z), top(z), v), depth)
      },
      flip,
    )
  }
  for (const [a, b] of [
    [-endZ, -1.946],
    [-1.106, 1.002],
    [1.846, endZ],
  ]) {
    band(
      ink,
      a,
      b,
      () => sill,
      () => 0.233,
    )
    band(
      0x596370,
      a,
      b,
      () => 0.222,
      () => 0.23,
      0.009,
    )
  }
  // Flush door cuts, handles, charge port and a fine strip of satin brightwork.
  for (const cut of [-1.03, 0.12, 1.06]) {
    trim.patch(
      ink,
      1,
      20,
      (u, v) => {
        let z = cut + 0.007 * u
        if (cut > 1) z += 0.351 * v ** 5 - 0.139 * (1 - v) - 0.073 * sin(v * PI)
        else z += 0.034 * sin(v * PI) - 0.025 * (1 - v)
        return side(s, z, lerp(0.233, belt(z) - 0.012, v), 0.004)
      },
      flip,
    )
  }
  for (const z of [-0.095, 1.065]) {
    const y = belt(z) - 0.113
    trim.oval(ink, s * flank(z, y), y, z, 0.01, 0.022, 0.094, 0.48)
    paint.oval(white, s * (flank(z, y) + 0.005), y, z, 0.009, 0.018, 0.089, 0.47)
  }
  if (s < 0)
    trim.patch(
      ink,
      30,
      1,
      (u, v) => {
        const shape = (n) => Math.sign(n) * abs(n) ** 0.45
        const z = 1.76 + (0.116 + v * 0.005) * shape(cos(2 * PI * u))
        return side(s, z, 0.84 + (0.078 + v * 0.005) * shape(sin(2 * PI * u)), 0.004)
      },
      flip,
    )
  trim.oval(ink, s * flank(-1.159, 0.714), 0.714, -1.159, 0.016, 0.025, 0.065, 0.66)
  const panel = (part, color, a, b, v0, v1, lift, n = 20) => {
    part.patch(
      color,
      n,
      Math.max(1, Math.ceil((v1 - v0) * 7)),
      (u, v) => {
        const h = lerp(v0, v1, v)
        return edge(s, lerp(a(h), b(h), u), h, lift)
      },
      flip,
    )
  }
  const start = () => front,
    end = () => back
  const rearPillar = (v) => 1.622 - 0.318 * v + 0.043 * sin(PI * v)
  const aPillar = (v) => front + 0.115 + 0.084 * v * v
  panel(glass, 0x3f687c, start, end, 0, 1, 0, 44)
  panel(trim, ink, start, end, 0, 0.063, 0.004, 40)
  panel(trim, chrome, start, end, 0.015, 0.039, 0.007, 40)
  panel(trim, ink, start, end, 0.928, 1, 0.005, 40)
  panel(trim, chrome, start, end, 0.954, 0.971, 0.008, 40)
  panel(trim, ink, start, aPillar, 0, 1, 0.007, 4)
  panel(trim, ink, rearPillar, end, 0, 1, 0.007, 12)
  panel(paint, white, (v) => rearPillar(v) + 0.048, end, 0, 1, 0.01, 12)
  for (const [a, w] of [
    [0.175, 0.126],
    [1.135, 0.055],
  ]) {
    panel(
      trim,
      ink,
      (v) => a + 0.062 * v - w / 2,
      (v) => a + 0.062 * v + w / 2,
      0.05,
      0.95,
      0.008,
      2,
    )
    panel(
      trim,
      0x58616a,
      (v) => a + 0.062 * v,
      (v) => a + 0.062 * v + 0.005,
      0.06,
      0.934,
      0.011,
      1,
    )
  }
  // Door-mounted swept mirrors.
  trim.oval(ink, s * 0.94, 0.964, -0.82, 0.12, 0.03, 0.047, 0.68)
  trim.oval(ink, s * 1.049, 1.001, -0.82, 0.121, 0.055, 0.08, 0.73)
  paint.oval(white, s * 1.046, 1.027, -0.835, 0.12, 0.047, 0.081, 0.76)
  trim.oval(0x8197a4, s * 1.05, 1.003, -0.769, 0.103, 0.047, 0.033, 0.68)
  lit.oval(0xffc983, s * 1.062, 1.006, -0.898, 0.084, 0.005, 0.012)
}

function canopy({ glass, trim, paint }) {
  function strip(part, color, a, b, z0, z1, lift = 0) {
    part.patch(
      color,
      Math.max(1, Math.ceil((b - a) * 12)),
      Math.max(1, Math.ceil((z1 - z0) * 14)),
      (u, v) => roof(lerp(a, b, u), lerp(z0, z1, v), lift),
      true,
    )
  }
  strip(glass, 0x516679, -1, 1, front, back)
  strip(trim, ink, -1, 1, front, front + 0.058, 0.006)
  strip(trim, ink, -1, 1, back - 0.096, back, 0.006)
  strip(trim, 0x182634, -0.92, 0.92, -0.317, 0.883, 0.003)
  for (const s of sides) {
    strip(trim, ink, 0.938 * s - 0.062, 0.938 * s + 0.062, front, back, 0.006)
    strip(paint, white, 0.942 * s - 0.047, 0.942 * s + 0.047, 0.834, back, 0.009)
    strip(trim, 0x879398, 0.936 * s - 0.005, 0.936 * s + 0.005, front, 0.872, 0.008)
  }
  strip(trim, ink, -0.92, 0.92, 0.012, 0.069, 0.009)
  // Low profile pod on the leading edge of the dark panoramic glass.
  trim.oval(ink, 0, 1.415, -0.221, 0.177, 0.059, 0.123, 0.66)
  trim.oval(0x132e44, 0, 1.426, -0.322, 0.126, 0.022, 0.024, 0.47)
}

// Rounded corners use the same coordinates for bodywork and lamp ribbons.
function fascia(s, u, v, depth = 0) {
  const a = u * PI * 0.5,
    x = sin(a),
    factor = cos(a)
  const h = lerp(sill, belt(s * endZ), v)
  const push = 0.402 - 0.128 * (v - 0.5) ** 2 - 0.024 * hump(v - 0.112, 0.1)
  const y = h + (s < 0 ? -0.045 : 0.008) * factor * factor * v
  return [x * (flank(s * endZ, h) + depth), y, s * (endZ + factor ** 0.66 * push + depth * factor)]
}
function face({ paint, trim, lit }, s) {
  const head = s < 0
  paint.patch(white, 48, 16, (u, v) => [...fascia(s, 2 * u - 1, v), 0.47 + 0.62 * v], head)
  trim.patch(ink, 32, 1, (u, v) => {
    const [x, y, z] = fascia(s, u * 2 - 1, 0)
    return [x, y, lerp(z, s * endZ, v)]
  })
  // Recess a dark mounting surround into the curved bumper, leaving only
  // the outer edge exposed around the flat plate.
  trim.oval(ink, 0, head ? 0.375 : 0.591, s * 2.451, 0.25, 0.079, 0.032, 0.23)
  const start = head ? front : back
  const bonnet = (u, v) => {
    const [x, y, z] = fascia(s, u, 1),
      a = sin((u * PI) / 2)
    const [tx, ty, tz] = roof(a, start)
    const edge = lerp(s * endZ, start, v)
    const [bx, by] = side(Math.sign(u), edge, belt(edge))
    const k = abs(a)
    const crease = head ? 0.012 * hump(k - 0.62 - v * 0.1, 0.075) : 0.018 * hump(v - 0.3, 0.15)
    return [
      lerp(x, tx, v) +
        (bx - lerp(Math.sign(u) * flank(s * endZ, belt(s * endZ)), Math.sign(u) * roofWidth(start), v)) * k,
      lerp(y, ty, v) +
        (by - lerp(belt(s * endZ), belt(start), v)) * k * k +
        sin(v * PI) * (0.038 + crease) * (1 - k ** 10),
      lerp(z, tz, v),
    ]
  }
  paint.patch(white, 48, head ? 12 : 5, (u, v) => bonnet(u * 2 - 1, v), head)
  function stripe(batch, color, a, b, base, top, offset, segments = 24) {
    batch.patch(
      color,
      segments,
      1,
      (u, v) => {
        const p = lerp(a, b, u)
        return fascia(s, p, lerp(base(abs(p)), top(abs(p)), v), offset)
      },
      head,
    )
  }
  const baseline = (x) => (head ? 0.812 + 0.089 * x * x : 0.79 + 0.018 * x * x)
  stripe(
    trim,
    ink,
    -0.884,
    0.884,
    (x) => baseline(x) - 0.031,
    (x) => baseline(x) + 0.052,
    0.004,
    56,
  )
  stripe(lit, head ? 0xdffaff : 0xff2337, -0.854, 0.854, baseline, (x) => baseline(x) + 0.031, 0.009, 56)
  stripe(
    trim,
    ink,
    -1,
    1,
    () => 0.001,
    (x) => (head ? 0.108 : 0.197 - 0.112 * x ** 6),
    0.006,
    56,
  )
  stripe(
    trim,
    0x4d5967,
    -0.97,
    0.97,
    () => 0.025,
    () => 0.045,
    0.011,
    56,
  )
  for (const side of sides) {
    const a = side * 0.325,
      b = side * 0.855
    const opening = (x) =>
      baseline(x) - (0.031 + (head ? 0.149 : 0.095) * Math.max(0, sin((PI * (x - 0.325)) / 0.53)) ** 0.74)
    stripe(trim, 0x0c141f, Math.min(a, b), Math.max(a, b), opening, (x) => baseline(x) + 0.013, 0.006)
    if (head) {
      for (let j = 0; j < 4; j++) {
        const u = side * (0.469 + j * 0.068)
        stripe(
          trim,
          0x8b9caa,
          u - 0.029,
          u + 0.029,
          (x) => baseline(x) - 0.124,
          (x) => baseline(x) - 0.024,
          0.012,
          4,
        )
        stripe(
          lit,
          0xd1f3ff,
          u - 0.022,
          u + 0.022,
          (x) => baseline(x) - 0.101,
          (x) => baseline(x) - 0.039,
          0.014,
          4,
        )
      }
      stripe(
        lit,
        0xf3fbff,
        side * 0.755 - 0.056,
        side * 0.755 + 0.056,
        (x) => opening(x) + 0.009,
        (x) => opening(x) + 0.033,
        0.011,
        8,
      )
      const vent = (x) => clamp((x - 0.646) / 0.236, 0, 1)
      stripe(
        trim,
        ink,
        side * 0.764 - 0.118,
        side * 0.764 + 0.118,
        (x) => 0.092 + 0.074 * vent(x),
        (x) => 0.143 + 0.6 * (1 - (vent(x) - 0.68) ** 2 * 1.78),
        0.006,
        18,
      )
      stripe(
        trim,
        0x394650,
        side * 0.779 - 0.024,
        side * 0.779 + 0.024,
        () => 0.203,
        () => 0.55,
        0.012,
        4,
      )
      stripe(
        lit,
        0xe9fbff,
        side * 0.76 - 0.018,
        side * 0.76 + 0.018,
        () => 0.458,
        () => 0.697,
        0.014,
        3,
      )
      trim.patch(
        ink,
        1,
        15,
        (u, v) => {
          const p = bonnet(side * (0.457 + 0.061 * v + 0.004 * u), v)
          return [p[0], p[1] + 0.002, p[2]]
        },
        side * s < 0,
      )
    } else {
      stripe(
        lit,
        0xe2162c,
        side * 0.612 - 0.219,
        side * 0.612 + 0.219,
        (x) => opening(x) + 0.01,
        (x) => opening(x) + 0.037,
        0.011,
        24,
      )
      for (let i = 0; i < 8; i++) {
        const t = side * (0.465 + 0.031 * i)
        stripe(
          lit,
          0xff2736,
          t - 0.009,
          t + 0.009,
          (x) => opening(x) + 0.046,
          (x) => baseline(x) - 0.016,
          0.014,
          2,
        )
      }
      stripe(
        lit,
        0xeb201e,
        side * 0.59 - 0.086,
        side * 0.59 + 0.086,
        () => 0.24,
        () => 0.27,
        0.01,
        8,
      )
    }
  }
  if (head) {
    stripe(
      trim,
      ink,
      -0.53,
      0.53,
      () => 0.06,
      (x) => 0.347 - 0.061 * (x / 0.53) ** 6,
      0.013,
      36,
    )
    for (let i = 0; i < 4; i++)
      stripe(
        trim,
        0x30333c,
        -0.47,
        0.47,
        () => 0.112 + 0.047 * i,
        () => 0.124 + 0.047 * i,
        0.018,
        36,
      )
    // Satin diamond at the leading edge of the bonnet.
    for (const sign of sides)
      trim.patch(chrome, 1, 2, (u, v) => {
        const p = bonnet((v - 0.5) * 0.056, sign * (0.044 - 0.031 * u) * (1 - abs(v * 2 - 1)) + 0.082)
        return [p[0], p[1] + 0.005, p[2]]
      })
  } else {
    // Integrated ducktail.
    trim.patch(0x202b37, 36, 4, (u, v) => {
      const p = bonnet((u * 2 - 1) * 0.698, v * 0.262)
      return [p[0], p[1] + 0.019 + 0.014 * sin(v * PI), p[2] + 0.012 * (1 - v)]
    })
    for (let i = -2; i <= 2; i++) trim.oval(0x313641, i * 0.117, 0.25, 2.45, 0.012, 0.061, 0.032, 0.42)
  }
}

function cockpit({ trim, leather, lit }) {
  const umber = 0x8c573e,
    hide = 0xe8b485
  leather.oval(ink, 0, 0.404, 0.15, 0.792, 0.137, 1.69, 0.24)
  for (const s of sides) {
    leather.oval(umber, s * 0.795, 0.674, 0.087, 0.07, 0.221, 1.161, 0.34)
    leather.oval(ink, s * 0.808, 0.82, 0.109, 0.06, 0.035, 1.15, 0.4)
    for (const seat of [0.043, 1.129]) {
      const x = s * 0.398
      leather.oval(umber, x, 0.537, seat - 0.24, 0.282, 0.083, 0.289, 0.49)
      leather.oval(hide, x, 0.608, seat - 0.234, 0.239, 0.042, 0.271, 0.56)
      leather.oval(umber, x, 0.825, seat, 0.277, 0.287, 0.112, 0.57)
      leather.oval(hide, x, 0.846, seat - 0.06, 0.211, 0.263, 0.083, 0.6)
      for (const sign of sides)
        leather.oval(umber, x + sign * 0.224, 0.844, seat - 0.085, 0.047, 0.221, 0.08, 0.52)
      leather.oval(hide, x, 1.172, seat + 0.036, 0.168, 0.126, 0.109, 0.57)
    }
  }
  leather.oval(ink, 0, 0.803, -1.047, 0.813, 0.116, 0.246, 0.36)
  leather.oval(umber, 0, 0.863, -0.837, 0.806, 0.068, 0.079, 0.53)
  leather.oval(ink, 0, 0.679, -0.281, 0.117, 0.081, 0.492, 0.35)
  trim.oval(ink, 0, 0.986, -0.795, 0.188, 0.108, 0.029, 0.22)
  lit.oval(0x5d98c7, 0, 0.986, -0.769, 0.174, 0.093, 0.005, 0.26)
  trim.oval(ink, -0.407, 0.926, -0.989, 0.162, 0.056, 0.066, 0.32)
  trim.oval(ink, -0.392, 0.921, -0.663, 0.129, 0.061, 0.06, 0.58)
  trim.patch(ink, 32, 6, (u, v) => {
    const a = u * 2 * PI,
      b = v * 2 * PI,
      r = 0.164 + 0.018 * cos(b)
    const y = r * sin(a) * 0.842
    return [-0.392 + r * cos(a), 0.921 + y, -0.652 + 0.018 * sin(b) - 0.26 * y]
  })
  trim.oval(ink, 0, 1.283, -0.412, 0.092, 0.032, 0.024, 0.44)
  trim.oval(ink, 0, 0.917, 1.811, 0.778, 0.076, 0.296, 0.44)
}

function alloyWheel() {
  const rim = new Skin()
  // Outward face points +X. The other two wheels rotate by pi around Y.
  function revolve(color, profile) {
    // Tread UVs wrap from 1 back to 0 at a separate seam vertex.
    rim.patch(
      color,
      40,
      profile.length - 1,
      (u, v, i, j) => {
        const [x, r, g] = profile[j]
        return [x, r * cos(2 * PI * u), r * sin(2 * PI * u), g]
      },
      false,
      color !== rubber,
    )
  }
  revolve(rubber, [
    [-0.122, 0.001, 0.35],
    [-0.122, 0.317],
    [-0.111, 0.35],
    [-0.086, radius],
    [-0.035, radius],
    [-0.032, 0.358, 0.5],
    [-0.026, radius],
    [0.074, radius],
    [0.102, 0.356],
    [0.12, 0.339],
    [0.123, 0.312],
    [0.119, 0.305, 0.67],
    [0.122, 0.293],
    [0.117, 0.267],
  ])
  revolve(chrome, [
    [0.116, 0.268],
    [0.127, 0.259],
    [0.127, 0.252],
    [0.108, 0.243, 0.6],
  ])
  revolve(ink, [
    [0.106, 0.245],
    [0.085, 0.227],
    [0.085, 0.001],
  ])
  revolve(0x555864, [
    [0.09, 0.208],
    [0.094, 0.191],
    [0.093, 0.113],
  ])
  rim.oval(0xda3429, 0.104, 0.014, -0.177, 0.013, 0.074, 0.038, 0.56)
  for (let i = 0; i < 5; i++) {
    const a = (i * PI * 2) / 5
    for (const side of sides) {
      const spoke = (color, start, end, offset) => {
        rim.patch(color, 3, 3, (u, v) => {
          const theta = a + side * (0.085 + 0.195 * v + lerp(start, end, u)) + 0.045 * v
          const r = 0.063 + 0.19 * v
          return [0.119 - 0.012 * sin(PI * v) + offset + 0.004 * sin(PI * u), r * cos(theta), r * sin(theta)]
        })
      }
      spoke(0x394052, -0.093, 0.12, 0)
      spoke(chrome, -0.077, 0.023, 0.004)
    }
    rim.oval(0x828790, 0.123, 0.051 * cos(a), 0.051 * sin(a), 0.008, 0.008, 0.008)
  }
  revolve(0x292f35, [
    [0.117, 0.078],
    [0.126, 0.064],
    [0.124, 0.001],
  ])
  revolve(chrome, [
    [0.124, 0.034],
    [0.128, 0.031],
    [0.125, 0.029],
  ])
  return finishWheel(rim.finish(), 40, [8, 14, 20, 29, 46, 47, 49, 87, 96, 104, 110, 114, 118, 126])
}

function plates() {
  const geometry = new T.BufferGeometry()
  const positions = [],
    uv = [],
    indices = []
  for (const end of sides) {
    const y = end < 0 ? 0.375 : 0.591
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      positions.push(0.23 * end * u, y + 0.07 * v, model.length * 0.5 * end)
      uv.push(u * 0.5 + 0.5, v * 0.5 + 0.5)
    }
    const j = end < 0 ? 0 : 4
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3)
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  const material = new T.MeshBasicMaterial({ color: ink })
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 448
    canvas.height = 136
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#121b27'
    ctx.fillRect(0, 0, 448, 136)
    ctx.strokeStyle = '#b9c0c9'
    ctx.lineWidth = 3
    ctx.strokeRect(6, 6, 436, 124)
    ctx.fillStyle = '#f2fff9'
    ctx.font = '600 66px "PingFang SC", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('智界  新S7', 224, 74)
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    material.map = map
    material.color.set(white)
  }
  return { geometry, material }
}

function createParts() {
  const panels = {
    paint: new Skin(),
    trim: new Skin(),
    leather: new Skin(),
    lit: new Skin(),
    glass: new Skin(),
  }
  for (const side of sides) {
    doors(panels, side)
    face(panels, side)
    panels.trim.patch(ink, 1, 1, (u, v) => [side * 0.661, sill + 0.6 * v, lerp(-endZ, endZ, u)])
  }
  panels.trim.patch(ink, 1, 1, (u, v) => [(u * 2 - 1) * 0.854, sill, (v * 2 - 1) * endZ])
  canopy(panels)
  cockpit(panels)
  const parts = {}
  for (const [key, panel] of Object.entries(panels)) parts[key] = panel.finish()
  polishSides(parts.paint, panels.paint.sides, flank)
  parts.rim = alloyWheel()
  parts.plate = plates()
  parts.shadow = new T.PlaneGeometry(2.85, 5.87).rotateX(-PI * 0.5)
  parts.shadowFinish = contactMaterial(2.85, 5.87, axles, 0.837)
  parts.paints = [enamel(0x5bb999, T.DoubleSide), enamel(0xe8edf1, T.DoubleSide)]
  return parts
}

let shared
export function createLuxeed(index) {
  const p = (shared ??= createParts())
  const root = new T.Group(),
    shell = new T.Group()
  root.name = '智界 新S7 · ' + (index === 5 ? '陶瓷白' : '极光绿')
  root.add(shell)
  const lamps = lampFinish()
  function mount(geo, material) {
    const mesh = new T.Mesh(geo, material)
    mesh.castShadow = mesh.receiveShadow = true
    shell.add(mesh)
    return mesh
  }
  mount(p.paint, p.paints[index === 5 ? 1 : 0])
  mount(p.trim, trimFinish)
  const interior = mount(p.leather, upholstery)
  const windows = mount(p.glass, glass)
  mount(p.lit, lamps)
  mount(p.plate.geometry, p.plate.material)
  const shadow = new T.Mesh(p.shadow, p.shadowFinish)
  shadow.position.y = 0.026
  const wheels = new T.InstancedMesh(p.rim, wheelFinish, 4)
  wheels.receiveShadow = true
  wheels.instanceMatrix.setUsage(T.DynamicDrawUsage)
  root.add(wheels, shadow)
  const matrix = new T.Matrix4(),
    rotation = new T.Euler(0, 0, 0, 'YXZ')
  let roll = 0,
    lastSteer = NaN
  const detail = vehicleDetail(root, wheels, windows, interior)
  function update(dt, speed, steer, driven, camera) {
    detail(camera)
    lamps.emissiveIntensity = driven ? 1.76 : 0.44
    shell.rotation.z = T.MathUtils.damp(shell.rotation.z, clamp(speed * steer * 0.002, -0.03, 0.03), 10, dt)
    if (!speed && steer === lastSteer) return
    roll = (roll - (dt * speed) / radius) % (PI * 2)
    for (let i = 0; i < 4; i++) {
      const sign = i % 2 === 0 ? 1 : -1
      rotation.set(sign * roll, (sign < 0 ? PI : 0) - (i < 2 ? 0.425 * steer : 0), 0)
      matrix.makeRotationFromEuler(rotation)
      matrix.setPosition(sign * 0.837, radius, axles[i >> 1])
      wheels.setMatrixAt(i, matrix)
    }
    lastSteer = steer
    wheels.instanceMatrix.needsUpdate = true
  }
  update(0, 0, 0, false)
  return { root, update }
}

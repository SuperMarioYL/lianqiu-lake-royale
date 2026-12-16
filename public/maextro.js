import * as T from 'three'
import { vehicleSpec } from './fleet.js'
import { enamel, glass, lampFinish, polishSides, trimFinish, upholstery } from './car-finishes.js'
import { contactMaterial, finishWheel, vehicleDetail, wheelFinish } from './car-detail.js'

// S800, in metres. The overall dimensions and wheelbase follow the published
// figures. Sections and overhangs are a visual reconstruction, not CAD data.
const { sin, cos, PI, abs, sign, exp } = Math
const { lerp, damp, clamp } = T.MathUtils
const tau = PI * 2
const spec = vehicleSpec(2)
const axleZ = [-1.765, spec.wheelbase - 1.765]
const radius = 0.378
const end = 2.32
const sill = 0.164
const silver = 0xe4e8ea,
  pewter = 0x85909a,
  graphite = 0x242931,
  black = 0x080c15
const ice = 0xe1fcff,
  ruby = 0xff182c
const gauss = (x) => exp(-x * x)
const curve = (x, power) => sign(x) * abs(x) ** power
const sides = [-1, 1]

// Curved body patches share indexed vertices internally; seams at panel
// boundaries let the highlights break where the real sheet metal folds.
class Skin {
  points = []
  colors = []
  sides = []
  indices = []

  grid(color, nx, ny, sample, reverse = false) {
    const start = this.points.length / 3
    const tint = new T.Color(color)
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const [x, y, z, k = 1] = sample(i / nx, j / ny, i, j)
        this.points.push(x, y, z)
        this.colors.push(tint.r * k, tint.g * k, tint.b * k)
        if (i === nx || j === ny) continue
        const a = start + j * (nx + 1) + i,
          b = a + nx + 1
        if (reverse) this.indices.push(a, b, a + 1, b, b + 1, a + 1)
        else this.indices.push(a, a + 1, b, b, a + 1, b + 1)
      }
  }

  // Closed rounded cross sections. A low power makes the outline squarer.
  form(color, x, y, z, rx, ry, rz, power = 0.56, lean = 0) {
    this.grid(color, 12, 6, (u, v) => {
      const phi = (v - 0.5) * 3.136
      const dy = ry * curve(sin(phi), power)
      return [
        x + rx * curve(sin(tau * u) * cos(phi), power),
        y + dy,
        z + rz * curve(cos(tau * u) * cos(phi), power) + lean * dy,
        0.67 + 0.37 * v,
      ]
    })
  }

  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.points, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
}

const belt = (z) => 0.916 + 0.017 * z - 0.036 * gauss((z + end) / 0.5)
const ledge = (z) => belt(z) + 0.072 + 0.018 * gauss((z + 1.5) / 0.66)
const roofY = (z) => 1.44 - 0.053 * (z - 0.45) ** 2
const pillarZ = (s, t) =>
  s < 0 ? lerp(-1.112, -0.234, t) - 0.048 * sin(PI * t) : lerp(2.122, 1.23, t) + 0.105 * sin(PI * t)

function halfWidth(z, y) {
  const wheel = gauss((z - axleZ[0]) / 0.48) + gauss((z - axleZ[1]) / 0.46)
  return (
    0.96 +
    0.029 * wheel -
    0.048 * ((y - 0.694) / 0.55) ** 2 -
    0.013 * gauss((y - 0.46 - 0.012 * z) / 0.15) +
    0.017 * gauss((y - 0.31) / 0.044) +
    0.011 * gauss((y - belt(z) + 0.042) / 0.025) -
    0.062 * Math.max(0, (y - belt(z) + 0.015) / 0.087) ** 1.78
  )
}

function sidework({ lower, upper, trim, light }, s) {
  const side = (z, y, bias = 0) => [s * (halfWidth(z, y) + bias), y, z]
  const grid = (skin, color, nx, ny, map) => skin.grid(color, nx, ny, map, s > 0)
  const sillEdges = [[-end, sill]]
  for (const z of axleZ) {
    const from = sillEdges.at(-1)[0]
    const n = Math.ceil((z - 0.452 - from) / 0.13)
    for (let i = 1; i < n; i++) sillEdges.push([lerp(from, z - 0.452, i / n), sill])
    const arch = [[z - 0.439, sill]]
    for (let i = 0; i <= 28; i++) {
      const angle = (i * PI) / 28
      arch.push([z - 0.429 * cos(angle), radius + 0.424 * sin(angle)])
    }
    arch.push([z + 0.439, sill])
    sillEdges.push(...arch)
    // Shadowed liner, colour-keyed rolled lip, fine machined bright edge.
    grid(trim, black, 30, 1, (u, v, i) => side(...arch[i], -0.345 * v))
    grid(lower, 0xffffff, 30, 3, (u, v, i) => {
      const [x, h] = arch[i]
      return side(z + (x - z) * (1 + v * 0.074), h + (h - radius) * v * 0.074, 0.003 * sin(v * PI) + 0.002)
    })
    grid(trim, graphite, 30, 1, (u, v, i) => {
      const [x, h] = arch[i]
      return side(z + (x - z) * (1 + v * 0.017), h + (h - radius) * v * 0.017, 0.004)
    })
  }
  sillEdges.push([2.18, sill], [end, sill])
  const levels = [0, 0.11, 0.15, 0.19, 0.27, 0.4, 0.6, 0.78, 0.84, 0.89, 0.926, 0.951, 0.969, 0.984, 1]
  function panel(z, bottom, v) {
    const width = belt(z) - bottom
    const y = belt(z) - Math.min(width * (1 - v), v > 0.81 ? 0.6 * (1 - v) : width)
    return [...side(z, y), 0.44 + 0.6 * (y - sill) + 0.22 * gauss((y - 0.32) / 0.055)]
  }
  const lowerStart = lower.points.length / 3
  grid(lower, 0xffffff, sillEdges.length - 1, levels.length - 1, (u, v, i, j) =>
    panel(...sillEdges[i], levels[j]),
  )
  lower.sides.push([lowerStart, lower.points.length / 3])
  const upperStart = upper.points.length / 3
  grid(upper, 0xffffff, 62, 6, (u, v) => {
    const z = lerp(-end, end, u)
    return side(z, lerp(belt(z), ledge(z), v))
  })
  upper.sides.push([upperStart, upper.points.length / 3])
  function band(skin, color, z0, z1, y0, y1, bias) {
    grid(skin, color, Math.ceil((z1 - z0) * 11), 1, (u, v) => {
      const z = lerp(z0, z1, u)
      return side(z, lerp(y0(z), y1(z), v), bias)
    })
  }
  band(
    trim,
    silver,
    -end,
    end,
    (z) => belt(z) - 0.01,
    (z) => belt(z) + 0.004,
    0.005,
  )
  band(
    trim,
    pewter,
    -end,
    end,
    (z) => belt(z) - 0.024,
    (z) => belt(z) - 0.02,
    0.005,
  )
  for (const [a, b] of [
    [-end, -2.206],
    [-1.324, 1.164],
    [2.046, end],
  ]) {
    band(
      trim,
      black,
      a,
      b,
      () => sill,
      () => 0.22,
      0.005,
    )
    band(
      trim,
      silver,
      a,
      b,
      () => 0.22,
      () => 0.254,
      0.009,
    )
    band(
      trim,
      pewter,
      a,
      b,
      () => 0.254,
      () => 0.259,
      0.009,
    )
  }
  // Four doors, rearward sweeping shut lines and recessed star handles.
  for (const z of [-1.108, 0.11, 1.347]) {
    grid(trim, 0x131526, 1, 22, (u, v) => {
      const seam = z + (z > 1 ? -0.219 * (1 - v) + 0.14 * sin(v * PI) : 0.032 * (1 - v))
      return side(seam + u * 0.008, lerp(0.257, ledge(seam), v), 0.006)
    })
  }
  for (const z of [-0.125, 1.073]) {
    const y = belt(z) - 0.105
    grid(trim, black, 18, 5, (u, v) => {
      const dz = 0.13 * (2 * u - 1)
      return side(z + dz, y + 0.023 * (2 * v - 1) * Math.sqrt(1 - (dz / 0.134) ** 6), 0.004)
    })
    band(
      trim,
      silver,
      z - 0.136,
      z + 0.136,
      () => y + 0.006,
      () => y + 0.022,
      0.009,
    )
    for (let j = -4; j <= 4; j++) {
      const p = z + j * 0.024
      band(
        light,
        ice,
        p - 0.003,
        p + 0.003,
        () => y - 0.011,
        () => y - 0.005,
        0.009,
      )
    }
  }
  // Side marker below the mirror.
  band(
    trim,
    silver,
    -1.271,
    -0.881,
    () => 0.784,
    () => 0.797,
    0.004,
  )
  band(
    trim,
    black,
    -1.259,
    -1.108,
    () => 0.763,
    () => 0.789,
    0.006,
  )
  trim.form(black, s * 0.997, 1.04, -0.79, 0.115, 0.025, 0.069, 0.72)
  upper.form(0xffffff, s * 1.104, 1.076, -0.752, 0.107, 0.054, 0.091, 0.68)
  trim.form(black, s * 1.105, 1.045, -0.743, 0.108, 0.031, 0.095, 0.65)
  trim.form(pewter, s * 1.115, 1.075, -0.692, 0.086, 0.045, 0.043, 0.66)
  light.form(ice, s * 1.129, 1.063, -0.827, 0.069, 0.005, 0.018, 0.58)
}

function cabinPoint(z, t, bias = 0) {
  return [lerp(halfWidth(z, ledge(z)), 0.72, t) + 0.028 * sin(t * PI) + bias, lerp(ledge(z), roofY(z), t), z]
}
function screen(s, k, t, bias = 0) {
  const [x, y, z] = cabinPoint(pillarZ(s, t), t)
  const c = 1 - k * k
  return [k * x, y + c * lerp(0.045, 0.052, t) + bias, z + s * (c * lerp(0.182, 0.08, t) + bias)]
}

function glasshouse({ trim, upper, windows }) {
  for (const s of sides) {
    function panel(batch, col, z0, z1, t0, t1, bias, columns) {
      batch.grid(
        col,
        columns,
        Math.ceil((t1 - t0) * 10),
        (u, v) => {
          const t = lerp(t0, t1, v)
          const [x, y, z] = cabinPoint(lerp(z0(t), z1(t), u), t, bias)
          return [s * x, y, z]
        },
        s > 0,
      )
    }
    const front = (t) => pillarZ(-1, t),
      back = (t) => pillarZ(1, t)
    // C-pillar turns in below the quarter light.
    const elbow = (t) => 1.794 - 0.434 * t + 0.082 * sin(PI * t) - 0.232 * gauss(t / 0.106)
    panel(windows, 0x516278, front, elbow, 0, 1, 0, 22)
    panel(upper, 0xffffff, elbow, back, 0, 1, 0, 8)
    panel(trim, black, front, elbow, 0, 0.066, 0.006, 24)
    panel(trim, silver, front, elbow, 0, 0.032, 0.011, 24)
    panel(trim, black, front, elbow, 0.91, 1, 0.005, 24)
    panel(upper, 0xffffff, front, back, 0.953, 1, 0.008, 26)
    panel(trim, silver, front, elbow, 0.928, 0.96, 0.012, 24)
    panel(trim, black, front, (t) => front(t) + 0.12, 0, 1, 0.006, 2)
    panel(upper, 0xffffff, front, (t) => front(t) + 0.067, 0, 1, 0.011, 2)
    panel(
      trim,
      silver,
      (t) => front(t) + 0.061,
      (t) => front(t) + 0.078,
      0.03,
      0.95,
      0.013,
      1,
    )
    panel(
      trim,
      silver,
      (t) => elbow(t) - 0.02,
      (t) => elbow(t) + 0.015,
      0.012,
      0.947,
      0.008,
      2,
    )
    trim.grid(
      silver,
      4,
      2,
      (u, v) => {
        const t = 0.457 + (v - 0.5) * (0.04 + 0.217 * (1 - abs(2 * u - 1)))
        const [x, y, z] = cabinPoint(1.755 + (u - 0.5) * 0.073, t, 0.014)
        return [s * x, y, z]
      },
      s > 0,
    )
    for (const [z, w, lean] of [
      [0.09, 0.137, 0.048],
      [1.183, 0.08, -0.091],
    ]) {
      panel(
        trim,
        black,
        (t) => z + lean * t - w / 2,
        (t) => z + lean * t + w / 2,
        0.03,
        0.933,
        0.007,
        2,
      )
      panel(
        trim,
        pewter,
        (t) => z + lean * t - 0.003,
        (t) => z + lean * t + 0.003,
        0.031,
        0.927,
        0.008,
        1,
      )
    }
    windows.grid(0x657385, 24, 12, (u, v) => screen(s, u * 2 - 1, v), s < 0)
    for (const edge of [0, 0.927])
      trim.grid(black, 24, 1, (u, v) => screen(s, 2 * u - 1, edge + 0.073 * v, 0.004), s < 0)
    for (const side of sides) {
      trim.grid(black, 1, 12, (u, v) => screen(s, side * (0.929 + 0.071 * u), v, 0.005), s !== side)
      upper.grid(0xffffff, 1, 12, (u, v) => screen(s, side * (0.967 + 0.033 * u), v, 0.007), s !== side)
    }
  }
  const roof = (k, t, bias = 0) => {
    const [x0, y0, z0] = screen(-1, k, 1),
      [, y1, z1] = screen(1, k, 1)
    return [x0, lerp(y0, y1, t) + 0.029 * sin(t * PI) + bias, lerp(z0, z1, t)]
  }
  upper.grid(0xffffff, 22, 10, (u, v) => roof(u * 2 - 1, v), true)
  trim.grid(0x182332, 20, 9, (u, v) => roof((u * 2 - 1) * 0.884, lerp(0.06, 0.918, v), 0.004), true)
  upper.form(0xffffff, 0, 1.472, -0.211, 0.205, 0.07, 0.158, 0.65)
  trim.form(black, 0, 1.503, -0.32, 0.159, 0.028, 0.062, 0.53)
  trim.form(0x3c535e, 0, 1.508, -0.366, 0.122, 0.014, 0.022, 0.58)
}

// Parametrise the bumper by distance round each quarter instead of X so
// the grille, lights and belt trim follow the same curvature around the tips.
function face(s, k, y, bias = 0) {
  const a = clamp((abs(k) - 0.66) / 0.34, 0, 1) * PI * 0.5
  const u = Math.min(abs(k), 0.66) + 0.34 * sin(a)
  const w = halfWidth(s * end, y)
  const lip = 0.003 * gauss((y - 0.308) / 0.08)
  const inset = s === 1 ? 0.037 * gauss((y - 0.632) / 0.13) : 0.012 * gauss((y - 0.48) / 0.15)
  const dz = spec.length / 2 - end - 0.026 - 0.071 * u * u - 0.14 * (y - 0.66) ** 2 + lip - inset
  return [sign(k) * (u * w + bias * sin(a)), y, s * (end + (dz + bias) * cos(a))]
}

function bonnet({ lower, upper, trim }, s) {
  const top = ledge(s * end),
    crease = belt(s * end)
  lower.grid(
    0xffffff,
    52,
    11,
    (u, v) => [...face(s, 2 * u - 1, lerp(sill, crease, v)), 0.44 + 0.56 * v],
    s < 0,
  )
  upper.grid(0xffffff, 52, 4, (u, v) => face(s, 2 * u - 1, lerp(crease, top, v)), s < 0)
  const deck = (k, t, bias = 0) => {
    const [x, , z] = face(s, k, top)
    const r = x / halfWidth(s * end, top)
    const [, yy, zz] = screen(s, r, 0)
    const zEdge = lerp(s * end, pillarZ(s, 0), t)
    const dome = sin(PI * t) * (0.032 * (1 - r * r) + 0.017 * gauss((abs(r) - 0.62 - 0.09 * t) / 0.094))
    return [
      r * halfWidth(zEdge, ledge(zEdge)),
      ledge(zEdge) + (yy - ledge(pillarZ(s, 0))) * t + dome + bias,
      lerp(z, zz, t),
    ]
  }
  upper.grid(0xffffff, 52, 10, (u, v) => deck(2 * u - 1, v), s < 0)
  for (const side of sides) {
    trim.grid(graphite, 1, 12, (u, v) => deck(side * (0.633 + 0.009 * u + 0.037 * v), v, 0.003), side === s)
  }
}

function fascia({ trim, light }, s) {
  const band = (batch, color, a, b, y, h, d) => {
    const cols = Math.max(1, Math.ceil((b - a) * 30))
    batch.grid(color, cols, Math.ceil(h / 0.065), (u, v) => face(s, lerp(a, b, u), y + h * v, d), s < 0)
  }
  const strip = (color, a, b, y, h, d) => band(trim, color, a, b, y, h, d)
  const led = (color, a, b, y, h, d) => band(light, color, a, b, y, h, d)
  const front = s < 0
  strip(silver, -1, 1, belt(s * end) - 0.011, 0.017, 0.009)
  strip(black, -1, 1, sill, 0.06, 0.008)
  strip(silver, -0.97, 0.97, 0.205, 0.023, 0.012)
  const y = front ? 0.466 : 0.55
  strip(black, -0.282, 0.282, y - 0.084, 0.168, front ? 0.016 : 0.025)
  strip(pewter, -0.283, 0.283, y - 0.083, 0.01, front ? 0.026 : 0.033)
  if (front) {
    strip(0x10151c, -0.838, 0.838, 0.231, 0.18, 0.016)
    for (let j = 0; j < 5; j++) {
      strip(j === 4 ? silver : pewter, -0.823, 0.823, 0.247 + j * 0.032, 0.011, 0.026)
    }
    for (let j = -17; j <= 17; j++) strip(0x63707a, j * 0.045 - 0.004, j * 0.045 + 0.004, 0.244, 0.154, 0.022)
    strip(silver, -0.962, 0.962, 0.826, 0.029, 0.01)
    strip(graphite, -0.964, 0.964, 0.806, 0.031, 0.016)
    led(ice, -0.963, 0.963, 0.815, 0.015, 0.021)
    for (const side of sides) {
      const layer = (batch, color, u0, u1, y0, h, bias) => {
        const k = (side * (u0 + u1)) / 2,
          w = (u1 - u0) / 2
        band(batch, color, k - w, k + w, y0, h, bias)
      }
      layer(trim, black, 0.45, 0.887, 0.764, 0.041, 0.014)
      layer(light, ice, 0.454, 0.88, 0.778, 0.014, 0.024)
      layer(trim, black, 0.551, 0.822, 0.498, 0.27, 0.018)
      layer(trim, silver, 0.551, 0.565, 0.494, 0.274, 0.023)
      layer(trim, silver, 0.814, 0.833, 0.494, 0.274, 0.023)
      layer(light, ice, 0.45, 0.9, 0.476, 0.02, 0.024)
      layer(light, ice, 0.498, 0.86, 0.446, 0.012, 0.025)
      for (let row = 0; row < 3; row++) {
        const h = 0.548 + row * 0.084
        for (const [size, skin, tint, bias] of [
          [1, trim, pewter, 0.024],
          [0.73, light, ice, 0.031],
        ]) {
          skin.grid(
            tint,
            8,
            2,
            (u, v) => {
              const k = u * 2 - 1
              return face(
                s,
                side * (0.701 + k * 0.071 * size),
                h + (0.5 - v) * (0.014 + 0.065 * (1 - abs(k))) * size,
                bias,
              )
            },
            side < 0,
          )
        }
        for (let j = 0; j < 5; j++)
          layer(light, ice, 0.581 + j * 0.018, 0.59 + j * 0.018, h - 0.016 + j * 0.005, 0.012, 0.029)
      }
    }
    // The inset faceted jewel at the centre of the closed nose.
    trim.grid(silver, 4, 2, (u, v) =>
      face(s, (2 * u - 1) * 0.056, 0.691 + (0.5 - v) * (0.012 + 0.146 * (1 - abs(2 * u - 1))), 0.018),
    )
    light.grid(ice, 4, 2, (u, v) =>
      face(s, (2 * u - 1) * 0.035, 0.691 + (0.5 - v) * (0.006 + 0.095 * (1 - abs(2 * u - 1))), 0.026),
    )
  } else {
    strip(0x381626, -0.961, 0.961, 0.73, 0.183, 0.017)
    led(ruby, -0.96, 0.96, 0.889, 0.017, 0.027)
    led(ruby, -0.93, 0.93, 0.737, 0.012, 0.028)
    strip(silver, -0.83, 0.83, 0.702, 0.009, 0.025)
    for (const side of sides) {
      const r = side * 0.706
      led(ruby, r - 0.134, r + 0.134, 0.32, 0.027, 0.025)
      strip(silver, r - 0.169, r + 0.169, 0.301, 0.015, 0.023)
      for (let j = 0; j < 4; j++) {
        const c = side * (0.759 + 0.045 * j)
        led(0xff3c48, c - 0.018, c + 0.015, 0.766, 0.094 - 0.014 * j, 0.025)
      }
    }
    // Sparse pinpricks inside the continuous red lens.
    for (let i = 0; i < 165; i++) {
      const k = (((i * 89) % 167) / 167) * 1.55 - 0.775
      const y = 0.82 + 0.052 * sin(i * 2.31) + 0.01 * cos(i * 8.4)
      if (abs(k) < 0.325 && abs(y - 0.82) < 0.043) continue
      led(i % 5 ? 0xff525c : 0xffbcad, k - 0.003, k + 0.003, y, i % 3 ? 0.008 : 0.014, 0.023)
    }
  }
}

function interior({ cab, trim }) {
  cab.form(0x181a1e, 0, 0.329, 0.24, 0.82, 0.14, 1.54, 0.38)
  cab.form(0x292732, 0, 0.911, -0.829, 0.859, 0.088, 0.26, 0.45)
  cab.form(0x131a24, 0, 1.011, -0.743, 0.761, 0.08, 0.027, 0.24)
  cab.form(0x504235, 0, 0.592, 0.276, 0.19, 0.265, 1.39, 0.41)
  cab.form(0x202638, 0, 0.921, 1.747, 0.822, 0.088, 0.393, 0.44)
  for (const s of sides) {
    cab.form(0x25222b, 0.808 * s, 0.681, 0.321, 0.054, 0.32, 1.49, 0.39)
    for (const z of [-0.204, 1.119]) {
      const x = s * 0.44
      cab.form(0xb9967b, x, 0.802, z, 0.282, 0.355, 0.111, 0.48, 0.21)
      cab.form(0xd1ae91, x, 1.232, z + 0.09, 0.171, 0.139, 0.111, 0.53)
      cab.form(0x9d7f66, x, 0.634, z - 0.188, 0.285, 0.106, 0.28, 0.52)
      for (const d of sides)
        cab.form(0x8e715c, x + 0.225 * d, 0.861, z - 0.072, 0.055, 0.25, 0.098, 0.73, 0.23)
    }
  }
  cab.grid(graphite, 24, 6, (u, v) => {
    const theta = tau * u,
      r = 0.175 + 0.021 * cos(tau * v)
    return [
      -0.435 + r * cos(theta),
      0.932 + r * sin(theta),
      -0.561 + 0.021 * sin(tau * v) - 0.31 * r * sin(theta),
    ]
  })
  cab.form(black, -0.435, 0.926, -0.556, 0.16, 0.048, 0.048)
  // Dark wheel wells and a separate floor prevent seeing through the cabin.
  for (const s of sides) {
    trim.grid(black, 1, 1, (u, v) => [s * 0.63, lerp(sill, 0.876, v), lerp(-end, end, u)], s > 0)
  }
  trim.grid(black, 1, 1, (u, v) => [(u * 2 - 1) * 0.898, sill, lerp(-end, end, v)])
}

function wheel() {
  const ring = new Skin()
  // Revolve from the inboard wall to the flat polished alloy face.
  function lathe(color, points) {
    ring.grid(color, 40, points.length - 1, (u, v, i, j) => {
      const [x, r, k] = points[j]
      return [x, r * cos(tau * u), r * sin(tau * u), k]
    })
  }
  lathe(0x303136, [
    [-0.128, 0.066],
    [-0.133, 0.305],
    [-0.123, 0.357],
    [-0.099, radius],
    [-0.052, radius],
    [-0.047, 0.372, 0.5],
    [-0.042, radius],
    [0.037, radius],
    [0.042, 0.372, 0.5],
    [0.047, radius],
    [0.101, radius],
    [0.121, 0.361],
    [0.133, 0.334],
    [0.137, 0.305],
    [0.134, 0.289],
    [0.131, 0.273],
  ])
  lathe(0xd6dce2, [
    [0.129, 0.283],
    [0.141, 0.276],
    [0.141, 0.263],
    [0.128, 0.256, 0.4],
    [0.123, 0.252],
  ])
  lathe(graphite, [
    [0.121, 0.254],
    [0.118, 0.222],
    [0.122, 0.162],
  ])
  for (let j = 0; j < 20; j++) {
    ring.grid(j % 2 ? 0xc4cbd0 : 0xf5f4ef, 4, 2, (u, v) => {
      const theta = (tau * (j + (0.78 + 0.11 * v) * u)) / 20 + 0.078 * v
      const r = lerp(0.258, 0.176, v)
      return [0.135 + 0.004 * sin(u * PI), r * cos(theta), r * sin(theta), 0.6 + u * 0.49]
    })
  }
  lathe(silver, [
    [0.128, 0.194, 0.48],
    [0.14, 0.184],
    [0.146, 0.154],
    [0.148, 0.09],
    [0.146, 0.062, 0.83],
  ])
  lathe(0x2b3241, [
    [0.146, 0.067],
    [0.15, 0.059],
    [0.152, 0.001],
  ])
  return finishWheel(
    ring.geometry(),
    40,
    [8, 14, 20, 28, 45, 47, 48, 76, 77, 79, 94, 102, 109, 116, 120, 126],
  )
}

function badges() {
  const positions = [],
    uv = [],
    index = []
  function plaque(s, y, w, h, z, v0, v1) {
    const start = positions.length / 3
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      positions.push(w * (u - 0.5) * s, y + h * (v - 0.5), s * z)
      uv.push(u, lerp(v0, v1, v))
    }
    index.push(start, start + 1, start + 2, start, start + 2, start + 3)
  }
  plaque(-1, 0.466, 0.488, 0.146, spec.length / 2, 0.51, 0.99)
  plaque(1, 0.55, 0.488, 0.146, spec.length / 2 - 0.004, 0.51, 0.99)
  plaque(1, 0.818, 0.597, 0.071, spec.length / 2, 0.06, 0.41)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  let map = null
  if (typeof document !== 'undefined') {
    const image = document.createElement('canvas')
    image.width = 512
    image.height = 320
    const ctx = image.getContext('2d')
    ctx.fillStyle = '#12151f'
    ctx.fillRect(0, 0, 512, 165)
    ctx.strokeStyle = '#bcc6d0'
    ctx.lineWidth = 4
    ctx.strokeRect(9, 10, 494, 140)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#faf7ea'
    ctx.font = '600 70px "PingFang SC",sans-serif'
    ctx.fillText('尊界 S800', 256, 105)
    ctx.fillStyle = '#361620'
    ctx.fillRect(0, 165, 512, 155)
    ctx.fillStyle = '#f2e4d4'
    ctx.font = 'bold 65px Arial'
    ctx.fillText('M A E X T R O', 256, 265)
    map = new T.CanvasTexture(image)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
  }
  return { geo, material: new T.MeshBasicMaterial({ map, color: map ? 0xffffff : graphite }) }
}

function build() {
  const skins = {
    lower: new Skin(),
    upper: new Skin(),
    trim: new Skin(),
    cab: new Skin(),
    windows: new Skin(),
    light: new Skin(),
  }
  for (const s of sides) {
    sidework(skins, s)
    bonnet(skins, s)
    fascia(skins, s)
  }
  glasshouse(skins)
  interior(skins)
  const p = {}
  for (const [name, skin] of Object.entries(skins)) p[name] = skin.geometry()
  polishSides(p.lower, skins.lower.sides, halfWidth)
  polishSides(p.upper, skins.upper.sides, halfWidth)
  p.rim = wheel()
  const medallion = new Skin()
  medallion.grid(0xf7d9a1, 4, 2, (u, v) => [
    0.156,
    (v - 0.5) * (0.008 + 0.087 * (1 - abs(2 * u - 1))),
    (0.5 - u) * 0.059,
  ])
  p.medallion = medallion.geometry()
  p.plate = badges()
  p.shadow = new T.PlaneGeometry(2.93, 6.44).rotateX(-PI / 2)
  p.shade = contactMaterial(2.93, 6.44, axleZ, 0.834)
  return p
}

let shared
export function createMaextro(index) {
  const p = (shared ??= build())
  const root = new T.Group()
  root.name = '尊界 S800 · ' + (index === 6 ? '破晓金黑' : '云境银紫')
  const body = new T.Group()
  root.add(body)
  function add(geometry, material) {
    const mesh = new T.Mesh(geometry, material)
    mesh.castShadow = mesh.receiveShadow = true
    body.add(mesh)
    return mesh
  }
  add(p.lower, enamel(index === 6 ? 0x151620 : 0x543862))
  add(p.upper, enamel(index === 6 ? 0xe4c6a0 : 0xe0e1e9))
  add(p.trim, trimFinish)
  const windows = add(p.windows, glass)
  const interior = add(p.cab, upholstery)
  add(p.plate.geo, p.plate.material)
  const lights = add(p.light, lampFinish())
  const shade = new T.Mesh(p.shadow, p.shade)
  shade.position.y = 0.032
  root.add(shade)
  const tires = new T.InstancedMesh(p.rim, wheelFinish, 4)
  const centers = new T.InstancedMesh(p.medallion, trimFinish, 4)
  for (const mesh of [tires, centers]) {
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.receiveShadow = true
    root.add(mesh)
  }

  const matrix = new T.Matrix4(),
    rotation = new T.Euler(0, 0, 0, 'YXZ')
  let phase = 0,
    previous
  const detail = vehicleDetail(root, tires, windows, interior, centers)
  function update(dt, speed, steer, driven, camera) {
    detail(camera)
    lights.material.emissiveIntensity = driven ? 2.12 : 0.56
    body.rotation.z = damp(body.rotation.z, clamp(steer * speed * 0.0015, -0.023, 0.023), 10, dt)
    if (!speed && previous === steer) return
    previous = steer
    phase = (phase - (speed * dt) / radius) % tau
    for (let i = 0; i < 4; i++) {
      const s = i % 2 ? -1 : 1
      const yaw = (s < 0 ? PI : 0) - (i < 2 ? 0.4 * steer : 0)
      function place(batch, spin) {
        rotation.set(spin, yaw, 0)
        matrix.makeRotationFromEuler(rotation)
        matrix.setPosition(s * 0.834, radius, axleZ[i >> 1])
        batch.setMatrixAt(i, matrix)
      }
      place(tires, s * phase)
      // Only steer the centre badge. It stays upright while the rim spins.
      place(centers, 0)
    }
    tires.instanceMatrix.needsUpdate = centers.instanceMatrix.needsUpdate = true
  }
  update(0, 0, 0, false)
  return { root, update }
}

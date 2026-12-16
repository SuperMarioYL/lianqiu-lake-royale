import * as T from 'three'
import { enamel, glass, lampFinish, polishSides, trimFinish, upholstery } from './car-finishes.js'
import { contactMaterial, finishWheel, vehicleDetail, wheelFinish } from './car-detail.js'

// Luxeed V9 Max. Axle spacing 3.250 m, overall body 5.359 x 2.009 x 1.879 m.
// Local +X is the passenger side and -Z points towards the nose.
const { abs, sin, cos, exp, PI } = Math
const { lerp, clamp } = T.MathUtils
const axles = [-1.654, 1.596]
const tireRadius = 0.382
const sideEnd = 2.308
const sill = 0.182
const levels = [
  0, 0.06, 0.11, 0.13, 0.15, 0.17, 0.235, 0.29, 0.33, 0.42, 0.52, 0.63, 0.74, 0.82, 0.87, 0.89, 0.91, 0.93,
  0.96, 1,
]
const white = 0xffffff,
  black = 0x0b1019,
  chrome = 0xdfe6eb,
  steel = 0x82939e
const sides = [-1, 1]
const gaussian = (t) => exp(-t * t)
const signedPower = (x, p) => Math.sign(x) * abs(x) ** p

// One indexed surface per finish. Adjacent samples share normals within a
// panel, with separate seams where the body changes direction abruptly.
class Surface {
  points = []
  colors = []
  sides = []
  indices = []

  add(color, nu, nv, sample, reverse = false, joinEnds = false) {
    const tint = new T.Color(color)
    let above
    for (let j = 0; j <= nv; j++) {
      const row = []
      for (let i = 0; i <= nu; i++) {
        // The lip of the rear hatch converges to a point at each end.
        if (joinEnds && j && (i === 0 || i === nu)) row.push(above[i])
        else {
          const [x, y, z, shade = 1] = sample(i / nu, j / nv, i, j)
          row.push(this.points.length / 3)
          this.points.push(x, y, z)
          this.colors.push(tint.r * shade, tint.g * shade, tint.b * shade)
        }
        if (!i || !j) continue
        const a = above[i - 1],
          b = above[i],
          c = row[i - 1],
          d = row[i]
        if (a !== c) this.indices.push(a, reverse ? c : b, reverse ? b : c)
        if (b !== d) this.indices.push(b, reverse ? c : d, reverse ? d : c)
      }
      above = row
    }
  }

  // Rounded upholstery and small knobs use a cross section swept vertically.
  round(color, x, y, z, w, h, d, lean = 0, power = 0.4, steps = 12) {
    this.add(color, steps, 6, (u, v) => {
      const a = (u + 0.5 / steps) * 2 * PI,
        b = (v - 0.5) * (PI - 0.0002)
      const dy = signedPower(sin(b), power),
        scale = cos(b) ** power
      return [
        x + 0.5 * w * scale * signedPower(sin(a), power),
        y + 0.5 * h * dy,
        z + 0.5 * (d * scale * signedPower(cos(a), power) + lean * dy),
        0.85 + 0.22 * v,
      ]
    })
  }

  finish() {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.points, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geo.setIndex(this.indices)
    geo.computeVertexNormals()
    return geo
  }
}

const belt = (z) => 1.122 + (0.059 * z) / sideEnd - 0.083 * Math.max(0, (-z - 1.35) / 0.958) ** 1.55
const width = (y, z) => {
  const relief = 0.012 * (gaussian((axles[0] - z) / 0.54) + gaussian((axles[1] - z) / 0.54))
  return (
    0.98617 +
    relief -
    0.038 * ((y - 0.674) / 0.574) ** 2 +
    0.014 * gaussian((y - 0.306) / 0.045) -
    0.009 * gaussian((y - 0.47) / 0.079) +
    0.012 * gaussian((y - belt(z) + 0.09) / 0.024)
  )
}
const edgeZ = (end, t) =>
  end < 0 ? -1.526 + 0.942 * t - 0.072 * sin(PI * t) : sideEnd - 0.098 * t + 0.058 * sin(PI * t)
const roof = (z) => 1.767 - 0.012 * (z - 0.84) ** 2
const crown = (u) => 0.057 * (1 - u * u) + 0.024 * (1 - u ** 12)
function windowEdge(z, t) {
  return [lerp(width(belt(z), z), 0.841, t) + 0.021 * sin(PI * t), lerp(belt(z), roof(z), t), z]
}

// The entire width of each end cap, including its radiused corners. Decorative
// strips are sampled on the same skin so they follow the wrap around the body.
function cap(end, u, y, offset = 0) {
  const corner = (Math.max(0, abs(u) - 0.66) / 0.34) * PI * 0.5
  const f = Math.sign(u) * (Math.min(abs(u), 0.66) + 0.34 * sin(corner))
  const bulge =
    0.34 -
    0.102 * (y - 0.71) ** 2 -
    0.038 * f * f +
    0.013 * gaussian((y - 0.564) / 0.071) -
    0.026 * gaussian((y - 0.211) / 0.05) -
    0.006 * gaussian((y - 0.535) / 0.11)
  return [
    width(y, end * sideEnd) * f + Math.sign(u) * offset * sin(corner),
    y,
    end * (sideEnd + (bulge + offset) * cos(corner)),
  ]
}

function windscreen(end, u, t) {
  const [w, y, z] = windowEdge(edgeZ(end, t), t)
  return [
    w * u,
    y + lerp(0.046 * (1 - u * u), crown(u), t),
    z + end * lerp(end < 0 ? 0.146 : 0.27, 0.056, t) * (1 - u * u),
    0.8 + 0.26 * t,
  ]
}

function doors({ paint, trim, glass, lamps }, s) {
  const skin = (y, z, o = 0) => [s * (width(y, z) + o), y, z, 0.64 + 0.36 * y]
  const reverse = s > 0
  const contour = [[-sideEnd, sill]]
  for (const axle of axles) {
    const arc = [[axle - 0.446, sill]]
    for (let i = 0; i <= 28; i++) {
      const a = (i * PI) / 28
      arc.push([axle - 0.435 * cos(a), tireRadius + 0.434 * sin(a)])
    }
    arc.push([axle + 0.446, sill])
    const prev = contour.at(-1)[0]
    const count = Math.ceil((arc[0][0] - prev) / 0.14)
    for (let j = 1; j < count; j++) contour.push([lerp(prev, arc[0][0], j / count), sill])
    contour.push(...arc)
    trim.add(black, 1, 1, (u, v) => [s * 0.664, sill + v * 0.65, axle + (u - 0.5) * 0.91], s < 0)
    trim.add(
      black,
      arc.length - 1,
      1,
      (u, v, i) => {
        const [z, y] = arc[i]
        return skin(y, z, -0.316 * v)
      },
      reverse,
    )
    paint.add(
      white,
      arc.length - 1,
      3,
      (u, v, i) => {
        const [z, y] = arc[i],
          r = 1 + 0.082 * v
        return skin(
          Math.max(sill, tireRadius + (y - tireRadius) * r),
          axle + (z - axle) * r,
          0.003 + sin(v * PI) * 0.007,
        )
      },
      reverse,
    )
  }
  contour.push([sideEnd, sill])
  const sideStart = paint.points.length / 3
  paint.add(
    white,
    contour.length - 1,
    levels.length - 1,
    (u, v, i, j) => {
      const [z, low] = contour[i],
        top = belt(z),
        f = levels[j]
      const y = f < 0.82 ? lerp(low, top - 0.18, f / 0.82) : top + f - 1
      return skin(y, z)
    },
    reverse,
  )
  paint.sides.push([sideStart, paint.points.length / 3])

  function strip(color, z0, z1, y, h, offset) {
    trim.add(
      color,
      Math.max(1, Math.ceil((z1 - z0) * 8)),
      1,
      (u, v) => skin(y + h * v, lerp(z0, z1, u), offset),
      reverse,
    )
  }
  for (const [a, b] of [
    [-sideEnd, -2.107],
    [-1.2, 1.14],
    [2.05, sideEnd],
  ]) {
    strip(black, a, b, sill, 0.063, 0.01)
    strip(chrome, a, b, 0.242, 0.035, 0.014)
    strip(steel, a, b, 0.275, 0.015, 0.011)
  }
  // Front hinged door, B-pillar seam and the curved sliding-door cutline.
  for (const pos of [-1.15, 0.105, 1.137]) {
    trim.add(
      black,
      1,
      38,
      (u, v) => {
        const z =
          pos +
          (u - 0.5) * 0.007 +
          (pos > 1 ? 0.16 * Math.max(0, (v - 0.69) / 0.31) ** 1.8 : -0.017 * sin(PI * v))
        return skin(lerp(0.283, belt(z), v), z, 0.0075)
      },
      reverse,
    )
  }
  for (const z of [-0.057, 0.274]) {
    const y = belt(z) - 0.145
    trim.round(black, s * width(y, z), y, z, 0.033, 0.052, 0.198)
    trim.round(chrome, s * (width(y, z) + 0.009), y + 0.003, z, 0.033, 0.029, 0.183)
    strip(black, z + 0.051, z + 0.059, y - 0.01, 0.02, 0.028)
  }
  for (const [color, h, o] of [
    [black, 0.036, 0.006],
    [steel, 0.011, 0.009],
  ]) {
    trim.add(
      color,
      12,
      1,
      (u, v) => {
        const z = lerp(1.29, 2.236, u)
        return skin(belt(z) - 0.059 + v * h, z, o)
      },
      reverse,
    )
  }
  if (s < 0) {
    trim.add(black, 32, 1, (u, v) => {
      const z = 1.94 + (0.129 + 0.005 * v) * signedPower(cos(u * PI * 2), 0.35)
      const y = 0.929 + (0.088 + 0.005 * v) * signedPower(sin(u * PI * 2), 0.35)
      return skin(y, z, 0.005)
    })
  }

  const end = (t) => edgeZ(1, t),
    start = (t) => edgeZ(-1, t)
  function side(batch, color, a, b, low, high, offset, n) {
    batch.add(
      color,
      n,
      high - low > 0.25 ? 10 : 2,
      (u, v) => {
        const t = lerp(low, high, v)
        const [x, y, z] = windowEdge(lerp(a(t), b(t), u), t)
        return [s * (x + offset), y, z, 0.78 + 0.26 * t]
      },
      reverse,
    )
  }
  side(glass, 0x213740, start, end, 0, 1, 0, 38)
  side(trim, black, start, end, 0, 0.076, 0.005, 32)
  side(trim, chrome, start, end, 0.006, 0.044, 0.009, 32)
  side(trim, black, start, end, 0.898, 0.988, 0.007, 32)
  side(trim, chrome, start, end, 0.906, 0.943, 0.011, 32)
  side(paint, white, start, end, 0.944, 1, 0.01, 32)
  side(trim, black, start, (t) => start(t) + 0.09, 0.045, 0.933, 0.01, 1)
  side(trim, chrome, start, (t) => start(t) + 0.026, 0.038, 0.933, 0.014, 1)
  side(
    trim,
    black,
    (t) => start(t) + 0.07,
    (t) => start(t) + 0.205 - 0.119 * t,
    0.05,
    0.94,
    0.008,
    2,
  )
  // The short fixed pane ahead of the front door and the full-height black pillars.
  side(
    trim,
    black,
    () => -1.128,
    (t) => -1.092 + 0.015 * t,
    0.07,
    0.254,
    0.011,
    1,
  )
  for (const [z, w, lean] of [
    [0.093, 0.123, -0.036],
    [1.27, 0.134, -0.023],
  ]) {
    side(
      trim,
      black,
      (t) => z + t * lean - w / 2,
      (t) => z + t * lean + w / 2,
      0.043,
      0.925,
      0.01,
      1,
    )
    side(
      trim,
      steel,
      (t) => z + t * lean - 0.003,
      (t) => z + t * lean + 0.003,
      0.084,
      0.889,
      0.014,
      1,
    )
  }
  side(trim, black, (t) => end(t) - 0.131 - 0.052 * t, end, 0.043, 0.94, 0.01, 4)
  side(trim, chrome, (t) => end(t) - 0.06, end, 0.04, 0.94, 0.015, 2)

  trim.round(black, s * 1.003, 1.164, -1.102, 0.175, 0.063, 0.083)
  paint.round(white, s * 1.104, 1.209, -1.08, 0.235, 0.127, 0.158, 0, 0.79)
  trim.round(black, s * 1.103, 1.194, -1.062, 0.235, 0.095, 0.152, 0, 0.76)
  trim.round(0x95b3be, s * 1.108, 1.211, -1.009, 0.181, 0.089, 0.032, 0, 0.64)
  lamps.round(0xffb872, s * 1.125, 1.202, -1.156, 0.153, 0.015, 0.022, 0, 0.71)
}

function roofPanels({ glass, paint, trim }) {
  function patch(part, tint, u0, u1, z0, z1) {
    part.add(
      tint,
      Math.max(2, Math.ceil((u1 - u0) * 9)),
      Math.max(1, Math.ceil((z1 - z0) * 7)),
      (u, v) => {
        const r = lerp(u0, u1, u),
          a = lerp(z0, z1, v)
        const z = lerp(edgeZ(-1, 1), edgeZ(1, 1), a)
        return [0.841 * r, roof(z) + crown(r), z + 0.056 * (2 * a - 1) * (1 - r * r)]
      },
      true,
    )
  }
  patch(paint, white, -1, 1, 0, 0.114)
  patch(paint, white, -1, 1, 0.896, 1)
  for (const s of sides) {
    patch(paint, white, s * 0.922 - 0.078, s * 0.922 + 0.078, 0.114, 0.896)
    patch(trim, black, s * 0.818 - 0.026, s * 0.818 + 0.026, 0.114, 0.896)
  }
  patch(trim, black, -0.792, 0.792, 0.114, 0.14)
  patch(glass, 0x293c4b, -0.792, 0.792, 0.14, 0.407)
  patch(trim, black, -0.792, 0.792, 0.407, 0.453)
  patch(glass, 0x293c4b, -0.792, 0.792, 0.453, 0.875)
  patch(trim, black, -0.792, 0.792, 0.875, 0.896)
  paint.round(white, 0, 1.829, -0.518, 0.4, 0.1, 0.252, 0, 0.61, 16)
  trim.round(black, 0, 1.823, -0.611, 0.327, 0.067, 0.093, 0, 0.65)
  trim.round(0x355674, 0, 1.826, -0.654, 0.274, 0.036, 0.019, 0, 0.6)
  paint.round(white, 0, 1.796, 2.223, 1.73, 0.078, 0.243, 0, 0.28, 24)
}

function ends({ paint, trim, lamps, glass }, end) {
  const front = end < 0,
    edge = belt(end * sideEnd)
  // The cap and the door skins have exactly the same samples along the seam.
  paint.add(
    white,
    56,
    levels.length - 1,
    (u, v, i, j) => {
      const f = levels[j]
      const y = f < 0.82 ? lerp(sill, edge - 0.18, f / 0.82) : edge + f - 1
      return [...cap(end, 2 * u - 1, y), 0.64 + 0.36 * y]
    },
    front,
  )
  function deck(u, v) {
    const [x, , z] = cap(end, u, edge)
    const f = x / width(edge, end * sideEnd)
    const [, , wz] = windscreen(end, f, 0)
    const side = lerp(sideEnd * end, edgeZ(end, 0), v)
    const crease = 0.013 * gaussian((abs(f) - 0.71 - 0.115 * v) / 0.094)
    const y =
      belt(side) + 0.046 * (1 - f * f) * v + (front ? (0.038 * (1 - f * f) + crease) * sin(v * PI) : 0)
    return [width(belt(side), side) * f, y, lerp(z, wz, v)]
  }
  paint.add(white, 56, front ? 9 : 1, (u, v) => deck(2 * u - 1, v), front, !front)
  if (front)
    for (const s of sides) {
      trim.add(
        0x384354,
        1,
        16,
        (u, v) => {
          const [x, y, z] = deck(s * (0.693 + 0.085 * v + 0.005 * u), v)
          return [x, y + 0.0025, z]
        },
        s > 0,
      )
    }
  glass.add(front ? 0x4a6371 : 0x192638, 32, 10, (u, v) => windscreen(end, 2 * u - 1, v), front)
  const weatherstrip = (u, v) => {
    const [x, y, z] = windscreen(end, u, v)
    return [x, y + 0.005, z + end * 0.006]
  }
  for (const t of [0, 0.94]) trim.add(black, 24, 1, (u, v) => weatherstrip(2 * u - 1, t + 0.06 * v), front)
  for (const s of sides) {
    paint.add(white, 2, 10, (u, v) => weatherstrip(s * (0.951 + 0.049 * u), v), front !== s < 0)
    trim.add(black, 1, 10, (u, v) => weatherstrip(s * (0.934 + 0.017 * u), v), front !== s < 0)
  }

  function strip(batch, color, a, b, y, h, o) {
    batch.add(
      color,
      Math.max(1, Math.ceil((b - a) * 21)),
      h > 0.1 ? 5 : 1,
      (u, v) => {
        const r = lerp(a, b, u)
        return cap(end, r, y + h * v, o)
      },
      front,
    )
  }
  strip(trim, black, -1, 1, 0.181, 0.078, 0.006)
  strip(trim, chrome, -1, 1, 0.237, 0.028, 0.012)
  if (front) {
    // Closed fascia, spanning daytime light, three lenses per smoked pocket.
    strip(trim, black, -0.971, 0.971, 0.863, 0.067, 0.006)
    strip(lamps, 0xddf6ff, -0.973, 0.973, 0.884, 0.023, 0.011)
    for (const s of sides) {
      const contour = (u, v, z) => {
        const x = 0.69 + (0.284 + v) * signedPower(cos(u * PI * 2), 0.75)
        const y = 0.821 + (0.092 + v) * signedPower(sin(u * PI * 2), 0.86) + 0.054 * (x - 0.69)
        return cap(end, s * x, y, z)
      }
      trim.add(chrome, 32, 1, (u, v) => contour(u, 0.012 * v, 0.011), s < 0)
      trim.add(
        black,
        32,
        4,
        (u, v) => {
          const a = 2 * PI * u,
            r = 0.002 + 0.998 * v
          const x = 0.69 + 0.285 * r * signedPower(cos(a), 0.75)
          return cap(end, s * x, 0.821 + 0.093 * r * signedPower(sin(a), 0.86) + 0.054 * (x - 0.69), 0.016)
        },
        s < 0,
      )
      lamps.add(
        0xe5f8ff,
        24,
        1,
        (u, v) => {
          const x = 0.413 + 0.546 * u
          return cap(end, s * x, 0.886 + 0.023 * v + 0.02 * u - 0.037 * u ** 8, 0.015)
        },
        s > 0,
      )
      for (const center of [0.524, 0.666, 0.789]) {
        for (const [color, r1, r2, depth] of [
          [steel, 0.046, 0.052, 0.018],
          [0x496585, 0.009, 0.046, 0.02],
        ]) {
          trim.add(
            color,
            14,
            1,
            (u, v) => {
              const r = lerp(r1, r2, v)
              return cap(end, s * (center + r * cos(u * PI * 2)), 0.809 + r * sin(u * PI * 2), depth)
            },
            s < 0,
          )
        }
        strip(lamps, 0xdeefff, s * center - 0.03, s * center + 0.03, 0.796, 0.027, 0.023)
      }
      // Recessed corner intake and a blade that tapers into the bumper.
      trim.add(
        black,
        4,
        5,
        (u, v) => cap(end, s * (0.769 + 0.119 * u + 0.035 * v), 0.305 + 0.293 * v, 0.008),
        s > 0,
      )
      trim.add(
        chrome,
        2,
        5,
        (u, v) => cap(end, s * (0.839 + 0.018 * u + 0.034 * v), 0.299 + 0.308 * v, 0.015),
        s > 0,
      )
      trim.add(
        black,
        16,
        1,
        (u, v) => {
          const [x, y, z] = windscreen(-1, s * lerp(0.07, 0.772, u), 0.072 + 0.023 * v + 0.055 * (1 - u))
          return [x, y + 0.01, z - 0.009]
        },
        s > 0,
      )
    }
    strip(trim, black, -0.756, 0.756, 0.273, 0.255, 0.008)
    for (let i = 0; i < 3; i++) {
      strip(trim, chrome, -0.76, 0.76, 0.301 + i * 0.082, 0.022, 0.017)
      strip(trim, steel, -0.76, 0.76, 0.294 + i * 0.082, 0.007, 0.017)
    }
    strip(trim, 0x222c33, -0.26, 0.26, 0.38, 0.173, 0.026)
  } else {
    strip(trim, black, -0.986, 0.986, 0.959, 0.174, 0.009)
    strip(lamps, 0xfa1f21, -0.983, 0.983, 1.098, 0.022, 0.019)
    strip(lamps, 0xd31417, -0.945, 0.945, 0.976, 0.012, 0.016)
    for (const s of sides) {
      // Faceted crystal pattern within the tail strip.
      for (let j = 0; j < 23; j++) {
        const center = 0.268 + j * 0.0298
        for (const sign of sides) {
          lamps.add(
            j % 2 ? 0xff402b : 0xff251d,
            2,
            1,
            (u, v) => {
              const x = center + 0.012 * sign * v * (1 - abs(u * 2 - 1) * 0.97)
              return cap(end, s * x, 1.002 + u * 0.082, 0.018)
            },
            s !== sign,
          )
        }
      }
      strip(lamps, 0xeb1918, 0.715 * s - 0.099, 0.715 * s + 0.099, 0.399, 0.032, 0.015)
      trim.add(
        black,
        1,
        14,
        (u, v) => cap(end, s * (0.7 + 0.006 * u + 0.03 * v), 0.473 + 0.48 * v, 0.005),
        s < 0,
      )
    }
    strip(trim, black, -0.68, 0.68, 0.524, 0.024, 0.009)
    strip(trim, chrome, -0.68, 0.68, 0.542, 0.021, 0.014)
    strip(trim, black, -0.254, 0.254, 0.623, 0.168, 0.022)
    lamps.round(0xf52922, 0, 1.783, 2.341, 0.731, 0.019, 0.018)
    trim.add(black, 12, 1, (u, v) => {
      const [x, y, z] = windscreen(1, lerp(-0.407, 0.097, u), 0.082 + 0.024 * v)
      return [x, y, z + 0.014]
    })
  }
}

function seating(interior) {
  const cushion = (...args) => interior.round(...args, 0.36, 8)
  cushion(0x1a2027, 0, 0.51, 0.5, 1.79, 0.24, 3.82, 0)
  cushion(0x171c26, 0, 1.03, -1.213, 1.788, 0.211, 0.686, 0)
  cushion(0x765236, 0, 1.088, -0.879, 1.757, 0.093, 0.054, 0)
  cushion(0x0c1424, 0.19, 1.151, -0.91, 0.963, 0.211, 0.067, -0.027)
  cushion(0x303740, -0.442, 1.164, -0.966, 0.353, 0.126, 0.171, 0)
  cushion(black, 0, 1.63, -0.629, 0.217, 0.085, 0.053, 0)
  cushion(0x483732, 0, 0.782, -0.401, 0.338, 0.325, 0.806, 0)
  cushion(0xb69778, 0, 0.924, -0.186, 0.326, 0.061, 0.305, 0)
  cushion(0x2d2a25, 0, 0.988, 2.256, 1.86, 0.358, 0.323, 0)
  for (const s of sides) {
    cushion(0x413a35, s * 0.868, 0.875, 0.475, 0.172, 0.446, 3.519, 0)
    for (const z of [0.114, 1.275]) cushion(black, s * 0.873, 1.405, z, 0.114, 0.617, 0.085, -0.032)
  }
  for (const [z, spots] of [
    [-0.039, [-0.444, 0.444]],
    [1.004, [-0.444, 0.444]],
    [1.996, [-0.53, 0, 0.53]],
  ]) {
    for (const x of spots) {
      const w = z > 1.5 ? 0.499 : 0.553
      cushion(0xcdac89, x, 0.714, z - 0.205, w, 0.177, 0.486, 0)
      cushion(0x987354, x, 1.052, z, w, 0.706, 0.192, 0.109)
      cushion(0xe4c5a2, x, 1.076, z - 0.073, w * 0.798, 0.582, 0.075, 0.095)
      cushion(0xead0b2, x, 1.492, z + 0.059, 0.345, 0.241, 0.157, 0.024)
      if (z === 1.004)
        for (const s of sides) cushion(0xb89471, x + s * 0.274, 0.916, z - 0.19, 0.082, 0.092, 0.342, 0)
    }
  }
  interior.add(black, 24, 6, (u, v) => {
    const a = 2 * PI * u,
      b = 2 * PI * v,
      r = 0.168 + 0.021 * cos(b),
      dy = 0.91 * r * sin(a)
    return [-0.427 + r * cos(a), 1.133 + dy, -0.685 + 0.021 * sin(b) - dy * 0.27]
  })
  cushion(black, -0.427, 1.131, -0.683, 0.306, 0.102, 0.084, 0)
}

function wheelGeometry() {
  const rim = new Surface()
  const lathe = (color, rows) =>
    rim.add(color, 36, rows.length - 1, (u, v, i, j) => {
      const [x, r, s] = rows[j]
      return [x, r * cos(2 * PI * u), r * sin(2 * PI * u), s]
    })
  lathe(0x2a2c30, [
    [-0.132, 0.01],
    [-0.134, 0.268],
    [-0.127, 0.349],
    [-0.099, tireRadius],
    [-0.048, tireRadius],
    [-0.045, 0.375, 0.29],
    [-0.041, tireRadius],
    [0.025, tireRadius],
    [0.028, 0.375, 0.32],
    [0.031, tireRadius],
    [0.097, tireRadius],
    [0.12, 0.367],
    [0.134, 0.336],
    [0.137, 0.284],
    [0.124, 0.256],
  ])
  lathe(chrome, [
    [0.121, 0.265],
    [0.136, 0.264],
    [0.138, 0.251],
    [0.114, 0.243, 0.5],
  ])
  lathe(black, [
    [0.114, 0.251],
    [0.099, 0.229],
    [0.099, 0.063],
  ])
  for (let i = 0; i < 24; i++) {
    const base = (i * PI) / 12
    rim.add(
      i % 2 ? chrome : 0x95aab8,
      3,
      2,
      (u, v) => {
        const r = 0.061 + v * 0.197,
          a = base + 0.165 * u - 0.12 * v
        return [
          0.14 - 0.014 * sin(PI * v) + 0.005 * sin(PI * u),
          r * cos(a),
          r * sin(a),
          0.56 + 0.58 * sin(PI * u),
        ]
      },
      true,
    )
  }
  lathe(steel, [
    [0.095, 0.075],
    [0.137, 0.073],
    [0.149, 0.063],
    [0.151, 0.041],
  ])
  lathe(0x25313e, [
    [0.15, 0.042],
    [0.153, 0.038],
    [0.153, 0.001],
  ])
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3
    rim.add(
      chrome,
      6,
      1,
      (u, v) => {
        const r = lerp(0.001, 0.008, v)
        return [0.152, 0.053 * cos(a) + r * cos(2 * PI * u), 0.053 * sin(a) + r * sin(2 * PI * u)]
      },
      true,
    )
  }
  return finishWheel(rim.finish(), 36, [8, 14, 20, 28, 45, 47, 48, 74, 76, 78, 94, 102, 110, 119, 126])
}

function labels() {
  const coords = [],
    uv = [],
    index = []
  function plate(s, z, y, width, height, bottom, top) {
    const k = coords.length / 3
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      coords.push((u - 0.5) * s * width, y + (v - 0.5) * height, s * z)
      uv.push(u, lerp(bottom, top, v))
    }
    index.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  plate(-1, 2.6795, 0.467, 0.482, 0.139, 0, 0.5)
  plate(1, 2.6795, 0.707, 0.482, 0.139, 0, 0.5)
  plate(1, 2.655, 1.039, 0.471, 0.067, 0.52, 0.765)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  const material = new T.MeshBasicMaterial({ color: 0x10161b })
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 296
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#10161b'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.strokeStyle = '#c4d5da'
    ctx.lineWidth = 4
    ctx.strokeRect(5, 154, 502, 137)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#e0f1fe'
    ctx.font = 'bold 74px "PingFang SC",sans-serif'
    ctx.fillText('练秋湖 · V9', 256, 226)
    ctx.font = 'bold 47px Arial,sans-serif'
    ctx.fillText('L  U  X  E  E  D', 256, 107)
    material.map = new T.CanvasTexture(c)
    material.map.colorSpace = T.SRGBColorSpace
    material.map.anisotropy = 4
    material.color.set(white)
  }
  return [g, material]
}

function build() {
  const panels = {
    paint: new Surface(),
    trim: new Surface(),
    glass: new Surface(),
    interior: new Surface(),
    lamps: new Surface(),
  }
  for (const s of sides) {
    doors(panels, s)
    ends(panels, s)
  }
  panels.trim.add(black, 1, 1, (u, v) => [(2 * u - 1) * 0.941, sill, sideEnd * (2 * v - 1)])
  roofPanels(panels)
  seating(panels.interior)
  return {
    body: polishSides(panels.paint.finish(), panels.paint.sides, (z, y) => width(y, z)),
    trim: [panels.trim.finish(), trimFinish],
    interior: [panels.interior.finish(), upholstery],
    glass: [panels.glass.finish(), glass],
    wheel: [wheelGeometry(), wheelFinish],
    lamps: panels.lamps.finish(),
    plate: labels(),
    shadow: [new T.PlaneGeometry(2.884, 6.38).rotateX(-PI / 2), contactMaterial(2.884, 6.38, axles, 0.834)],
  }
}

let shared
export function createV9(index) {
  const parts = (shared ??= build())
  const root = new T.Group()
  root.name = '智界 V9 · ' + index
  const cabin = new T.Group()
  root.add(cabin)
  function attach(geo, finish) {
    const part = new T.Mesh(geo, finish)
    part.receiveShadow = true
    cabin.add(part)
    return part
  }

  const paint = enamel(index === 7 ? 0x61476e : 0xf6f6f0)
  attach(parts.body, paint).castShadow = true
  const interior = attach(...parts.interior)
  attach(...parts.trim)
  const windows = attach(...parts.glass)
  attach(...parts.plate)
  const lights = lampFinish()
  attach(parts.lamps, lights)
  const shade = new T.Mesh(...parts.shadow)
  shade.position.y = 0.022
  root.add(shade)
  const wheels = new T.InstancedMesh(...parts.wheel, 4)
  wheels.instanceMatrix.setUsage(T.DynamicDrawUsage)
  wheels.receiveShadow = true
  root.add(wheels)
  const angles = new T.Euler(0, 0, 0, 'YXZ'),
    matrix = new T.Matrix4()
  let roll = 0,
    prevSteer
  const detail = vehicleDetail(root, wheels, windows, interior)
  function update(dt, speed, steer, driven, camera) {
    detail(camera)
    lights.emissiveIntensity = driven ? 1.86 : 0.43
    cabin.rotation.z = T.MathUtils.damp(
      cabin.rotation.z,
      clamp(speed * steer * 0.0018, -0.033, 0.033),
      7.5,
      dt,
    )
    if (!speed && prevSteer === steer) return
    prevSteer = steer
    roll = (roll - (dt * speed) / tireRadius) % (2 * PI)
    for (let i = 0; i < 4; i++) {
      const sign = i % 2 === 0 ? 1 : -1
      angles.set(sign * roll, (sign < 0 ? PI : 0) - (i < 2 ? 0.413 : -0.045) * steer, 0)
      matrix.makeRotationFromEuler(angles).setPosition(sign * 0.834, tireRadius, axles[i >> 1])
      wheels.setMatrixAt(i, matrix)
    }
    wheels.instanceMatrix.needsUpdate = true
  }
  update(0, 0, 0, false)
  return { root, update }
}

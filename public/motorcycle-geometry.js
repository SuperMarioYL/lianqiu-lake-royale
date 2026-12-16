import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { footrest, frontHub, handleGrip, rearHub } from './motorcycle-fit.js'

const { cos, sin, PI, abs } = Math
const { lerp } = T.MathUtils
const sides = [-1, 1]
const ivory = 0xffffff,
  dark = 0x141b22,
  rubber = 0x21262b,
  carbon = 0x313a41
const graphite = 0x4c5761,
  aluminum = 0xbcc7cb,
  bright = 0xebf0ee,
  copper = 0xc89863,
  gold = 0xe7ae55
const ice = 0xd1f6ff,
  red = 0xff2114
const vector = (a) => new T.Vector3(...a)
const cube = new T.BoxGeometry()
const sphere = new T.SphereGeometry(1, 16, 8)
const axis = new T.Vector3(0, 1, 0)
const transform = new T.Matrix4(),
  normalMatrix = new T.Matrix3(),
  basis = new T.Quaternion()
const pos = new T.Vector3(),
  normal = new T.Vector3(),
  tint = new T.Color()

// Compile the fixed pieces into indexed buffers once. Separate batches are
// needed only where the finish changes or a part has its own moving frame.
class Part {
  p = []
  n = []
  c = []
  uv = []
  index = []

  append(geometry, color, center, scale, rotation = basis.identity()) {
    const base = this.p.length / 3
    const { position, normal: n } = geometry.attributes
    transform.compose(vector(center), rotation, vector(scale))
    normalMatrix.getNormalMatrix(transform)
    tint.set(color)
    for (let i = 0; i < position.count; i++) {
      pos.fromBufferAttribute(position, i).applyMatrix4(transform)
      normal.fromBufferAttribute(n, i).applyNormalMatrix(normalMatrix)
      this.p.push(pos.x, pos.y, pos.z)
      this.n.push(normal.x, normal.y, normal.z)
      this.c.push(tint.r, tint.g, tint.b)
    }
    const indices = geometry.index?.array
    for (let i = 0; i < (indices?.length ?? position.count); i++)
      this.index.push(base + (indices ? indices[i] : i))
  }
  box(color, center, size, rotation = [0, 0, 0], bevel = 0) {
    const q = basis.setFromEuler(new T.Euler(...rotation))
    if (bevel) {
      this.append(new RoundedBoxGeometry(...size, 1, bevel), color, center, [1, 1, 1], q)
    } else this.append(cube, color, center, size, q)
  }
  oval(color, center, radii, rotation = [0, 0, 0]) {
    this.append(sphere, color, center, radii, basis.setFromEuler(new T.Euler(...rotation)))
  }
  strut(color, a, b, r1, r2 = r1, segments = 10) {
    const u = vector(a),
      v = vector(b)
    const length = u.distanceTo(v)
    const q = basis.setFromUnitVectors(axis, v.clone().sub(u).normalize())
    this.append(
      new T.CylinderGeometry(r2, r1, length, segments),
      color,
      u.lerp(v, 0.5).toArray(),
      [1, 1, 1],
      q,
    )
  }
  cable(color, points, radius, steps = 12, sides = 5) {
    const line = new T.CatmullRomCurve3(points.map(vector))
    this.append(new T.TubeGeometry(line, steps, radius, sides, false), color, [0, 0, 0], [1, 1, 1])
  }

  // Parametric patch. A smooth seam has two vertices only where UVs break.
  patch(color, columns, rows, at, wrap = false, flip = false) {
    const base = this.p.length / 3
    tint.set(color)
    const count = columns + (wrap ? 0 : 1)
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i < count; i++) {
        const [x, y, z, shade = 1] = at(i / columns, j / rows, i, j)
        this.p.push(x, y, z)
        this.n.push(0, 0, 0)
        this.c.push(tint.r * shade, tint.g * shade, tint.b * shade)
        if (j < rows && i < columns) {
          const a = base + j * count + i,
            b = base + j * count + ((i + 1) % count)
          if (flip) this.index.push(a, a + count, b, b, a + count, b + count)
          else this.index.push(a, b, a + count, b, b + count, a + count)
        }
      }
    }
  }

  // A shell of rounded cross sections, with separately rooted end caps.
  loft(color, rows, segments = 20, exponent = 0.75) {
    const edge = (theta, i) => {
      const [z, w, bottom, top, offset = 0] = rows[i]
      const pow = (q) => Math.sign(q) * abs(q) ** exponent
      const v = pow(cos(theta))
      return [pow(sin(theta)) * (w + v * offset), lerp(bottom, top, (1 + v) / 2), z, 0.82 + 0.18 * v]
    }
    this.patch(color, segments, rows.length - 1, (u, v, i, j) => edge(u * PI * 2, j), true, true)
    for (const j of [0, rows.length - 1]) {
      const base = this.p.length / 3
      const [z, , lo, hi] = rows[j]
      const nz = j > 0 ? 1 : -1
      for (let i = -1; i < segments; i++) {
        const [x, y] = i < 0 ? [0, (lo + hi) / 2] : edge((i * PI * 2) / segments, j)
        this.p.push(x, y, z)
        this.n.push(0, 0, nz)
        this.c.push(tint.r, tint.g, tint.b)
        if (i < 0) continue
        const a = base + 1 + i,
          b = base + 1 + ((i + 1) % segments)
        this.index.push(base, nz > 0 ? b : a, nz > 0 ? a : b)
      }
    }
  }
  geometry() {
    if (!this.index.length) return null
    const geo = new T.BufferGeometry()
    const xyz = new T.Float32BufferAttribute(this.p, 3)
    geo.setAttribute('position', xyz)
    geo.setIndex(this.index)
    geo.computeVertexNormals()
    // Patches take their normals from their neighbours. Preserve the analytic
    // normals on the rods, soft box bevels and the round edges of the lenses.
    const n = geo.attributes.normal
    for (let i = 0; i < n.count; i++) {
      if (this.n[3 * i] || this.n[3 * i + 1] || this.n[3 * i + 2])
        n.setXYZ(i, this.n[3 * i], this.n[3 * i + 1], this.n[3 * i + 2])
    }
    geo.setAttribute(
      'normal',
      new T.BufferAttribute(
        Int16Array.from(n.array, (k) => Math.round(k * 32767)),
        3,
        true,
      ),
    )
    geo.setAttribute(
      'color',
      new T.BufferAttribute(
        Uint16Array.from(this.c, (k) => Math.round(65535 * k)),
        3,
        true,
      ),
    )
    if (this.uv.length) {
      const uv = new Float32Array(xyz.count * 2)
      uv.set(this.uv)
      geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
    }
    geo.computeBoundingSphere()
    return geo
  }
}

// Codes identify optical circuits independently of the colour of each lens.
// The display uses positive codes, the indicators and brake lights use negatives.
const indicator = -1,
  stopLight = -2
class LampBatch extends Part {
  ranges = []
  tag(code, draw) {
    const start = this.p.length / 3
    draw()
    if (code) this.ranges.push([start, this.p.length / 3, code])
  }
  geometry() {
    const result = super.geometry()
    if (!result) return null
    const codes = new Int8Array(result.attributes.position.count)
    for (const [start, end, code] of this.ranges) codes.fill(code, start, end)
    result.setAttribute('segment', new T.BufferAttribute(codes, 1))
    return result
  }
}

function batches() {
  return {
    shell: new Part(),
    detail: new Part(),
    trim: new Part(),
    glazing: new Part(),
    lamps: new LampBatch(),
    accent: new Part(),
  }
}
function finish(batch) {
  return Object.fromEntries(
    Object.entries(batch)
      .map(([k, v]) => [k, v.geometry()])
      .filter(([, g]) => g),
  )
}

// Multi-radius radial sections produce crowned motorcycle tyres. The break
// at the bead is also the material boundary between rubber and polished rim.
function tyre(front) {
  const radius = front ? frontHub[1] : rearHub[1]
  const w = front ? 0.066 : 0.094
  return [
    [-w * 0.72, 0.226],
    [-w, 0.247],
    [-w, 0.265],
    [-w * 0.96, radius - 0.037],
    [-w * 0.8, radius - 0.018],
    [-w * 0.58, radius - 0.008],
    [-w * 0.29, radius - 0.002],
    [0, radius],
    [w * 0.29, radius - 0.002],
    [w * 0.58, radius - 0.008],
    [w * 0.8, radius - 0.018],
    [w * 0.96, radius - 0.037],
    [w, 0.265],
    [w, 0.247],
    [w * 0.72, 0.226],
  ]
}
export const sections = [tyre(true), tyre(false)]

function wheel(profile, front, far) {
  const b = new Part()
  const width = front ? 0.052 : 0.068
  const radial = (color, rows, count = 48) => {
    b.patch(
      color,
      count,
      rows.length - 1,
      (u, v, i, j) => {
        const [x, r] = rows[j]
        const t = u * PI * 2
        return [x, r * cos(t), r * sin(t)]
      },
      true,
    )
  }
  const count = far ? 20 : 80
  if (far) radial(0x20262d, [profile[0], profile[3], profile[7], profile[11], profile[14]], count)
  else {
    // UV coordinates follow the tread, through the whole wheel revolution.
    b.patch(0x333940, count, profile.length - 1, (u, v, i, j) => {
      const [x, r] = profile[j]
      b.uv.push(u, [111, 114, 117, 104, 96, 83, 72, 61, 50, 39, 26, 18, 117, 114, 111][j] / 128)
      return [x, r * cos(2 * PI * u), r * sin(2 * PI * u)]
    })
  }
  radial(
    graphite,
    [
      [-width, 0.21],
      [-width, 0.235],
      [width, 0.235],
      [width, 0.21],
    ],
    count,
  )
  radial(
    dark,
    [
      [width, 0.21],
      [-width, 0.21],
    ],
    count,
  )
  if (!far) {
    for (const s of sides) {
      const cap = width * s
      radial(
        aluminum,
        [
          [cap, 0.209],
          [cap + s * 0.003, 0.211],
          [cap + s * 0.003, 0.217],
          [cap, 0.22],
        ],
        count,
      )
      radial(
        copper,
        [
          [cap, 0.223],
          [cap + s * 0.002, 0.225],
          [cap + s * 0.002, 0.229],
          [cap, 0.231],
        ],
        count,
      )
      radial(
        0x4b535a,
        [
          [s * 0.026, 0.055],
          [s * 0.031, 0.062],
          [s * 0.029, 0.073],
        ],
        32,
      )
    }
  }
  const spoke = (a, skew, r0, r1, w0, w1) => {
    // Blend the fork of each Y-spoke into a single central root.
    const at = (u, v) => {
      const angle = a + skew * u
      const x = cos(v * PI * 2) * lerp(0.02, 0.013, u)
      const r = lerp(r0, r1, u),
        offset = sin(v * PI * 2) * lerp(w0, w1, u)
      return [x, r * cos(angle) - offset * sin(angle), r * sin(angle) + offset * cos(angle)]
    }
    b.patch(far ? aluminum : 0xb9b9ae, far ? 1 : 3, far ? 4 : 6, at, false)
  }
  const digits = far ? 6 : 7
  for (let i = 0; i < digits; i++) {
    const a = (i * 2 * PI) / digits
    if (far) spoke(a, 0.08, 0.042, 0.217, 0.017, 0.008)
    else {
      spoke(a, 0.09, 0.048, 0.123, 0.017, 0.014)
      spoke(a + 0.09, 0.21, 0.11, 0.217, 0.013, 0.008)
      spoke(a + 0.09, -0.065, 0.11, 0.217, 0.013, 0.006)
      const p = (r) => [0.017, r * cos(a + 0.09), r * sin(a + 0.09)]
      b.strut(dark, p(0.076), p(0.108), 0.006, 0.003, 5)
    }
  }
  b.strut(dark, [-0.046, 0, 0], [0.046, 0, 0], 0.062, 0.062, far ? 12 : 32)
  if (!far) {
    for (const s of sides) {
      b.strut(aluminum, [0.039 * s, 0, 0], [0.063 * s, 0, 0], 0.043, 0.043, 24)
      b.strut(dark, [0.062 * s, 0, 0], [0.073 * s, 0, 0], 0.026, 0.026, 16)
      b.strut(bright, [0.072 * s, 0, 0], [0.08 * s, 0, 0], 0.017, 0.017, 6)
    }
    for (const s of front ? sides : [1]) disc(b, s, front ? 0.154 : 0.12)
  }
  const g = b.geometry()
  if (!far) {
    const normal = g.attributes.normal
    // Keep the texture split without introducing a lighting seam.
    for (let j = 0; j < profile.length; j++) {
      const first = j * (count + 1),
        last = first + count
      const value = new T.Vector3()
        .fromBufferAttribute(normal, first)
        .add(new T.Vector3().fromBufferAttribute(normal, last))
        .normalize()
      for (const k of [first, last]) normal.setXYZ(k, ...value.toArray())
    }
    normal.needsUpdate = true
  }
  return g
}

// An open carrier and an annular rotor. Each cell is triangulated around an
// actual octagonal vent so that both the spokes and sky are visible through it.
function disc(b, s, radius) {
  const outer = radius,
    inner = radius - 0.031
  const center = 0.064 * s
  const count = 24
  const at = (x, r, a) => [center + s * x, r * cos(a), r * sin(a)]
  for (let i = 0; i < count; i++) {
    const a = (2 * PI * i) / count,
      half = PI / count
    const high = outer,
      low = inner,
      mid = (low + high) / 2
    const outside = [
      [low, a - half],
      [mid, a - half],
      [high, a - half],
      [high, a],
      [high, a + half],
      [mid, a + half],
      [low, a + half],
      [low, a],
    ]
    const hole = (j) => {
      const t = ((j - 3) * PI) / 4
      return [mid + 0.0048 * cos(t), a + (0.0048 * sin(t)) / mid]
    }
    b.patch(
      0xcbccca,
      8,
      2,
      (u, v, j, k) => at(k === 0 ? -0.004 : 0.003, ...(k === 2 ? outside[j] : hole(j))),
      true,
      s < 0,
    )
    if (i % 4 === 0) {
      const point = (r, angle) => at(-0.001, r, angle)
      b.strut(0x6b737a, point(0.043, a - 0.14), point(inner + 0.007, a), 0.012, 0.008, 6)
      b.strut(
        0xc9bc90,
        point(inner - 0.009, a).map((v, i) => (i ? v : v - 0.003 * s)),
        point(inner - 0.009, a).map((v, i) => (i ? v : v + 0.006 * s)),
        0.007,
        0.007,
        8,
      )
    }
  }
  b.patch(aluminum, 48, 1, (u, v) => at(lerp(-0.004, 0.003, v), radius, u * PI * 2), true, s < 0)
}

function mudguard(b, front, far) {
  const [x, y, z] = front ? frontHub : rearHub
  const r = front ? 0.35 : 0.373,
    w = front ? 0.088 : 0.114
  const at = (u, v, inset = 0) => {
    const side = v * 2 - 1
    const t = front ? lerp(-1.4 + 0.135 * side ** 2, 1.16, u) : lerp(-1.27, 0.989 - 0.12 * side ** 2, u)
    const radius = r - 0.038 * side ** 2 - inset
    return [x + side * w, y + radius * cos(t), z + radius * sin(t)]
  }
  const g = front ? b.shell : b.detail
  g.patch(front ? ivory : carbon, far ? 8 : 28, far ? 4 : 10, (u, v) => at(u, v))
  if (far) return
  for (const side of [0, 1])
    g.patch(front ? ivory : carbon, 28, 1, (u, v) => at(u, side, v * 0.01), false, side === 1)
  for (const border of [0, 1])
    g.patch(front ? ivory : carbon, 10, 1, (v, u) => at(border, v, u * 0.01), false, border === 0)
}

// Each side panel has its own rim, chamfer and gently crowned face. Round the
// corners *in side view*, preserving the deliberate creases between panels.
function cheek(b, color, side, far, outline, depth = 0.09, edge = 0.047) {
  const count = outline.length
  const center = outline.reduce((p, q) => p.map((x, k) => x + q[k] / count), [0, 0, 0])
  const loop = []
  let winding = 0
  outline.forEach((q, i) => {
    const previous = outline.at(i - 1),
      next = outline[(i + 1) % count]
    winding += q[1] * next[0] - q[0] * next[1]
    if (far) {
      loop.push(q)
      return
    }
    for (const t of [0, 0.5, 1]) {
      loop.push(q.map((x, j) => x + 0.079 * ((1 - t) ** 2 * (previous[j] - x) + t * t * (next[j] - x))))
    }
  })
  const flip = Math.sign(winding) !== side
  const steps = far ? 1 : 4
  const n = loop.length
  const rim = b.p.length / 3 + steps * n
  const offsets = far
    ? [
        [0, -depth, 0.65],
        [0.03, 0, 1],
      ]
    : [
        [0, -depth, 0.37],
        [0.004, -0.012, 0.68],
        [0.43 * edge, -0.002, 0.91],
        [edge, 0, 1],
        [4 * edge, 0.0015, 1],
      ]
  b.patch(
    color,
    n,
    steps,
    (u, v, i, j) => {
      const [e, offset, shade] = offsets[j]
      const [z, y, x] = loop[i].map((c, k) => lerp(c, center[k], e))
      return [side * (x + offset), y, z, shade]
    },
    true,
    flip,
  )
  const ix = b.p.length / 3
  b.p.push(side * (center[2] + 0.004), center[1], center[0])
  b.c.push(tint.r, tint.g, tint.b)
  b.n.push(0, 0, 0)
  for (let i = 0; i < n; i++) {
    const a = rim + i,
      c = rim + ((i + 1) % n)
    b.index.push(ix, flip ? c : a, flip ? a : c)
  }
}

// A single eye line controls the swept eyebrow, its black bezel and both
// projector pods. Keeping them on the same skin avoids hovering strips.
function cowl({ shell, trim, detail, lamps, glazing, accent }, far) {
  const width = 0.232
  const nose = (u, v, offset = 0) => {
    const a = abs(u)
    return [
      width * u,
      lerp(0.725 + 0.1 * a * a, 0.911 + 0.048 * a - 0.024 * a ** 6, v),
      -1.032 + 0.203 * a * a + 0.082 * (1 - v) ** 2 - offset,
    ]
  }
  const hood = (u, v) => {
    const a = abs(u)
    const [x, y, z] = nose(u, 1)
    return [
      x * (1 + 0.052 * sin(v * PI) - 0.236 * v * v),
      lerp(y, 1.034 - 0.027 * a * a, v) + 0.048 * sin(v * PI) - 0.072 * a ** 5 * sin(v * PI),
      lerp(z, -0.544, v),
    ]
  }
  const floor = (u, v) => {
    const [x, y, z] = nose(u, 0)
    return [x * (1 - v * 0.38), lerp(y, 0.76, v) - sin(v * PI) * 0.032, lerp(z, -0.544, v)]
  }
  const n = far ? 12 : 32,
    k = far ? 3 : 8
  detail.patch(0x171e27, n, k, (u, v) => nose(u * 2 - 1, v), false, true)
  shell.patch(ivory, n, k, (u, v) => hood(u * 2 - 1, v), false, true)
  detail.patch(0x262d35, n, k, (u, v) => floor(u * 2 - 1, v))
  for (const s of sides) {
    const flank = (v, t) => {
      const lower = floor(s, v),
        upper = hood(s, v)
      const p = lower.map((x, i) => lerp(x, upper[i], t))
      p[0] += s * 0.013 * sin(t * PI)
      return p
    }
    shell.patch(ivory, k, far ? 2 : 6, flank, false, s > 0)
    const led = (u, v, d = 0.004) =>
      nose(s * (0.085 + 0.88 * u), 0.715 + 0.19 * sin(u * PI * 0.72) + v * (0.115 - 0.067 * u), d)
    lamps.patch(ice, far ? 7 : 20, 1, (u, v) => led(u, v), false, s > 0)
    if (far) continue
    for (const v of [0, 1]) {
      trim.cable(
        0x6d7f8a,
        Array.from({ length: 11 }, (_, i) => led(i / 10, v, 0.006)),
        0.0025,
        15,
      )
    }
    detail.patch(
      0x0c151d,
      24,
      2,
      (u, v) => nose(s * (0.065 + 0.935 * u), 0.215 + 0.17 * u + v * (0.43 - 0.068 * u), 0.002),
      false,
      s > 0,
    )
    for (let i = 0; i < 2; i++) {
      const u = s * (0.287 + 0.254 * i),
        v = 0.496 + 0.05 * i
      const [x, y, z] = nose(u, v, 0.005)
      const axis = new T.Vector3(0.992 * u, -0.352, -1).normalize()
      const p = (d) => [x + axis.x * d, y + axis.y * d, z + axis.z * d]
      trim.strut(0x0d1318, p(-0.025), p(0.009), 0.03, 0.027, 12)
      trim.strut(0x738b94, p(0.009), p(0.014), 0.026, 0.024, 16)
      trim.strut(0x14212d, p(0.014), p(0.015), 0.021, 0.021, 16)
      lamps.strut(0xb8e7ff, p(0.016), p(0.017), 0.016, 0.015, 16)
      glazing.oval(0xc9f2ff, p(0.019), [0.021, 0.021, 0.008], [-0.29, -u * 0.83, 0])
    }
    // Secondary extraction slots and a fine metal leading edge.
    trim.cable(
      0x71808c,
      Array.from({ length: 13 }, (_, i) => nose(s * (0.16 + (0.81 * i) / 12), 0.21 + (0.17 * i) / 12, 0.008)),
      0.003,
      16,
    )
    for (let j = 0; j < 4; j++) {
      const a = s * (0.67 + 0.065 * j)
      trim.strut(0x465e69, nose(a, 0.411, 0.006), nose(a + 0.024 * s, 0.63, 0.006), 0.0028, 0.0028, 5)
    }
    accent.patch(
      0xc5c5c5,
      14,
      1,
      (u, v) => {
        const p = hood(s * (0.91 - u * 0.1 - v * 0.04), 0.055 + 0.81 * u)
        p[1] += 0.0018
        return p
      },
      false,
      s > 0,
    )
    const sideLamp = (u, v) => {
      const p = flank(0.078 + u * 0.3, 0.39 + v * 0.078 + 0.25 * u)
      p[0] += s * 0.004
      return p
    }
    lamps.tag(indicator, () => lamps.patch(0xff9c36, 6, 1, sideLamp, false, s > 0))
    detail.cable(
      0x141e21,
      Array.from({ length: 9 }, (_, i) => flank(i / 8, 0.04)),
      0.007,
    )
  }
  if (!far) {
    trim.cable(
      0x9eacb4,
      Array.from({ length: 19 }, (_, i) => nose((i - 9) / 9, 0.995, 0.004)),
      0.0026,
      30,
    )
    const crest = (u, v) => {
      const p = hood(u * 0.109, 0.052 + v * 0.127)
      p[1] += 0.003
      return p
    }
    trim.patch(0x182631, 4, 3, (u, v) => crest(2 * u - 1, v), false, true)
    const a = crest(-0.67, 0.24),
      b = crest(0.67, 0.24),
      c = crest(0, 0.74)
    for (const t of [a, b, c]) t[1] += 0.003
    accent.strut(ivory, a, c, 0.003)
    accent.strut(ivory, c, b, 0.003)
    for (let i = 0; i < 4; i++) {
      const t = 0.28 + i * 0.066
      trim.strut(0x384752, nose(-0.064, t, 0.004), nose(0.064, t, 0.004), 0.0027, 0.0027, 6)
    }
  }
}

function fairing(b, far) {
  const { shell, accent, detail, trim, lamps, glazing } = b
  // The battery and the centre spine are visible through the tapered flanks.
  detail.loft(
    dark,
    [
      [-0.33, 0.091, 0.326, 0.695],
      [-0.265, 0.132, 0.21, 0.744],
      [-0.12, 0.154, 0.173, 0.783],
      [0.11, 0.152, 0.17, 0.71],
      [0.259, 0.126, 0.202, 0.586],
      [0.349, 0.09, 0.348, 0.534],
    ],
    far ? 8 : 16,
    0.39,
  )
  shell.loft(
    ivory,
    [
      [-0.451, 0.069, 0.751, 0.942],
      [-0.404, 0.138, 0.726, 0.972],
      [-0.318, 0.177, 0.688, 0.996],
      [-0.254, 0.171, 0.687, 1.001],
      [-0.184, 0.151, 0.697, 0.983],
      [-0.097, 0.134, 0.714, 0.928],
      [-0.017, 0.119, 0.724, 0.838],
      [0.036, 0.109, 0.718, 0.799],
    ],
    far ? 10 : 24,
    0.67,
  )
  cowl(b, far)
  detail.loft(
    carbon,
    [
      [-0.406, 0.081, 0.401, 0.679],
      [-0.311, 0.148, 0.288, 0.702],
      [-0.199, 0.16, 0.281, 0.718],
      [0.024, 0.149, 0.267, 0.728],
    ],
    far ? 8 : 16,
    0.5,
  )
  accent.loft(
    ivory,
    [
      [-0.307, 0.131, 0.22, 0.244],
      [-0.251, 0.145, 0.17, 0.226],
      [-0.104, 0.132, 0.128, 0.183],
      [0.172, 0.135, 0.173, 0.226],
    ],
    far ? 6 : 12,
    0.51,
  )
  for (const s of sides) {
    // The body points down into a dark, inset intake between two bright vanes.
    cheek(shell, ivory, s, far, [
      [-0.769, 0.844, 0.245],
      [-0.664, 0.91, 0.237],
      [-0.497, 0.839, 0.2],
      [-0.275, 0.674, 0.177],
      [-0.357, 0.617, 0.184],
      [-0.559, 0.688, 0.205],
    ])
    cheek(detail, carbon, s, far, [
      [-0.544, 0.821, 0.189],
      [-0.328, 0.813, 0.17],
      [-0.166, 0.586, 0.165],
      [-0.207, 0.371, 0.154],
      [-0.353, 0.384, 0.15],
      [-0.434, 0.514, 0.168],
    ])
    cheek(shell, 0xeef6fe, s, far, [
      [-0.428, 0.553, 0.187],
      [-0.317, 0.502, 0.18],
      [-0.127, 0.269, 0.161],
      [-0.245, 0.234, 0.158],
      [-0.353, 0.297, 0.167],
    ])
    cheek(shell, ivory, s, far, [
      [-0.338, 0.745, 0.191],
      [-0.18, 0.911, 0.179],
      [-0.033, 0.803, 0.16],
      [0.159, 0.634, 0.147],
      [-0.149, 0.6, 0.175],
    ])
    cheek(detail, 0x141e24, s, far, [
      [-0.341, 0.638, 0.185],
      [-0.155, 0.568, 0.18],
      [0.114, 0.577, 0.159],
      [0.141, 0.453, 0.162],
      [-0.126, 0.412, 0.166],
      [-0.3, 0.522, 0.183],
    ])
    cheek(
      accent,
      ivory,
      s,
      far,
      [
        [-0.335, 0.616, 0.192],
        [-0.269, 0.655, 0.188],
        [-0.082, 0.555, 0.178],
        [-0.167, 0.537, 0.182],
      ],
      0.007,
    )
    cheek(accent, ivory, s, far, [
      [-0.288, 0.237, 0.175],
      [0.138, 0.231, 0.163],
      [0.193, 0.178, 0.149],
      [-0.109, 0.13, 0.136],
      [-0.251, 0.178, 0.154],
    ])
    // Mirror and windscreen silhouettes are visible even at long range.
    const mirror = [s * 0.35425, 1.121, -0.612]
    if (far) {
      trim.strut(dark, [s * 0.168, 0.966, -0.682], mirror, 0.014, 0.01, 5)
      detail.box(0x27343c, mirror, [0.116, 0.061, 0.036], [0, s * 0.29, s * 0.14])
      continue
    }
    trim.strut(dark, [s * 0.168, 0.966, -0.682], [s * 0.291, 1.086, -0.633], 0.017, 0.011)
    trim.strut(aluminum, [s * 0.291, 1.086, -0.633], mirror, 0.01, 0.014)
    detail.oval(dark, mirror, [0.064, 0.038, 0.028], [0, s * 0.29, s * 0.14])
    const lens = [s * 0.36, 1.121, -0.589]
    trim.oval(0xb2c9d4, lens, [0.054, 0.03, 0.008], [0, s * 0.29, s * 0.14])
    lamps.tag(indicator, () =>
      lamps.cable(
        0xffad4a,
        [
          [s * 0.321, 1.122, -0.635],
          [s * 0.348, 1.128, -0.643],
          [s * 0.387, 1.134, -0.637],
        ],
        0.003,
        6,
      ),
    )
    for (let j = 0; j < 4; j++) {
      const d = j * 0.026
      trim.strut(
        graphite,
        [s * 0.179, 0.593 - d, -0.378 + d * 0.4],
        [s * 0.169, 0.552 - d, -0.235 + d * 0.4],
        0.006,
        0.003,
      )
    }
    // Recessed cooling ribs, vents and engraved racing monogram.
    for (let j = 0; j < 7; j++) {
      const x = s * (0.191 - 0.003 * j)
      trim.box(graphite, [x, 0.5 - j * 0.005, -0.157 + 0.035 * j], [0.009, 0.071, 0.008], [0.3, 0, 0])
    }
    // Edge lenses, flush fasteners and a fine split line mark the seams
    // between the upper spar and the lower belly panel.
    for (const [x, y, z] of [
      [0.177, 0.715, -0.252],
      [0.159, 0.682, 0.041],
      [0.182, 0.794, -0.636],
      [0.17, 0.38, -0.332],
    ]) {
      trim.strut(rubber, [s * (x - 0.034), y, z], [s * (x + 0.015), y, z], 0.0067, 0.0067, 8)
      trim.strut(aluminum, [s * (x + 0.015), y, z], [s * (x + 0.016), y, z], 0.005, 0.005, 6)
    }
    const slash = (t) => [s * lerp(0.234, 0.19, t), 0.845 - 0.135 * t, -0.697 + 0.36 * t]
    accent.cable(ivory, [slash(0.05), slash(0.42), slash(0.83)], 0.004, 12)
    logo(b, s)
  }
  const screen = (u, v) => {
    const a = u * 2 - 1
    const w = 0.169 - 0.045 * v + 0.013 * sin(PI * v)
    return [
      a * w,
      0.978 + 0.2993 * v - 0.057 * a * a * v,
      -0.865 + 0.209 * v + 0.075 * v * v + a * a * (0.109 - 0.034 * v),
    ]
  }
  if (far) {
    detail.patch(0x425462, 6, 2, screen, false, true)
    return
  }
  glazing.patch(0x8299ad, 18, 10, screen, false, true)
  for (const s of [0, 1]) {
    trim.cable(
      graphite,
      Array.from({ length: 7 }, (_, j) => screen(s, j / 6)),
      0.0045,
      12,
    )
    for (const t of [0.17, 0.33]) {
      const [x, y, z] = screen(s ? 0.945 : 0.055, t)
      trim.strut(dark, [x * 0.93, y - 0.105, z + 0.026], [x, y, z], 0.006, 0.008)
      trim.oval(aluminum, [x, y, z - 0.003], [0.006, 0.006, 0.004])
    }
  }
  trim.cable(
    bright,
    Array.from({ length: 12 }, (_, i) => screen(i / 11, 1)),
    0.0028,
    18,
  )
  detail.box(blackInk, [0, 1.019, -0.627], [0.265, 0.036, 0.103], [-0.55, 0, 0], 0.012)
  // Charging lid and machined perimeter lie on the curved upper panel.
  for (const [r, y, col] of [
    [0.067, 0.996, graphite],
    [0.059, 1.001, aluminum],
    [0.051, 1.005, dark],
  ]) {
    trim.strut(col, [0, y, -0.275], [0, y + 0.005, -0.275], r, r, 32)
  }
  accent.cable(
    ivory,
    Array.from({ length: 21 }, (_, i) => {
      const a = PI * (0.14 + i * 0.086)
      return [0.028 * sin(a), 1.011, -0.275 - 0.028 * cos(a)]
    }),
    0.003,
    24,
  )
  accent.box(ivory, [0, 1.011, -0.3], [0.006, 0.002, 0.025])
  for (let i = 0; i < 10; i++) {
    trim.box(0x59727b, [0, 0.548 + i * 0.013, -0.359], [0.185, 0.006, 0.017], [-0.24, 0, 0])
  }
}
const blackInk = 0x0b1015

function logo({ trim, accent }, s) {
  const point = (u, v) => {
    const q = s === 1 ? 1 - u : u
    return [s * (0.19 - 0.006 * q), 0.76 + 0.039 * v + 0.014 * q, -0.246 + 0.095 * q - 0.012 * s * v]
  }
  const segments = [
    [0, 0, 0, 1],
    [0, 1, 0.42, 1],
    [0.42, 1, 0.46, 0.59],
    [0.46, 0.59, 0, 0.59],
    [0.25, 0.59, 0.46, 0],
    [0.64, 0.78, 0.84, 1],
    [0.84, 1, 0.84, 0],
    [0.62, 0, 1, 0],
  ]
  for (const [u, v, k, j] of segments) {
    trim.strut(blackInk, point(u, v), point(k, j), 0.004, 0.004, 5)
  }
  accent.strut(ivory, point(-0.14, 0.1), point(-0.14, 0.95), 0.008, 0.004, 6)
  accent.strut(ivory, point(-0.23, 0.32), point(-0.23, 0.95), 0.005, 0.004, 6)
}

function tail(b, far) {
  const { shell, detail, trim, accent, lamps } = b
  // A stepped saddle, separate passenger bolster and narrow, upswept tail.
  shell.loft(
    ivory,
    [
      [-0.02, 0.112, 0.642, 0.782],
      [0.145, 0.136, 0.611, 0.775],
      [0.269, 0.149, 0.662, 0.806],
      [0.386, 0.159, 0.701, 0.837],
      [0.48, 0.158, 0.735, 0.853],
      [0.614, 0.148, 0.757, 0.871],
      [0.743, 0.121, 0.791, 0.888],
      [0.861, 0.072, 0.823, 0.884],
    ],
    far ? 8 : 20,
    0.55,
  )
  detail.loft(
    0x252933,
    [
      [-0.058, 0.097, 0.756, 0.848],
      [-0.008, 0.12, 0.769, 0.839],
      [0.09, 0.127, 0.767, 0.83],
      [0.2, 0.139, 0.776, 0.839],
      [0.275, 0.142, 0.773, 0.861],
      [0.313, 0.147, 0.782, 0.891],
      [0.372, 0.15, 0.821, 0.909],
    ],
    far ? 8 : 24,
    0.5,
  )
  detail.loft(
    0x242936,
    [
      [0.366, 0.148, 0.827, 0.902],
      [0.48, 0.149, 0.837, 0.925],
      [0.616, 0.135, 0.855, 0.932],
      [0.693, 0.113, 0.865, 0.928],
      [0.731, 0.094, 0.87, 0.909],
    ],
    far ? 8 : 18,
    0.59,
  )
  detail.loft(
    blackInk,
    [
      [0.645, 0.127, 0.722, 0.776],
      [0.795, 0.112, 0.774, 0.841],
      [0.886, 0.067, 0.809, 0.845],
    ],
    far ? 8 : 16,
    0.38,
  )
  for (const s of sides) {
    const c = (t) => s * lerp(0.007, 0.105, t)
    const z = (t) => 0.899 - 0.081 * t ** 3
    const brake = (t, k) => [c(t), 0.825 - 0.019 * t + 0.021 * k, z(t)]
    detail.strut(dark, [s * 0.071, 0.811, 0.824], [s * 0.107, 0.788, 0.842], 0.021, 0.019)
    detail.strut(0x1a2731, [s * 0.099, 0.788, 0.842], [s * 0.163, 0.79, 0.856], 0.017, 0.017)
    lamps.tag(stopLight, () => lamps.patch(red, far ? 6 : 14, 1, brake, false, s < 0))
    if (!far) {
      const edge = (k) => Array.from({ length: 11 }, (_, j) => brake(j / 10, k))
      for (const t of [0, 1]) trim.cable(blackInk, edge(t), 0.0047, 14)
      lamps.tag(stopLight, () =>
        lamps.cable(
          0xff5b3d,
          edge(0.52).map(([x, y, z]) => [x, y, z + 0.001]),
          0.0028,
          14,
        ),
      )
    }
    trim.strut(graphite, [s * 0.101, 0.32, 0.189], [s * 0.124, 0.762, 0.536], 0.023, 0.016, far ? 5 : 10)
    trim.strut(aluminum, [s * 0.129, 0.67, 0.413], [s * 0.134, 0.641, 0.171], 0.019, 0.021, far ? 5 : 10)
    if (far) continue
    const join = [
      [0.114, 0.82, -0.017],
      [0.125, 0.814, 0.081],
      [0.136, 0.82, 0.198],
      [0.145, 0.848, 0.286],
      [0.146, 0.886, 0.37],
    ]
    trim.cable(
      0xbf8656,
      join.map(([x, y, z]) => [x * s, y, z]),
      0.0021,
      15,
    )
    trim.cable(
      0x956c49,
      [
        [s * 0.144, 0.898, 0.398],
        [s * 0.144, 0.901, 0.514],
        [s * 0.12, 0.918, 0.672],
      ],
      0.0018,
      15,
    )
    for (let i = 0; i < 6; i++)
      trim.box(0x424650, [s * 0.134, 0.751, 0.368 + i * 0.032], [0.012, 0.005, 0.018], [-0.2, 0, 0])
    accent.cable(
      ivory,
      [
        [s * 0.129, 0.78, 0.247],
        [s * 0.16, 0.811, 0.428],
        [s * 0.151, 0.833, 0.567],
        [s * 0.099, 0.858, 0.786],
      ],
      0.006,
      22,
    )
    trim.cable(
      aluminum,
      [
        [s * 0.141, 0.821, 0.474],
        [s * 0.175, 0.864, 0.546],
        [s * 0.171, 0.879, 0.676],
        [s * 0.093, 0.857, 0.799],
      ],
      0.011,
      16,
      7,
    )
    trim.strut(aluminum, [s * 0.121, 0.399, 0.186], [s * 0.157, 0.686, 0.363], 0.02, 0.012)
    const [x, y, pz] = footrest(s)
    trim.strut(aluminum, [s * 0.148, 0.423, 0.1], [s * 0.179, 0.344, pz], 0.023, 0.018)
    trim.strut(dark, [s * 0.175, y - 0.014, pz], [s * 0.274, y - 0.014, pz], 0.014)
    for (let i = 0; i < 6; i++)
      trim.strut(
        0x687780,
        [s * (0.185 + i * 0.014), y - 0.014, pz],
        [s * (0.19 + i * 0.014), y - 0.014, pz],
        0.015,
      )
    trim.strut(aluminum, [x * 0.89, y - 0.035, pz], [x * 0.89, 0.325, 0.009], 0.005)
    trim.strut(graphite, [x - 0.026, 0.325, 0.009], [x + 0.026, 0.325, 0.009], 0.009)
    trim.strut(aluminum, [s * 0.142, 0.773, 0.48], [s * 0.205, 0.52, 0.47], 0.014)
    trim.strut(aluminum, [s * 0.138, 0.69, 0.354], [s * 0.205, 0.52, 0.47], 0.012)
    trim.strut(dark, [s * 0.181, 0.526, 0.469], [s * 0.25, 0.526, 0.469], 0.013)
    // The floating brake caliper stays on the swingarm, outside the disc.
    if (s > 0) {
      detail.box(0xb4452c, [0.073, 0.401, 0.648], [0.054, 0.066, 0.084], [0.67, 0, 0], 0.012)
      trim.strut(aluminum, [0.101, 0.391, 0.647], [0.125, 0.338, 0.73], 0.011, 0.016)
    }
  }
  detail.strut(rubber, [-0.17, 0.411, 0.196], [0.17, 0.411, 0.196], 0.153, 0.153, far ? 10 : 32)
  for (const s of sides) {
    const ax = (r, a, b, col, n = 24) =>
      trim.strut(col, [s * a, 0.411, 0.196], [s * b, 0.411, 0.196], r, r, n)
    ax(0.128, 0.156, 0.171, graphite, far ? 12 : 32)
    ax(0.106, 0.171, 0.176, blackInk, far ? 12 : 32)
    trim.strut(graphite, [s * 0.122, 0.381, 0.207], [s * 0.114, 0.318, 0.737], 0.064, 0.036, far ? 6 : 12)
    trim.strut(dark, [s * 0.126, 0.339, 0.734], [s * 0.109, 0.46, 1.045], 0.011, 0.008, far ? 4 : 10)
    lamps.tag(indicator, () =>
      lamps.strut(0xff9122, [s * 0.113, 0.788, 0.862], [s * 0.158, 0.79, 0.873], 0.006, 0.011, far ? 4 : 7),
    )
    if (far) continue
    ax(0.094, 0.176, 0.181, graphite, 32)
    ax(0.075, 0.18, 0.186, 0x151c23)
    ax(0.039, 0.186, 0.187, 0x475667)
    ax(0.016, 0.187, 0.19, bright, 6)
    for (let k = 0; k < 9; k++) {
      const a = (2 * PI * k) / 9
      const point = (r, t, x) => [s * x, 0.411 + r * cos(a + t), 0.196 + r * sin(a + t)]
      trim.strut(aluminum, point(0.116, 0, 0.171), point(0.116, 0, 0.174), 0.006, 0.006, 6)
      trim.strut(0x788793, point(0.051, 0, 0.186), point(0.084, 0.26, 0.182), 0.003, 0.006, 6)
    }
    trim.strut(aluminum, [s * 0.122, 0.427, 0.258], [s * 0.122, 0.382, 0.551], 0.013, 0.035)
    trim.strut(carbon, [s * 0.122, 0.391, 0.462], [s * 0.108, 0.532, 0.441], 0.018, 0.02, 8)
    trim.strut(aluminum, [s * 0.121, 0.516, 0.439], [s * 0.131, 0.516, 0.439], 0.008, 0.008, 6)
    trim.strut(aluminum, [s * 0.106, 0.334, 0.73], [s * 0.138, 0.334, 0.73], 0.025, 0.025, 6)
  }
  if (far) {
    detail.box(0x163537, [0, 0.463, 1.049], [0.242, 0.11, 0.021], [-0.178, 0, 0])
    return
  }
  trim.strut(graphite, [0, 0.392, 0.367], [0, 0.711, 0.242], 0.036, 0.033)
  trim.strut(aluminum, [0, 0.459, 0.343], [0, 0.635, 0.271], 0.024, 0.024)
  const spring = []
  for (let i = 0; i <= 80; i++) {
    const t = i / 80,
      a = t * PI * 16
    spring.push([0.052 * sin(a), 0.452 + 0.185 * t + 0.02 * cos(a), 0.352 - 0.073 * t + 0.049 * cos(a)])
  }
  accent.cable(ivory, spring, 0.008, 96, 6)
  for (const p of [
    [0.438, 0.36],
    [0.641, 0.276],
  ])
    trim.box(blackInk, [0, ...p], [0.121, 0.018, 0.124], [-0.37, 0, 0])
  // Raised plate and a short, angled hugger over the rear tyre.
  detail.box(blackInk, [0, 0.463, 1.047], [0.249, 0.113, 0.022], [-0.178, 0, 0], 0.009)
  trim.box(0xcad7d2, [0, 0.463, 1.059], [0.23, 0.098, 0.003], [-0.178, 0, 0])
  detail.box(0x0d3039, [0, 0.463, 1.062], [0.221, 0.09, 0.004], [-0.178, 0, 0])
  for (const x of [-0.101, 0.101]) trim.oval(bright, [x, 0.495, 1.058], [0.004, 0.004, 0.003])
  lamps.box(ice, [0, 0.516, 1.048], [0.064, 0.004, 0.006])
  stamp(trim, -0.042, 0.463, 1.06855, 0.026, bright, 'LQ')
  stamp(trim, 0.041, 0.463, 1.06855, 0.026, bright, 'R1')
}

function stamp(b, x, y, z, scale, color, letters) {
  const shapes = {
    L: [
      [0, 1],
      [0, 0],
      [1, 0],
    ],
    Q: [
      [0.5, 0.4],
      [1, 0],
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
    ],
    R: [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0.5],
      [0, 0.5],
      [1, 0],
    ],
    1: [
      [0, 0.77],
      [0.6, 1],
      [0.6, 0],
      [0.1, 0],
      [1, 0],
    ],
  }
  for (let i = 0; i < letters.length; i++) {
    const shape = shapes[letters[i]]
    for (let k = 1; k < shape.length; k++) {
      const p = ([u, v]) => [
        x + scale * (1.45 * i - 1.225 + u),
        y + scale * 1.65 * (v - 0.5),
        z - scale * 0.297 * (v - 0.5),
      ]
      b.strut(color, p(shape[k - 1]), p(shape[k]), 0.0024, 0.0024, 5)
    }
  }
}

function fork(b, far) {
  const { trim, detail } = b
  for (const s of sides) {
    const x = s * 0.108
    const r = (t) => [x, 0.316 + 0.731 * t, -0.73 + 0.261 * t]
    trim.strut(aluminum, r(0), r(0.63), 0.024, 0.026, far ? 6 : 12)
    trim.strut(gold, r(0.456), r(0.972), 0.036, 0.036, far ? 6 : 16)
    detail.strut(carbon, r(-0.038), r(0.148), 0.041, 0.035, far ? 6 : 12)
    const [gx, gy, gz] = handleGrip(s)
    trim.strut(graphite, [s * 0.04, 1.014, -0.467], [s * 0.261, gy, gz - 0.025], 0.016, 0.014)
    detail.strut(
      dark,
      [gx - s * 0.077, gy, gz - 0.014],
      [gx + s * 0.055, gy, gz + 0.01],
      0.02,
      0.02,
      far ? 6 : 12,
    )
    if (far) continue
    for (const t of [0.16, 0.45, 0.49, 0.53, 0.79, 0.942])
      trim.strut(dark, r(t), r(t + 0.016), 0.038, 0.037, 14)
    trim.strut(aluminum, [x * 0.67, 0.316, -0.73], [x * 1.31, 0.316, -0.73], 0.018, 0.018)
    const tab = [s * 0.095, 0.405, -0.626]
    detail.box(0xe15629, tab, [0.052, 0.083, 0.112], [0.733, 0, 0], 0.013)
    trim.strut(dark, tab, r(0.078), 0.015, 0.012)
    for (const k of [-1, 1]) {
      const p = [s * 0.108, 0.405 + 0.021 * k, -0.626 - 0.02 * k]
      trim.strut(0x282b2d, p, [s * 0.124, p[1], p[2]], 0.008, 0.008, 8)
    }
    trim.cable(
      0x182127,
      [
        tab,
        [s * 0.134, 0.492, -0.61],
        [s * 0.134, 0.638, -0.57],
        [s * 0.094, 0.872, -0.49],
        [s * 0.239, 1.045, -0.393],
      ],
      0.0045,
      16,
    )
    trim.strut(copper, [s * 0.389, gy, gz + 0.01], [s * 0.402, gy, gz + 0.013], 0.021, 0.019, 12)
    trim.strut(rubber, [s * 0.243, gy, gz - 0.023], [s * 0.28, gy, gz - 0.014], 0.034, 0.027, 12)
    trim.box(graphite, [s * 0.261, 1.071, -0.384], [0.033, 0.025, 0.051], [0, -s * 0.22, 0], 0.006)
    trim.box(red, [s * 0.26, 1.083, -0.385], [0.015, 0.005, 0.018])
    trim.cable(
      aluminum,
      [
        [s * 0.263, gy, -0.408],
        [s * 0.333, gy - 0.009, -0.41],
        [s * 0.398, gy - 0.006, -0.382],
      ],
      0.006,
      10,
    )
    trim.oval(aluminum, [s * 0.398, gy - 0.006, -0.382], [0.009, 0.009, 0.009])
  }
  trim.strut(dark, [-0.125, 1.006, -0.485], [0.125, 1.006, -0.485], 0.036)
  if (!far) {
    trim.strut(dark, [-0.125, 0.707, -0.591], [0.125, 0.707, -0.591], 0.037)
    for (const s of sides) {
      trim.strut(bright, [s * 0.108, 1.03, -0.475], [s * 0.108, 1.057, -0.466], 0.038, 0.031, 16)
      trim.strut(rubber, [s * 0.108, 1.057, -0.466], [s * 0.108, 1.067, -0.463], 0.018, 0.018, 6)
    }
  }
}

// Tag speedometer segments within the lamp batch. An extra shader attribute
// on these few vertices is cheaper than a dynamic texture or another pass.
function dash({ detail, trim, lamps }) {
  detail.box(0x10161b, [0, 1.07, -0.573], [0.204, 0.131, 0.024], [-0.63, 0, 0], 0.008)
  const local = (x, y, d) => [x, 1.07 + y * cos(0.63) + d * sin(0.63), -0.573 + d * cos(0.63) - y * sin(0.63)]
  trim.box(0x1d3542, local(0, 0, 0.012), [0.185, 0.109, 0.006], [-0.63, 0, 0])
  function segment(x, y, w, h, color, code = 0) {
    lamps.tag(code, () =>
      lamps.patch(color, 1, 1, (u, v) => local(x + w * (u - 0.5), y + h * (v - 0.5), 0.016)),
    )
  }
  for (let i = 0; i < 18; i++) {
    const t = i / 17
    segment(
      -0.077 + t * 0.157,
      0.026 + 0.009 * sin(t * PI),
      0.006,
      0.009,
      i < 15 ? 0x66e6ff : 0xff9950,
      15 + i,
    )
  }
  for (let i = 0; i < 2; i++) {
    const x = (i - 0.5) * 0.026 - 0.006,
      y = -0.006
    let k = 1 + i * 7
    const bar = (u, v, horizontal) =>
      segment(
        x + 0.008 * u,
        y + 0.009 * v,
        horizontal ? 0.015 : 0.0032,
        horizontal ? 0.0032 : 0.014,
        ice,
        k++,
      )
    bar(0, 2, true)
    bar(1, 1, false)
    bar(1, -1, false)
    bar(0, -2, true)
    bar(-1, -1, false)
    bar(-1, 1, false)
    bar(0, 0, true)
  }
  for (let i = 0; i < 5; i++) segment(-0.066 + 0.032 * i, -0.039, 0.028, 0.003, i === 4 ? 0x61d6ab : 0x4aa7ce)
  for (let i = 0; i < 4; i++) segment(0.039 + i * 0.01, -0.006, 0.008, 0.014, 0x61ecbd)
  segment(0.08, -0.006, 0.003, 0.008, 0x61ecbd)
  for (let i = 0; i < 3; i++) segment(-0.071 + i * 0.01, -0.007, 0.006, 0.018 - i * 0.004, 0xffb34d)
  for (const s of sides)
    trim.box(bright, local(s * 0.094, 0.001, 0.013), [0.002, 0.091, 0.003], [-0.63, 0, 0])
}

export function motorcycleGeometry(far = false) {
  const frame = batches(),
    front = batches()
  fairing(frame, far)
  tail(frame, far)
  mudguard(frame, false, far)
  mudguard(front, true, far)
  fork(front, far)
  if (!far) dash(frame)
  const leg = new Part()
  leg.strut(0x89939b, [0, 0, 0], [-0.167, -0.249, 0.093], 0.012, 0.009)
  leg.box(0x3b4346, [-0.17, -0.249, 0.092], [0.059, 0.009, 0.038], [-0.06, 0, -0.1])
  return {
    body: finish(frame),
    steer: finish(front),
    wheels: sections.map((section, i) => wheel(section, !i, far)),
    stand: leg.geometry(),
  }
}

import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { animateTrain } from './tram-motion.js'
import { tramFinishes } from './tram-finishes.js'
import { coachSigns } from './tram-signs.js'

const halfPi = Math.PI / 2,
  both = [-1, 1]
const red = 0xe22518,
  lip = 0xe02e21,
  ruby = 0x911915,
  seal = 0x1d2022,
  steel = 0x5b666f,
  nickel = 0xb9bec0
const lamp = 0xffecd2
const bays = Array.from({ length: 9 }, (_, index) => {
  const i = index - 4
  const door = Math.abs(i) === 3
  return { x: i * 1.217, y: 2.145, w: door ? 0.807 : 1.016, h: 1.292, door }
})
const cube = new T.BoxGeometry(),
  drum = new T.CylinderGeometry(0.5, 0.5, 1, 12)
const tint = new T.Color(),
  vector = new T.Vector3()

// The whole shell points along +X. The two coaches use the same indexed
// meshes; only the direction and the marker-light colour differ.
class Batch {
  xyz = []
  normals = []
  colors = []
  faces = []

  add(g, color, x = 0, y = 0, z = 0, w = 1, h = 1, d = 1, rx = 0, ry = 0, rz = 0) {
    const start = this.xyz.length / 3
    const { position, normal } = g.attributes
    const rotation = new T.Euler(rx, ry, rz)
    const matrix = new T.Matrix4().makeRotationFromEuler(rotation)
    matrix.scale(vector.set(w, h, d)).setPosition(x, y, z)
    const normals = new T.Matrix3().getNormalMatrix(matrix)
    tint.set(color)
    for (let j = 0; j < position.count; j++) {
      vector.fromBufferAttribute(position, j).applyMatrix4(matrix)
      this.xyz.push(vector.x, vector.y, vector.z)
      vector.fromBufferAttribute(normal, j).applyNormalMatrix(normals)
      this.normals.push(
        Math.round(vector.x * 32767),
        Math.round(vector.y * 32767),
        Math.round(vector.z * 32767),
      )
      this.colors.push(Math.round(tint.r * 65535), Math.round(tint.g * 65535), Math.round(tint.b * 65535))
    }
    if (g.index) {
      for (const i of g.index.array) this.faces.push(start + i)
    } else {
      for (let i = 0; i < position.count; i++) this.faces.push(start + i)
    }
  }

  box(...args) {
    this.add(cube, ...args)
  }
  drum(...args) {
    this.add(drum, ...args)
  }

  // Use normalised 16-bit attributes for the fine mouldings and dark red paint.
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('normal', new T.Int16BufferAttribute(this.normals, 3, true))
    g.setAttribute('color', new T.Uint16BufferAttribute(this.colors, 3, true))
    g.setIndex(this.faces)
    return g
  }
}

function rectangle(x, y, w, h, r) {
  const l = x - w / 2,
    b = y - h / 2,
    a = x + w / 2,
    t = y + h / 2
  const p = new T.Shape()
  p.moveTo(l + r, b)
  p.lineTo(a - r, b)
  p.quadraticCurveTo(a, b, a, b + r)
  p.lineTo(a, t - r)
  p.quadraticCurveTo(a, t, a - r, t)
  p.lineTo(l + r, t)
  p.quadraticCurveTo(l, t, l, t - r)
  p.lineTo(l, b + r)
  p.quadraticCurveTo(l, b, l + r, b)
  return p
}

function plate(w, h, r, depth) {
  return new T.ExtrudeGeometry(rectangle(0, 0, w, h, r), { depth, curveSegments: 3, bevelEnabled: false })
}

// A through-cut, recessed pane and rubber return share one profile.
// With the opposite wall open too, the view through the carriage changes
// naturally as the train turns. Local +Z always points out of the wall.
function wall(parts, angle, distance, length) {
  const ca = Math.cos(angle),
    sa = Math.sin(angle)
  function put(batch, geometry, color, extent) {
    batch.add(geometry, color, sa * extent, 0, ca * extent, 1, 1, 1, 0, angle)
  }
  const face = rectangle(0, 1.875, length, 2.37, 0.023)
  return {
    window(x, y, w, h) {
      const profile = (a) => rectangle(x, y, w + 2 * a, h + 2 * a, 0.084 + a)
      face.holes.push(profile(0.027))
      const gasket = profile(0.047)
      gasket.holes.push(profile(0))
      put(
        parts.trim,
        new T.ExtrudeGeometry(gasket, { depth: 0.113, bevelEnabled: false, curveSegments: 4 }),
        seal,
        distance - 0.076,
      )
      const rim = profile(0.039)
      rim.holes.push(profile(0.029))
      put(parts.trim, new T.ShapeGeometry(rim, 4), nickel, distance + 0.039)
      put(parts.glass, new T.ShapeGeometry(profile(0.004), 4), 0x41616a, distance + 0.019)
    },
    finish() {
      const panel = new T.ShapeGeometry(face, 4)
      put(parts.paint, panel, red, distance)
      put(parts.inside, panel, 0xe7dac2, distance - 0.069)
    },
  }
}

function shell(p) {
  const { paint, trim } = p
  const bend = new T.CylinderGeometry(0.15, 0.15, 2.37, 6, 1, true, 0, halfPi)
  for (const side of both) {
    const panel = wall(p, side === 1 ? 0 : Math.PI, 1.32, 11.12)
    for (const { x, y, w, h, door } of bays) {
      panel.window(x, y, w, h)
      if (door) {
        for (const e of both) {
          trim.box(seal, x + e * 0.586, 1.853, side * 1.322, 0.029, 2.239, 0.015)
          paint.box(lip, x + e * 0.558, 1.853, side * 1.345, 0.029, 2.217, 0.033)
        }
        trim.box(seal, x, 2.973, side * 1.326, 1.188, 0.026, 0.029)
        trim.box(nickel, x + 0.444, 1.288, side * 1.361, 0.054, 0.238, 0.041)
        trim.box(steel, x, 0.702, side * 1.364, 1.194, 0.068, 0.216)
        trim.box(0xdeb152, x, 0.715, side * 1.479, 1.165, 0.025, 0.018)
      } else {
        trim.box(steel, x, 1.689, side * 1.345, 1.001, 0.021, 0.012)
        trim.box(seal, x, 2.692, side * 1.345, 1.003, 0.028, 0.012)
      }
    }
    panel.finish()
    for (const end of both) {
      const theta = (side < 0 ? Math.PI : 0) + (end === side ? 0 : -halfPi)
      paint.add(bend, red, end * 5.56, 1.875, side * 1.17, 1, 1, 1, 0, theta)
    }
    paint.box(lip, 0, 3.034, 1.332 * side, 11.23, 0.06, 0.069)
    paint.box(ruby, 0, 0.783, 1.318 * side, 11.16, 0.04, 0.037)
    trim.box(0x303333, 5.419, 2.485, 1.415 * side, 0.217, 0.334, 0.129)
    trim.box(nickel, 5.301, 2.485, 1.427 * side, 0.026, 0.271, 0.116)
    trim.box(seal, 5.428, 2.36, 1.354 * side, 0.074, 0.038, 0.095)
  }
  trim.box(seal, -5.657, 1.872, 0, 0.106, 2.369, 2.34)
  const front = wall(p, halfPi, 5.71, 2.34)
  front.window(0, 2.286, 0.396, 1.035)
  for (const side of both) front.window(side * 0.739, 2.286, 0.717, 1.035)
  front.finish()
}

function cab({ paint, trim, head }) {
  // A narrow emergency door sits between the two windscreens.
  for (const s of both) {
    trim.box(seal, 5.714, 1.866, s * 0.326, 0.021, 2.267, 0.029)
    paint.box(lip, 5.738, 1.866, s * 0.302, 0.051, 2.258, 0.024)
    // Pivot, paired arms and separate blades just proud of the gasket.
    trim.box(seal, 5.79, 2.902, s * 0.6, 0.086, 0.095, 0.179)
    for (const d of both)
      trim.box(seal, 5.811, 2.618, s * (0.556 + d * 0.029), 0.033, 0.548, 0.02, -s * 0.212)
    trim.box(0x101617, 5.798, 2.338, s * 0.489, 0.036, 0.891, 0.035, -s * 0.212)
    const bezel = (batch, c, x, w, h, r, d) =>
      batch.add(plate(w, h, r, d), c, x, 1.387, s * 0.915, 1, 1, 1, 0, halfPi)
    bezel(trim, seal, 5.71, 0.45, 0.269, 0.062, 0.057)
    bezel(trim, nickel, 5.767, 0.416, 0.233, 0.055, 0.011)
    bezel(head, lamp, 5.778, 0.374, 0.192, 0.044, 0.014)
    for (let j = -1; j < 2; j++) trim.box(steel, 5.798, 1.387, s * 0.915 + j * 0.09, 0.015, 0.157, 0.012)
    trim.drum(seal, 5.76, 3.194, s * 0.734, 0.159, 0.096, 0.159, 0, 0, halfPi)
    head.drum(lamp, 5.817, 3.194, s * 0.734, 0.115, 0.035, 0.115, 0, 0, halfPi)
    trim.drum(nickel, 5.758, 1.34, s * 0.486, 0.107, 0.091, 0.107, 0, 0, halfPi)
    paint.drum(lip, 5.757, 0.974, s * 0.478, 0.118, 0.096, 0.118, 0, 0, halfPi)
    const line = new T.CatmullRomCurve3([
      new T.Vector3(5.805, 0.972, 0.478 * s),
      new T.Vector3(5.861, 0.653, 0.567 * s),
      new T.Vector3(5.847, 0.429, 0.687 * s),
      new T.Vector3(5.791, 0.476, 0.764 * s),
    ])
    trim.add(new T.TubeGeometry(line, 10, 0.0175, 7, false), seal)
  }
  trim.box(0x172330, 5.742, 1.373, 0, 0.057, 0.319, 0.324)
  for (let j = 0; j < 4; j++) trim.box(0xe2d6be, 5.777, 1.371, (j - 1.5) * 0.077, 0.024, 0.109, 0.038)
  const flap = new T.Shape(
    [
      [-0.387, 0.707],
      [0.387, 0.707],
      [0.287, 1.136],
      [-0.287, 1.136],
    ].map(([x, y]) => new T.Vector2(x, y)),
  )
  paint.add(
    new T.ExtrudeGeometry(flap, { depth: 0.04, bevelEnabled: false }),
    0xeae2cd,
    5.748,
    0,
    0,
    1,
    1,
    1,
    0,
    halfPi,
  )
  paint.box(0xd6d3c9, 5.716, 3.033, 0, 0.024, 0.12, 2.644)
  trim.box(seal, 5.786, 3.153, 0, 0.081, 0.234, 0.961)
  trim.box(seal, 5.773, 3.412, 0, 0.086, 0.189, 0.381)
  for (const s of both)
    for (let j = -1; j <= 1; j++)
      head.drum(lamp, 5.824, 3.411 + s * 0.037, j * 0.107, 0.061, 0.026, 0.061, 0, 0, halfPi)
  trim.box(0x343739, 5.666, 0.451, 0, 0.258, 0.529, 2.608)
  trim.box(0x171c21, 5.839, 0.444, 0, 0.109, 0.323, 0.73)
  trim.box(steel, 5.95, 0.423, 0, 0.183, 0.228, 0.413)
  trim.drum(nickel, 5.749, 0.148, 0, 0.102, 2.61, 0.102, halfPi)
}

// The roof seams follow the crown, rather than cutting across the gutters.
function canopy({ trim, paint }, coarse = false) {
  function curve(path, offset) {
    path.bezierCurveTo(-1.35 - offset, 3.573 + offset, -0.677, 3.6 + offset, 0, 3.6 + offset)
    path.bezierCurveTo(0.677, 3.6 + offset, 1.35 + offset, 3.573 + offset, 1.35 + offset, 3.14)
  }
  const roof = new T.Shape()
  roof.moveTo(-1.35, 3.054)
  roof.lineTo(-1.35, 3.14)
  curve(roof, 0)
  roof.lineTo(1.35, 3.054)
  const cover = new T.ExtrudeGeometry(roof, {
    depth: 11.42,
    curveSegments: coarse ? 4 : 12,
    bevelEnabled: false,
  })
  // Extrusion splits the vertex normals at every tessellation line. Join
  // only the curved skin, leaving the front cap and drip edge sharply cut.
  const { position, normal } = cover.attributes
  const roll = new Map()
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) < 3.14 || Math.abs(normal.getZ(i)) > 0.5) continue
    const x = position.getX(i)
    if (!roll.has(x)) roll.set(x, new T.Vector3())
    roll.get(x).add(vector.fromBufferAttribute(normal, i))
  }
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) < 3.14 || Math.abs(normal.getZ(i)) > 0.5) continue
    const n = roll.get(position.getX(i)).normalize()
    normal.setXYZ(i, n.x, n.y, 0)
  }
  paint.add(cover, 0xd6d3c9, -5.71, 0, 0, 1, 1, 1, 0, halfPi)
  if (!coarse) {
    const ribs = new T.Shape()
    ribs.moveTo(-1.364, 3.115)
    ribs.lineTo(-1.364, 3.14)
    curve(ribs, 0.014)
    ribs.lineTo(1.364, 3.115)
    ribs.lineTo(1.349, 3.115)
    ribs.lineTo(1.349, 3.14)
    ribs.bezierCurveTo(1.349, 3.572, 0.677, 3.599, 0, 3.599)
    ribs.bezierCurveTo(-0.677, 3.599, -1.349, 3.572, -1.349, 3.14)
    ribs.lineTo(-1.349, 3.115)
    const seam = new T.ExtrudeGeometry(ribs, { depth: 0.028, curveSegments: 8, bevelEnabled: false })
    for (let i = -7; i <= 7; i++) trim.add(seam, 0x9ea5a9, 0.74 * i - 0.014, 0, 0, 1, 1, 1, 0, halfPi)
  }
  for (const s of both) {
    const x = 2.62 * s
    trim.box(steel, x, 3.608, 0, 3.19, 0.235, 1.459)
    if (coarse) continue
    trim.box(0x293137, x, 3.711, 0, 3.131, 0.097, 1.39)
    for (let i = -5; i <= 5; i++) trim.box(steel, x + 0.707 * s + i * 0.129, 3.779, 0, 0.063, 0.047, 1.314)
    trim.drum(0x141a1d, x - 0.731 * s, 3.779, 0, 1.147, 0.044, 1.147)
    for (let i = 0; i < 6; i++)
      trim.box(steel, x - 0.731 * s, 3.803, 0, 1.106, 0.024, 0.027, 0, (i * Math.PI) / 6)
    for (const d of both)
      for (let i = 0; i < 4; i++) trim.box(seal, x, 3.575 + 0.036 * i, d * 0.728, 3.063, 0.017, 0.018)
  }
}

function underframe({ trim }) {
  trim.box(0x333b42, 0, 0.551, 0, 11.31, 0.345, 2.57)
  trim.box(0x191d20, 0, 0.374, 0, 5.55, 0.372, 2.41)
  for (const side of both) {
    trim.box(0x303843, 0, 0.415, side * 1.251, 5.96, 0.422, 0.066)
    for (let j = 0; j < 3; j++) trim.box(steel, 0, 0.289 + j * 0.106, side * 1.303, 5.996, 0.041, 0.044)
    for (const end of both) {
      trim.box(0x2b3033, 4.969 * end, 0.45, side * 1.209, 1.089, 0.493, 0.154)
      trim.box(steel, 3.535 * end, 0.425, side * 1.004, 1.79, 0.189, 0.135)
      trim.box(0x1c2228, 3.535 * end, 0.403, side * 1.093, 1.91, 0.122, 0.097)
    }
    for (const x of [-4.16, -2.91, 2.91, 4.16]) {
      trim.drum(0x17191a, x, 0.35, 0.839 * side, 0.699, 0.346, 0.699, halfPi)
      trim.drum(0x515456, x, 0.35, 1.024 * side, 0.532, 0.077, 0.532, halfPi)
      trim.drum(0x303539, x, 0.35, 1.098 * side, 0.284, 0.101, 0.284, halfPi)
      trim.drum(0x767577, x, 0.35, 1.169 * side, 0.149, 0.053, 0.149, halfPi)
    }
  }
}

function seating({ inside, strip }) {
  const oak = [0x8b4127, 0x70331f, 0x944631, 0x89402a, 0x723426, 0x824735]
  const brass = 0xc49b63
  const grip = new T.TorusGeometry(0.072, 0.012, 6, 16)
  inside.box(0x332d29, 0, 0.769, 0, 11.38, 0.078, 2.552)
  inside.box(0xe8dec9, 0, 3.033, 0, 11.38, 0.054, 2.516)
  inside.box(0xdbc6af, -5.531, 1.852, 0, 0.073, 2.37, 2.51)
  inside.box(0x383d3e, 5.326, 1.204, 0, 0.588, 0.79, 2.35)
  inside.box(0x313739, 4.302, 1.899, 0, 0.076, 2.219, 2.484)
  for (const side of both) {
    // The bays between doors have facing slatted benches with a dark
    // recessed plinth. Individual slats catch raking light through the glass.
    for (const [x, length] of [
      [-4.854, 1.166],
      [-1.493, 2.975],
      [1.493, 2.975],
    ]) {
      inside.box(0x332f2a, x, 1.034, side * 0.996, length, 0.381, 0.427)
      inside.box(0x130f0f, x, 0.868, 0.979 * side, length, 0.121, 0.342)
      inside.box(0xb5804d, x, 1.209, 0.779 * side, length, 0.012, 0.019)
      inside.box(0x42271e, x, 1.492, side * 1.165, length, 0.567, 0.092)
      for (let i = 0; i < 6; i++) {
        inside.box(oak[i], x, 1.245, side * (0.719 + i * 0.087), length, 0.052, 0.081)
        inside.box(
          oak[5 - i],
          x,
          1.322 + i * 0.091,
          side * (1.096 + i * 0.009),
          length,
          0.084,
          0.048,
          -0.106 * side,
        )
      }
    }
    inside.drum(brass, -0.587, 2.839, 0.914 * side, 0.043, 9.49, 0.043, 0, 0, halfPi)
    for (const x of [-4.879, -3.045, 0, 3.045, 3.991]) {
      inside.drum(brass, x, 2.923, 0.914 * side, 0.031, 0.168, 0.031)
      if (Math.abs(x) === 3.045) {
        inside.drum(brass, x, 1.821, 0.95 * side, 0.037, 2.041, 0.037)
        inside.drum(brass, x, 2.839, 0.932 * side, 0.037, 0.073, 0.037, halfPi)
        inside.drum(brass, x, 0.827, 0.95 * side, 0.083, 0.039, 0.083)
      }
    }
    // The straps terminate above eye level. A slight toe-in leaves the
    // centre aisle and the view of the passenger displays clear.
    for (const x of [-3.68, -2.33, -0.769, 0.769, 2.33, 3.68]) {
      const z = 0.914 * side
      inside.drum(brass, x, 2.839, z, 0.065, 0.058, 0.065, 0, 0, halfPi)
      inside.box(0x703d27, x, 2.736, z, 0.041, 0.192, 0.021)
      inside.box(brass, x, 2.656, z, 0.055, 0.032, 0.033)
      inside.add(grip, brass, x, 2.571, z, 1, 1, 1, 0, side * 1.02)
    }
    strip.box(0xffe7bb, -0.539, 2.982, 0.65 * side, 9.56, 0.038, 0.139)
    inside.box(0x795642, -5.485, 1.798, 0.63 * side, 0.07, 0.033, 1.255)
    for (let i = 0; i < 6; i++)
      inside.box(0x957357, -4.879 + i * 1.612, 2.995, 0.317 * side, 0.021, 0.023, 0.621)
    for (const x of [-3.652, 3.652]) {
      inside.box(0x936842, x, 1.446, side * 1.216, 0.854, 0.036, 0.064)
      inside.box(0x734e37, x, 0.815, side * 1.182, 1.097, 0.013, 0.131)
      for (const dir of both) inside.box(0xb4a187, x + dir * 0.551, 1.87, side * 1.252, 0.021, 2.102, 0.019)
    }
  }
}

function nearCoach() {
  const p = {
    paint: new Batch(),
    trim: new Batch(),
    inside: new Batch(),
    head: new Batch(),
    strip: new Batch(),
    glass: new Batch(),
  }
  shell(p)
  canopy(p)
  seating(p)
  cab(p)
  underframe(p)
  return p
}

// At distance keep the roof profile, belt, window rhythm and separate
// headlights. Closed panes replace the entire interior and both glass passes.
function farCoach() {
  const pane = new T.PlaneGeometry()
  const far = new Batch(),
    farWindows = new Batch(),
    head = new Batch()
  const p = { paint: far, trim: far }
  canopy(p, true)
  far.add(new RoundedBoxGeometry(11.42, 2.369, 2.64, 1, 0.134), red, 0, 1.875, 0)
  far.box(0x272b2f, 0, 0.475, 0, 11.404, 0.543, 2.584)
  far.box(seal, 0, 0.168, 0, 9.44, 0.27, 2.102)
  far.box(seal, 5.737, 3.183, 0, 0.082, 0.246, 0.962)
  for (const side of both) {
    for (const { x, y, w, h, door } of bays) {
      far.box(seal, x, y, 1.322 * side, w + 0.087, h + 0.084, 0.024)
      farWindows.add(pane, 0xffffff, x, y, side * 1.34, w, h, 1, 0, side === 1 ? 0 : Math.PI)
      if (door) for (const dir of both) far.box(ruby, x + dir * 0.58, 1.84, side * 1.332, 0.055, 2.268, 0.024)
    }
    far.box(0x203441, 5.724, 2.24, side * 0.739, 0.057, 1.086, 0.795)
    head.box(lamp, 5.77, 1.387, side * 0.915, 0.081, 0.207, 0.393)
  }
  far.box(0x203441, 5.724, 2.24, 0, 0.057, 1.086, 0.435)
  return { far, farWindows, head }
}

function shadow() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 vContact;
      void main(){vContact=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 vContact;
      void main(){
        vec2 edge=1.-smoothstep(vec2(.83,.51),vec2(1.),abs(vContact));
        gl_FragColor=vec4(.018,.022,.023,.62*edge.x*edge.y);
      }`,
  })
  const plane = new T.Mesh(new T.PlaneGeometry(12.5, 3.39).rotateX(-halfPi), material)
  plane.position.y = -0.073
  return plane
}

function model(parts, materials) {
  const group = new T.Group()
  for (const [name, batch] of Object.entries(parts)) {
    const mesh = new T.Mesh(batch.geometry(), materials[name])
    mesh.name = name
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

export function buildTram(scene) {
  const finishes = tramFinishes()
  const parts = nearCoach()
  const signs = coachSigns(parts.inside)
  const near = model(parts, finishes)
  const far = model(farCoach(), finishes)
  const display = new T.Mesh(new T.PlaneGeometry(0.897, 0.202), finishes.display)
  display.rotation.y = halfPi
  display.position.set(5.829, 3.153, 0)
  display.name = 'display'
  near.add(display, signs.mesh)
  const front = new T.Group()
  front.name = '练秋湖 · 红色小火车'
  const contact = shadow()
  front.add(near, far, contact)
  near.visible = false
  const rear = new T.Group()
  rear.name = front.name
  const tailNear = near.clone(),
    tailFar = far.clone()
  rear.add(tailNear, tailFar, contact.clone())
  for (const version of [tailNear, tailFar]) {
    version.rotation.y = Math.PI
    version.getObjectByName('head').material = finishes.tail
  }
  scene.add(rear, front)
  const drive = animateTrain(scene, rear, front)
  return (time, camera, quality) => {
    drive(time)
    finishes.update(front.position)
    // Keep the two coaches in the same LOD even when only the front of the
    // train is in focus. A narrow field of view retains small details.
    const radius =
      (quality === 'low' ? 26 : quality === 'medium' ? 42 : 58) * camera.projectionMatrix.elements[5]
    const limit = radius * (near.visible ? 1.12 : 1)
    const close =
      front.position.distanceToSquared(camera.position) < limit * limit ||
      rear.position.distanceToSquared(camera.position) < limit * limit
    if (close) signs.update(time)
    tailNear.visible = near.visible = close
    tailFar.visible = far.visible = !close
  }
}

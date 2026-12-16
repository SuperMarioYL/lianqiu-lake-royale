import * as T from 'three'
import { surfaces } from './runner-finish.js'
import { sides, oval, sculpt, sweep, frontDepth, smoothstep } from './mascot-mesh.js'
import { makeLimbs } from './mascot-limbs.js'
import { courier, keeper, captain } from './mascot-outfits.js'

const { soft, plate, light } = surfaces
const { PI, sin, cos, abs, hypot, exp } = Math

function lipCurve(t, baby) {
  return baby ? 0.004 * t * t + 0.021 * t : 0.035 * t * t
}

// Shape the eye sockets and both lips in the head mesh. The pupil, teeth
// and tongue sample the same depth field, including in profile.
function face(b, rows, frog) {
  const [eyeX, eyeY, radius] = frog ? [0.135, 0.76, 0.047] : [0.216, 0.534, 0.092]
  const [mouthY, width, height] = frog ? [0.628, 0.113, 0.063] : [0.333, 0.176, 0.086]
  const detail = b.fine ? 1 : b.medium ? 0.54 : 0
  const eyeLevel = (side) => eyeY + (frog ? 0 : side * 0.021)
  const base = frontDepth(rows)
  function relief(x, y) {
    if (!detail || y < mouthY - height * 2) return 0
    const dx = (abs(x) - eyeX) / radius,
      dy = (y - eyeLevel(Math.sign(x))) / radius
    const socket = radius * (frog ? 0.32 : 0.48) * exp(-0.77 * (dx * dx + dy * dy))
    const u = x / width,
      v = (y - mouthY - lipCurve(u, !frog)) / height
    const upper = (frog ? 0.25 : 0.11) * exp(-(((v - 0.55) / 0.56) ** 2))
    const lower = (frog ? 0.18 : 0.26) * exp(-(((v + 0.79) / 0.65) ** 2))
    const hollow = 0.34 * exp(-(((v + 0.12) / 0.44) ** 2))
    return detail * (socket + (hollow - upper - lower) * height * exp(-1.94 * u * u))
  }
  const front = (x, y) => base(x, y) + relief(x, y)
  return {
    shape(p, a) {
      if (cos(a) < 0) p.z += relief(p.x, p.y) * smoothstep(-cos(a), 0, 0.4)
    },
    features() {
      b.bone('helmet')
      for (const s of sides) eye(b, s, front, eyeX, eyeLevel(s), radius, frog)
      smile(b, front, mouthY, width, height, !frog, detail)
    },
  }
}

// Busts use chest space: the origin is 0.921 m above the soles. The belly
// markings belong to the same surface and move with the underlying skin.
function plush(b, color, rows, width, height, center, head) {
  b.bone('chest')
  const gold = new T.Color(color),
    vanilla = new T.Color(0xffefcc),
    tint = new T.Color()
  sculpt(b, color, soft, rows, {
    count: 72,
    steps: 4,
    shape(p, a) {
      const r = hypot(p.x / width, (p.y - center) / height)
      const bib = (1 - smoothstep(r, 0.84, 1.11)) * smoothstep(-cos(a), 0.26, 0.57)
      const jaw = head ? 1 - smoothstep(hypot(p.x / 0.191, (p.y - 0.58) / 0.102), 0.73, 1.32) : 0
      head?.shape(p, a)
      b.paint(
        tint.copy(gold).lerp(vanilla, bib + 0.105 * jaw * smoothstep(-cos(a), 0.27, 0.72)),
        surfaces.body,
      )
      return 0.82 + 0.18 * smoothstep(p.y, rows[0][0], center)
    },
    skin(p, a) {
      if (head && p.y > 0.375) b.blend('helmet', smoothstep(p.y, 0.375, 0.545))
      else {
        const w = 1 - smoothstep(abs(p.y - center), height * 0.27, height * 1.45)
        b.blend('belly', w * smoothstep(-cos(a), -0.32, 0.82))
      }
    },
  })
}

// The slightly asymmetric mouth, tongue and upper teeth are ribbons on
// the face. Both corners narrow into the surface when seen in profile.
function smile(b, depth, y, w, h, baby, detail) {
  const n = b.fine ? 40 : b.medium ? 22 : 10
  function layer(color, lo, hi, inset, offset, teeth = false) {
    const steps = b.fine ? 8 : b.medium ? 4 : 1
    b.paint(color, soft)
    for (let i = 0; i <= n; i++) {
      const t = -cos((i * PI) / n) * (1 - inset)
      const lift = lipCurve(t, baby)
      const gap = Math.pow(Math.max(0.001, 1 - t * t), baby ? 0.298 : 0.54)
      const x = t * w
      const enamel = teeth
        ? depth(x, y + lift - 0.11 * gap * h) - offset - 0.205 * h * gap * detail
        : Infinity
      for (let k = 0; k <= steps; k++) {
        const v = T.MathUtils.lerp(lo(t), hi(t), k / steps)
        const dy = y + lift + v * gap * h
        const next = b.xyz.length / 3
        // The teeth sit on a single arch behind both lips. They don't
        // follow the indentation where the upper and lower teeth meet.
        const z = depth(x, dy) - offset
        const shade = teeth ? (1 - 0.51 * t ** 4) * (1 - 1.2 * v * v) : 1 - 0.32 * t * t
        b.vertex(x, dy, Math.min(z, enamel), shade)
        if (i && k) {
          const prev = next - steps - 1
          b.index.push(prev - 1, prev, next - 1, next - 1, prev, next)
        }
      }
    }
  }
  layer(
    0x733b20,
    () => -0.66,
    () => 0.39,
    0,
    0.003,
  )
  layer(
    0x361419,
    () => -0.56,
    () => 0.27,
    0.029,
    0.004,
  )
  if (baby) {
    layer(
      0xfff6ed,
      () => -0.044,
      () => 0.325,
      0.036,
      0.005,
      true,
    )
    layer(
      0xffeada,
      () => -0.6,
      () => -0.091,
      0.036,
      0.005,
      true,
    )
  } else {
    layer(
      0xb85553,
      () => -0.594,
      (t) => -0.163 - 1.2 * t * t,
      0.402,
      0.005,
    )
    for (const s of sides) {
      const x = s * w * 0.655
      oval(
        b,
        0xe6c399,
        soft,
        [x, y + 0.023, depth(x, y + 0.023) - 0.006],
        [0.008, 0.012, 0.005],
        [0, -s * 0.25, -s * 0.27],
        12,
      )
    }
  }
}

// Build the cornea outwards from the pupil. The upper and lower lids
// bound the visible iris independently, so the sclera ends at the lid.
function eye(b, s, front, x, y, r, frog) {
  const n = b.fine ? 48 : b.medium ? 26 : 14
  const first = b.xyz.length / 3
  const pupil = new T.Color(frog ? 0x161419 : 0x191820)
  const iris = new T.Color(frog ? 0x9fca73 : 0x427256)
  const white = new T.Color(0xfff6eb)
  const tint = new T.Color()
  const gaze = frog ? -0.038 * s : -0.21 * s
  const rise = frog ? -0.07 : 0.074
  const dome = frog ? 0.23 : 0.19
  for (let j = 0; j < n; j++) {
    const a = (2 * PI * j) / n
    const u = cos(a),
      v = sin(a)
    const edgeX = frog ? 0.925 * u - s * 0.19 * v : u
    const edgeY = frog ? 1.09 * v - 0.05 * s * u : (v > 0 ? 0.78 * v : -0.42 * (-v) ** 0.59) - 0.11 * s * u
    const distance = hypot(edgeX - gaze, edgeY - rise)
    const pupilEdge = frog ? 0.568 : Math.min(0.836, 0.54 / distance)
    const irisEdge = frog ? 0.91 : Math.min(0.93, 0.725 / distance)
    const sclera = frog ? 0 : smoothstep(distance, 0.728, 0.819)
    const rings = [
      [0.013, pupil],
      [pupilEdge - 0.038, pupil],
      [pupilEdge, 0x21332a],
      [pupilEdge + 0.04, iris],
      [irisEdge - 0.038, iris],
      [irisEdge, frog ? iris : 0x203d2b],
      [irisEdge + 0.021, tint.copy(iris).lerp(white, sclera)],
      [0.962, tint],
      [1, frog ? 0x657133 : 0x713d19],
      [1.057, frog ? 0xe6b341 : 0xeea62c],
    ]
    const start = b.xyz.length / 3
    for (const [i, [t, color]] of rings.entries()) {
      const px = s * x + r * T.MathUtils.lerp(gaze, edgeX, t)
      const py = y + r * T.MathUtils.lerp(rise, edgeY, t)
      const depth = 0.0026 + r * dome * (1 - t * t)
      const shadow = (frog ? 0.91 : 0.97) - (0.18 + 0.16 * v) * t ** 4
      b.paint(color, i < 5 ? plate : soft)
      b.vertex(px, py, front(px, py) - depth, shadow)
      if (i) {
        const p = start + i - 1
        const q = j === n - 1 ? first + i - 1 : p + rings.length
        b.index.push(p, q, p + 1, q, q + 1, p + 1)
      }
    }
    if (j > 1) b.index.push(first, start, start - rings.length)
  }
  if (!frog && b.medium) {
    const px = s * x + r * (gaze + 0.147)
    const py = y + r * (rise + 0.21)
    oval(
      b,
      0xfffdf3,
      light,
      [px, py, front(px, py) - r * dome],
      [0.0045, 0.005, 0.003],
      [0, -s * 0.46, 0],
      12,
    )
  }
}

function pondFrog(b, { color }) {
  const rows = [
    [-0.514, 0.018, 0.016, -0.008],
    [-0.488, 0.194, 0.156, -0.012],
    [-0.404, 0.35, 0.306, -0.029],
    [-0.271, 0.457, 0.401, -0.042],
    [-0.111, 0.498, 0.455, -0.034],
    [0.03, 0.485, 0.444, -0.024],
    [0.166, 0.434, 0.395, -0.007],
    [0.275, 0.406, 0.336, 0.008],
    [0.362, 0.397, 0.302, 0.014],
    [0.45, 0.348, 0.269, 0.008],
    [0.516, 0.288, 0.237, 0.001],
    [0.555, 0.259, 0.226, -0.005],
    [0.58, 0.246, 0.22, -0.011],
    [0.606, 0.235, 0.216, -0.016],
    [0.635, 0.226, 0.213, -0.02],
    [0.661, 0.22, 0.21, -0.023],
    [0.69, 0.214, 0.207, -0.024],
    [0.718, 0.209, 0.202, -0.025],
    [0.744, 0.203, 0.197, -0.024],
    [0.807, 0.177, 0.174, -0.014],
    [0.858, 0.135, 0.134, -0.004],
    [0.899, 0.073, 0.073],
    [0.912, 0.009, 0.009],
  ]
  const head = face(b, rows, true)
  plush(b, color, rows, 0.369, 0.277, -0.076, head)
  oval(b, 0xf1a133, soft, [0, -0.312, 0.325], [0.08, 0.052, 0.087], [-0.29, 0, 0], 24)
  head.features()
}

function sunDrake(b, { color }) {
  plush(
    b,
    color,
    [
      [-0.79, 0.08, 0.068],
      [-0.743, 0.301, 0.248],
      [-0.635, 0.388, 0.326, -0.008],
      [-0.464, 0.421, 0.39, -0.009],
      [-0.288, 0.392, 0.358, -0.008],
      [-0.16, 0.358, 0.316],
      [-0.034, 0.324, 0.29],
      [0.114, 0.272, 0.231],
      [0.24, 0.193, 0.16],
      [0.267, 0.083, 0.078],
    ],
    0.26,
    0.333,
    -0.368,
  )
  sweep(
    b,
    color,
    soft,
    [
      [0, -0.497, 0.128, 0.223],
      [0, -0.495, 0.269, 0.213],
      [0, -0.465, 0.402, 0.17],
      [0, -0.407, 0.531, 0.126],
      [0, -0.345, 0.644, 0.087],
      [0, -0.294, 0.722, 0.043],
      [0, -0.282, 0.753, 0.009],
    ],
    36,
    (t) => 0.81 + 0.19 * t,
  )
  b.bone('helmet')
  const rows = [
    [0.019, 0.042, 0.032, -0.105],
    [0.039, 0.195, 0.173, -0.105],
    [0.091, 0.305, 0.269, -0.103],
    [0.174, 0.388, 0.356, -0.092],
    [0.228, 0.419, 0.39, -0.084],
    [0.27, 0.436, 0.411, -0.077],
    [0.306, 0.444, 0.422, -0.07],
    [0.343, 0.448, 0.43, -0.064],
    [0.383, 0.45, 0.436, -0.059],
    [0.426, 0.449, 0.438, -0.054],
    [0.471, 0.444, 0.436, -0.05],
    [0.52, 0.435, 0.43, -0.045],
    [0.576, 0.421, 0.42, -0.039],
    [0.637, 0.398, 0.402, -0.031],
    [0.701, 0.36, 0.374, -0.022],
    [0.802, 0.266, 0.296, -0.012],
    [0.866, 0.155, 0.193, -0.005],
    [0.894, 0.063, 0.087],
    [0.899, 0.008, 0.012],
  ]
  const head = face(b, rows, false)
  const gold = new T.Color(color),
    cream = new T.Color(0xffebb5),
    tint = new T.Color()
  sculpt(b, color, soft, rows, {
    count: 72,
    steps: 4,
    shape(p, a) {
      head.shape(p, a)
      const mask = hypot(p.x / 0.343, (p.y - 0.204) / 0.172)
      const bib = (1 - smoothstep(mask, 0.84, 1.08)) * smoothstep(-cos(a), 0.28, 0.62)
      b.paint(tint.copy(gold).lerp(cream, 0.34 * bib), soft)
      const dx = abs(p.x) - 0.2,
        dy = p.y - 0.542
      const hollow = Math.exp((-dx * dx) / 0.009 - (dy * dy) / 0.01) * smoothstep(-cos(a), 0.55, 0.85)
      return (0.79 + 0.21 * smoothstep(p.y, 0.03, 0.315)) * (1 - 0.16 * hollow)
    },
  })
  head.features()
}

const torsos = { frog: pondFrog, dragon: sunDrake, mj: courier, rdj: keeper, rhino: captain }
export function mascot(b, character) {
  torsos[character.id](b, character)
  for (const s of sides) makeLimbs(b, character, s)
}

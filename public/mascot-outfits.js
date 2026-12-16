import { Color } from 'three'
import { surfaces } from './runner-finish.js'
import { sides, oval, sculpt, smoothstep, closeRing } from './mascot-mesh.js'

const { soft, nylon, rubber, plate } = surfaces
const { sin, cos, abs, exp, PI } = Math

// Colour the existing surface, keeping the outline and the head pivot
// independent of the graphic wrapping around the face.
function head(b, { color, base, trim }, broad) {
  const tint = new Color()
  const ink = new Color(broad ? 0x251538 : 0x0b1c42)
  const reflection = new Color(broad ? 0xff9b35 : 0x4ebae0)
  const center = broad ? 0.824 : 0.754
  const radius = broad ? 0.032 : 0.051
  const edge = radius * 1.12
  const temple = 1.55,
    piping = temple + 0.038
  b.bone('chest')
  sculpt(
    b,
    base,
    soft,
    broad
      ? [
          [0.577, 0.143, 0.125, 0.006],
          [0.625, 0.125, 0.113, 0.003],
          [0.68, 0.107, 0.09, 0.006],
          [0.73, 0.076, 0.071, 0.014],
          [0.787, 0.064, 0.061, 0.009],
          [0.827, 0.055, 0.057, -0.006],
          [0.854, 0.038, 0.042, -0.011],
        ]
      : [
          [0.482, 0.152, 0.131],
          [0.547, 0.127, 0.123],
          [0.58, 0.11, 0.115],
          [0.653, 0.092, 0.105, -0.002],
          [0.696, 0.081, 0.092, -0.004],
        ],
    {
      shape(p, a) {
        if (!broad) return 0.74 + 0.15 * smoothstep(cos(a), -1, 0)
        const ridge = cos(6 * a) * smoothstep(-cos(a), -0.48, 0.68) * sin((p.y - 0.644) * 19)
        p.z += 0.006 * ridge
        return 0.93 - 0.088 * ridge - 0.19 * smoothstep(-cos(a), 0.21, 1) * smoothstep(p.y, 0.656, 0.766)
      },
      skin(p) {
        b.blend('helmet', broad ? smoothstep(p.y, 0.703, 0.83) : smoothstep(p.y, 0.621, 0.694))
      },
    },
  )
  b.bone('helmet')
  sculpt(
    b,
    color,
    plate,
    broad
      ? [
          [0.728, 0.015, 0.029, -0.068],
          [0.736, 0.032, 0.046, -0.06],
          [0.752, 0.048, 0.062, -0.049],
          [0.776, 0.063, 0.072, -0.043],
          [0.811, 0.068, 0.085, -0.028],
          [0.85, 0.066, 0.079, -0.02],
          [0.88, 0.058, 0.066, -0.016],
          [0.903, 0.042, 0.047, -0.014],
          [0.914, 0.022, 0.025, -0.015],
          [0.917, 0.004, 0.005, -0.016],
        ]
      : [
          [0.591, 0.013, 0.021, -0.056],
          [0.598, 0.054, 0.064, -0.048],
          [0.616, 0.088, 0.097, -0.04],
          [0.654, 0.112, 0.126, -0.029],
          [0.708, 0.125, 0.146, -0.023],
          [0.763, 0.126, 0.146, -0.015],
          [0.822, 0.116, 0.135, -0.011],
          [0.867, 0.092, 0.112, -0.01],
          [0.902, 0.055, 0.068, -0.009],
          [0.915, 0.016, 0.02, -0.008],
          [0.916, 0.004, 0.005, -0.008],
        ],
    {
      count: 52,
      steps: 4,
      seams: [center - edge, center - radius, center + radius, center + edge],
      edges: [PI - piping, PI - temple, PI + temple, PI + piping],
      height(y, a) {
        const v = (y - center) / radius
        if (abs(v) > 2.5) return y
        const side = smoothstep(abs(a - PI), 0.22, 1.64)
        return y + radius * (0.24 - 0.47 * v) * side * (1 - smoothstep(abs(v), 1.13, 2.5))
      },
      exponent: broad ? 0.922 : 0.964,
      shape(p, a, band) {
        const chin = broad ? 0.728 : 0.591
        const jaw = 1 - smoothstep(p.y, chin, chin + (broad ? 0.08 : 0.108))
        const front = -cos(a)
        const level = band - center
        const border = abs(level)
        const span = abs(a - PI)
        const shine = smoothstep(level / radius + 0.3 * sin(a), -0.35, 1.13) * smoothstep(front, 0, 1)
        if (span < temple && border < radius) {
          b.paint(tint.copy(ink).lerp(reflection, shine * 0.78), plate)
        } else b.paint(span < piping && border < edge ? trim : color, plate)
        // Round the underside into the neck behind the ear.
        p.y += (broad ? 0.032 : 0.015) * jaw * smoothstep(cos(a), -0.39, 1)
        return 1 - 0.17 * jaw
      },
    },
  )
  if (!b.medium) return
  for (const s of sides) {
    const x = broad ? 0.061 : 0.115,
      y = broad ? 0.824 : 0.746,
      z = broad ? -0.003 : 0.008,
      size = broad ? 0.57 : 1
    sculpt(
      b,
      base,
      rubber,
      [
        [-0.041, 0.006, 0.006, -0.008],
        [-0.033, 0.014, 0.015, -0.004],
        [-0.007, 0.015, 0.025, 0.003],
        [0.016, 0.015, 0.024, 0.004],
        [0.036, 0.011, 0.015, 0.004],
        [0.041, 0.004, 0.005, 0.003],
      ],
      {
        count: 18,
        steps: 2,
        shape(p) {
          const hollow = exp(-((p.z / 0.012) ** 2 + (p.y / 0.022) ** 2))
          p.x = s * x + (p.x - s * 0.004 * hollow) * size
          p.y = y + p.y * size
          p.z = z + p.z * size
          return 0.94 - 0.12 * hollow
        },
      },
    )
  }
}

// The neckline is the folded top edge of the shirt itself. Drop the
// front gradually across the shoulders so the rim follows the fabric.
function neckline(p, a, y, drop) {
  const seam = smoothstep(p.y, y - 0.015, y - 0.011) * (1 - smoothstep(p.y, y - 0.01, y - 0.006))
  const amount = smoothstep(p.y, y - 0.2, y)
  p.y -= drop * amount * ((1 - cos(a)) * 0.5) ** 2.5
  return 1 - 0.09 * amount - 0.17 * seam
}

export function courier(b, kit) {
  const { color, base, trim } = kit
  const hem = -0.12,
    border = 0.344,
    band = 0.363,
    yoke = 0.45,
    collar = 0.625
  b.bone('hips')
  oval(b, base, soft, [0, -0.084, -0.011], [0.303, 0.182, 0.203], [], 36)
  b.bone('chest')
  sculpt(
    b,
    color,
    surfaces.body,
    [
      [-0.251, 0.031, 0.046, -0.128],
      [-0.232, 0.167, 0.179, -0.089],
      [-0.182, 0.277, 0.276, -0.088],
      [-0.111, 0.325, 0.331, -0.094],
      [-0.035, 0.351, 0.355, -0.109],
      [0.048, 0.365, 0.355, -0.122],
      [0.12, 0.36, 0.34, -0.125],
      [0.209, 0.336, 0.315, -0.113],
      [0.289, 0.295, 0.281, -0.08],
      [0.351, 0.277, 0.25, -0.041],
      [0.393, 0.281, 0.246, -0.035],
      [0.444, 0.287, 0.223, -0.024],
      [0.494, 0.291, 0.197, -0.011],
      [0.541, 0.265, 0.177],
      [0.581, 0.211, 0.154],
      [0.613, 0.141, 0.138],
      [0.626, 0.124, 0.129],
      [0.629, 0.123, 0.128],
      [0.632, 0.126, 0.13],
      [0.64, 0.116, 0.124],
      [0.643, 0.101, 0.117],
      [0.645, 0.087, 0.1],
    ],
    {
      count: 64,
      seams: [hem, border, band, yoke, collar],
      steps: 4,
      height(y, a) {
        // Keep the side of the jersey above the hip crease as the knee
        // lifts, letting it hang lower over the moving abdomen in front.
        const waist = smoothstep(y, -0.251, hem) * (1 - smoothstep(y, hem, 0.14))
        const rise = 0.106 - 0.174 * smoothstep(-cos(a), -0.26, 1)
        const sweep = smoothstep(y, 0.14, border) * (1 - smoothstep(y, yoke, 0.591))
        return y + rise * waist + 0.041 * sweep * (0.6 - cos(2 * a))
      },
      shape(p, a, level) {
        const panel = level < hem || level > collar || (level > band && level < yoke)
        const line = level > border && level < band
        b.paint(line ? trim : panel ? base : color, surfaces.body)
        const front = smoothstep(-cos(a), -0.1, 0.9)
        const wrinkle = 0.0031 * sin(87 * p.y + 3.2 * cos(2 * a)) * exp(-(((p.y - 0.338) * 14) ** 2))
        const tuck = 0.017 * exp(-(((p.y - 0.321 - 0.06 * cos(2 * a)) * 25) ** 2)) * front
        p.x += sin(a) * wrinkle
        p.z += cos(a) * wrinkle + tuck
        const shade = 0.79 + 0.2 * smoothstep(p.y, -0.235, -0.038) + wrinkle * 3 - tuck * 4
        return shade * neckline(p, a, 0.643, 0.08)
      },
      skin(p, a) {
        // Smooth transitions on both sides of the moving belly. The chest
        // crease, side seams, pelvis and back hold still as the middle lifts.
        const front = smoothstep(-cos(a), -0.38, 0.82)
        b.blend('belly', front * smoothstep(p.y, -0.249, -0.042) * (1 - smoothstep(p.y, 0.083, 0.364)))
      },
    },
  )
  head(b, kit, false)
}

function hood(b, { color, base, trim }) {
  b.bone('helmet')
  // The rim rolls into the shadow behind the jaw. Sweep the side edges
  // back from the brow to expose the profile, then tuck them into the cowl.
  const n = b.fine ? 64 : b.medium ? 32 : 16
  const rows = [
    [0.123, 0.009, 0.014, 0.695],
    [0.118, 0.041, 0.063, 0.707],
    [0.102, 0.069, 0.11, 0.731],
    [0.089, 0.077, 0.129, 0.736],
    [0.076, 0.081, 0.14, 0.741],
    [0.059, 0.088, 0.153, 0.745],
    [0.041, 0.092, 0.162, 0.747],
    [0.009, 0.096, 0.17, 0.75],
    [-0.022, 0.094, 0.168, 0.751],
    [-0.046, 0.09, 0.158, 0.751],
    [-0.062, 0.086, 0.154, 0.753],
    [-0.071, 0.085, 0.156, 0.753],
    [-0.078, 0.082, 0.153, 0.753],
    [-0.08, 0.075, 0.144, 0.753],
    [-0.077, 0.071, 0.139, 0.753],
    [-0.063, 0.072, 0.139, 0.753],
    [-0.042, 0.076, 0.134, 0.753],
    [-0.009, 0.077, 0.129, 0.753],
    [0.035, 0.065, 0.102, 0.743],
    [0.07, 0.008, 0.012, 0.732],
  ]
  const first = b.xyz.length / 3
  for (const [i, [z, w, h, center]] of rows.entries()) {
    b.paint(i < 11 ? color : i < 13 ? trim : base, soft)
    for (let j = 0; j < n; j++) {
      const a = (2 * PI * j) / n,
        u = sin(a),
        v = cos(a)
      const low = smoothstep(-v, -0.46, 0.9) * smoothstep(w, 0.012, 0.074)
      const rim = smoothstep(-z, 0.006, 0.077)
      const longitude = Math.atan2(u * w, z)
      const pleats = sin(10 * longitude + 2.6 * v) + 0.45 * cos(15 * longitude - 2.9 * v)
      const fold = 0.0058 * pleats * (1 - smoothstep(v, 0.12, 0.98)) * (1 - rim) * smoothstep(w, 0.009, 0.048)
      const brow = 0.045 * smoothstep(v, 0.035, 1)
      b.vertex(
        u * (w * (1 + 0.29 * low) + fold),
        center + h * v + v * fold - 0.037 * low * rim,
        z - rim * (brow + 0.012 * low) + 0.022 * low * (1 - rim) + fold * cos(longitude),
        (0.88 + fold * 15) * (i < 13 ? 1 : i === 13 ? 0.86 : 0.49),
      )
      if (i) {
        const p = first + (i - 1) * n + j,
          q = j === n - 1 ? p + 1 - n : p + 1
        b.index.push(p, q, p + n, q, q + n, p + n)
      }
    }
  }
  closeRing(b, first, n, false)
  closeRing(b, first + (rows.length - 1) * n, n, true)
  sculpt(
    b,
    0x103337,
    plate,
    [
      [0.692, 0.014, 0.021, -0.084],
      [0.7, 0.032, 0.042, -0.076],
      [0.721, 0.049, 0.064, -0.061],
      [0.761, 0.065, 0.081, -0.057],
      [0.799, 0.069, 0.083, -0.05],
      [0.839, 0.061, 0.074, -0.044],
      [0.868, 0.042, 0.053, -0.042],
      [0.884, 0.012, 0.019, -0.037],
    ],
    {
      count: 36,
      shape(p, a) {
        p.z -= 0.006 * smoothstep(-cos(a), 0.87, 1) * exp(-(((p.y - 0.76) / 0.02) ** 2))
        return 0.93 - 0.22 * smoothstep(p.y, 0.804, 0.874)
      },
    },
  )
  b.bone('chest')
  sculpt(
    b,
    0x0d2733,
    soft,
    [
      [0.574, 0.08, 0.079, -0.035],
      [0.631, 0.071, 0.071, -0.031],
      [0.692, 0.051, 0.058, -0.027],
      [0.749, 0.049, 0.05, -0.034],
    ],
    { skin: (p) => b.blend('helmet', smoothstep(p.y, 0.631, 0.749)) },
  )
}

export function keeper(b, kit) {
  const { color, base, trim } = kit
  const tint = new Color()
  const green = new Color(color)
  const inner = 0.577,
    outer = 0.614,
    piping = 0.715
  const hem = -0.863,
    braid = -0.841
  b.bone('chest')
  // The vertical pleats fan out behind the shoulders. Their amplitude
  // falls away on the stretched part over the stomach.
  sculpt(
    b,
    color,
    surfaces.body,
    [
      [-0.898, 0.591, 0.445, -0.001],
      [-0.886, 0.632, 0.486, 0.003],
      [-0.861, 0.635, 0.5, 0.008],
      [-0.813, 0.614, 0.47, 0.005],
      [-0.728, 0.592, 0.464, -0.01],
      [-0.59, 0.567, 0.474, -0.035],
      [-0.406, 0.566, 0.494, -0.063],
      [-0.244, 0.563, 0.507, -0.087],
      [-0.097, 0.558, 0.502, -0.088],
      [0.043, 0.529, 0.469, -0.074],
      [0.163, 0.486, 0.421, -0.062],
      [0.267, 0.432, 0.388, -0.051],
      [0.362, 0.377, 0.331, -0.035],
      [0.437, 0.326, 0.271, -0.013],
      [0.514, 0.268, 0.198, 0.008],
      [0.561, 0.213, 0.153, 0.013],
      [0.598, 0.14, 0.126, 0.012],
      [0.635, 0.071, 0.082],
    ],
    {
      count: 112,
      steps: 4,
      seams: [hem, braid],
      edges: [PI - piping, PI - outer, PI - inner, PI + inner, PI + outer, PI + piping],
      shape(p, a) {
        const front = -cos(a),
          h = smoothstep(p.y, -0.876, 0.61)
        const panel = abs(a - PI)
        tint.set(base).lerp(green, 0.25 + 0.62 * h)
        if (panel < inner) tint.copy(green)
        if (panel > outer && panel < piping) tint.set(base)
        if (p.y < hem) tint.set(base)
        else if ((panel > inner && panel < outer) || p.y < braid) tint.set(trim)
        b.paint(tint, surfaces.body)
        // The stitched braid stiffens the pleats at the hem. Without that
        // tension the gold edge folds completely under the cloth.
        const binding = 0.88 * (1 - smoothstep(abs(panel - outer), 0.05, 0.2))
        const tension = Math.max(binding, smoothstep(front, 0.15, 0.96) * smoothstep(h, 0, 0.43))
        const w = a + 0.038 * sin(5 * a + 3 * h) + 0.039 * sin(2 * a - 4 * h)
        const pleat = sin(16 * w + 2 * h) + 0.39 * sin(31 * w + 2.7 * h) + 0.49 * cos(9 * a + 3 * h)
        const fold =
          (0.014 + 0.02 * (1 - h)) * (1 - 0.96 * tension) * pleat * (1 - smoothstep(p.y, 0.45, 0.585))
        const lift = (1 - smoothstep(h, 0, 0.074)) * (0.023 + 0.018 * cos(a * 8) + 0.012 * sin(a * 18))
        p.x += sin(a) * fold
        p.z += cos(a) * fold
        p.y += lift
        if (front < 0) p.z += 0.075 * (1 - h) * cos(a)
        return Math.min(
          1,
          0.86 + fold * 3 - 0.18 * (1 - smoothstep(h, 0, 0.12)) - 0.11 * smoothstep(h, 0.77, 0.977),
        )
      },
      skin(p, a) {
        if (p.y < -0.435) b.blend('hips', 1 - smoothstep(p.y, -0.81, -0.435))
        else
          b.blend(
            'belly',
            smoothstep(-cos(a), -0.16, 0.84) *
              smoothstep(p.y, -0.435, -0.157) *
              (1 - smoothstep(p.y, 0.051, 0.4)),
          )
      },
    },
  )
  // Overlapping folds dip below the chin and between the shoulder blades.
  const band = 0.617,
    collar = 0.632
  sculpt(
    b,
    color,
    soft,
    [
      [0.565, 0.157, 0.187],
      [0.589, 0.174, 0.23],
      [0.608, 0.17, 0.228],
      [0.625, 0.15, 0.196],
      [0.636, 0.161, 0.207],
      [0.653, 0.156, 0.201],
      [0.668, 0.132, 0.167],
      [0.678, 0.141, 0.172],
      [0.692, 0.132, 0.157],
      [0.696, 0.112, 0.127],
      [0.681, 0.089, 0.098],
    ],
    {
      count: 64,
      seams: [band, collar],
      steps: 3,
      shape(p, a) {
        const v = cos(a)
        b.paint(p.y < band ? base : p.y < collar ? trim : color, soft)
        const crease = exp(-(((p.y - 0.625) / 0.011) ** 2)) + exp(-(((p.y - 0.668) / 0.011) ** 2))
        const roll = 0.012 * sin(3 * a + 39 * p.y) + 0.004 * cos(7 * a - 17 * p.y)
        p.z += 0.016 + 0.005 * sin(8 * a + 46 * p.y)
        p.y += roll - 0.076 * v * v + 0.004 * v
        return 0.93 - 0.23 * crease + 3 * roll
      },
    },
  )
  hood(b, kit)
}

export function captain(b, kit) {
  const { color, base, trim } = kit
  const border = 0.556,
    shoulder = 0.574,
    collar = 0.72
  b.bone('hips')
  sculpt(
    b,
    base,
    soft,
    [
      [-0.167, 0.073, 0.094],
      [-0.138, 0.168, 0.134],
      [-0.061, 0.213, 0.145],
      [0.043, 0.206, 0.154],
      [0.137, 0.177, 0.126],
    ],
    { count: 36, exponent: 0.824 },
  )
  b.bone('chest')
  sculpt(
    b,
    color,
    surfaces.body,
    [
      [0.052, 0.158, 0.119],
      [0.082, 0.172, 0.134],
      [0.105, 0.183, 0.136],
      [0.121, 0.174, 0.134],
      [0.139, 0.19, 0.145],
      [0.159, 0.196, 0.151],
      [0.203, 0.174, 0.134],
      [0.277, 0.173, 0.127],
      [0.346, 0.197, 0.139],
      [0.423, 0.229, 0.16],
      [0.503, 0.265, 0.166],
      [0.566, 0.272, 0.161],
      [0.622, 0.26, 0.152],
      [0.658, 0.229, 0.14],
      [0.682, 0.168, 0.126],
      [0.707, 0.128, 0.116],
      [0.718, 0.116, 0.108],
      [0.721, 0.115, 0.105],
      [0.724, 0.116, 0.106],
      [0.733, 0.104, 0.101],
      [0.735, 0.096, 0.092],
      [0.738, 0.071, 0.068],
    ],
    {
      count: 60,
      steps: 4,
      seams: [border, shoulder, collar],
      height(y, a) {
        const drop = 0.066 * smoothstep(-cos(a), 0, 1)
        return y - drop * smoothstep(y, 0.34, 0.555) * (1 - smoothstep(y, 0.575, 0.71))
      },
      exponent: 0.92,
      shape(p, a, level) {
        const yoke = level > shoulder && level < collar
        const line = level > collar || (level > border && level < shoulder)
        b.paint(line ? trim : yoke ? base : color, surfaces.body)
        const front = smoothstep(-cos(a), 0.12, 0.83)
        const pec = 0.049 * exp(-(((abs(p.x) - 0.103) / 0.083) ** 2 + ((p.y - 0.449) / 0.078) ** 2))
        const center = exp(-((p.x / 0.12) ** 2))
        const buckle =
          0.012 * sin(102 * p.y + 5 * sin(a) + 0.3 * sin(4 * a)) * exp(-(((p.y - 0.16) / 0.049) ** 2))
        const rib =
          0.007 * cos(46 * p.y) * center * smoothstep(p.y, 0.168, 0.229) * (1 - smoothstep(p.y, 0.361, 0.431))
        p.z -= front * (pec + rib) + buckle * cos(a)
        p.x += buckle * sin(a)
        return Math.min(1, 0.948 + buckle * 4 + rib * 3) * neckline(p, a, 0.735, 0.087)
      },
    },
  )
  sculpt(
    b,
    0x391e30,
    nylon,
    [
      [0.066, 0.181, 0.146],
      [0.071, 0.191, 0.148],
      [0.106, 0.191, 0.146],
      [0.114, 0.181, 0.142],
    ],
    { count: 40, exponent: 0.76 },
  )
  b.pad(trim, plate, 0, 0.09, -0.146, 0.088, 0.057, 0.019)
  b.box(base, rubber, 0, 0.09, -0.156, 0.057, 0.031, 0.006)
  if (b.medium)
    for (const s of sides) {
      b.pad(color, nylon, s * 0.091, 0.092, -0.132, 0.022, 0.074, 0.021)
      b.pad(color, nylon, s * 0.12, 0.093, 0.12, 0.02, 0.073, 0.021)
    }
  head(b, kit, true)
}

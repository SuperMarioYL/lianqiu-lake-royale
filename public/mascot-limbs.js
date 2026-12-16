import * as T from 'three'
import { surfaces } from './runner-finish.js'
import { sides, oval, sculpt, smoothstep } from './mascot-mesh.js'

const { soft, nylon, rubber } = surfaces

// Section stations are distances from the shoulder/hip down the straight
// bind limb. Both sides of the elbow and knee use the very same rings.
function link(b, side, arm, color, surface, stations, shade, count = 26, seams) {
  b.bone((arm ? 'arm' : 'thigh') + side)
  const second = (arm ? 'sleeve' : 'shin') + side
  const joint = arm ? 0.31 : 0.43
  const rows = stations.map(([h, r, d = r, z = 0, x = 0]) => [-h, r, d, z, x]).reverse()
  sculpt(b, color, surface, rows, {
    count,
    steps: 2,
    seams,
    shape: shade,
    skin(p) {
      b.blend(second, smoothstep(-p.y, joint - 0.092, joint + 0.092))
    },
  })
}

function paw(b, { id, color }, s, side) {
  b.bone('palm' + side)
  if (id === 'dragon') {
    oval(b, color, soft, [0, 0, 0.023], [0.128, 0.133, 0.124], [], 30)
    oval(b, 0xff9465, soft, [0, 0.005, -0.092], [0.062, 0.075, 0.016], [], 22)
    if (b.medium) {
      for (const a of [-0.74, 0, 0.74])
        oval(
          b,
          0x93532c,
          soft,
          [0.109 * Math.sin(a), 0.106 * Math.cos(a), -0.022],
          [0.025, 0.03, 0.027],
          [0, 0, -a],
          16,
        )
    }
    return
  }
  oval(b, 0x805636, soft, [0, 0, 0.032], [0.08, 0.078, 0.089], [], 24)
  oval(b, 0x6e472d, soft, [-s * 0.057, -0.024, 0.012], [0.038, 0.039, 0.067], [-0.5, s * 0.32, 0])
  b.bone('knuckles' + side)
  for (const i of [-1, 0, 1]) {
    const x = i * 0.046
    oval(b, 0x734728, soft, [x, -0.035, -0.035], [0.032, 0.048, 0.043], [-0.45, 0, -i * 0.12], 16)
    if (b.medium) oval(b, 0x543526, soft, [x, -0.054, -0.065], [0.025, 0.022, 0.022], [], 12)
  }
}

function bareFoot(b, { id, color }, s) {
  const frog = id === 'frog'
  const toe = frog ? 0x6d472c : 0x9a5c2d
  const main = new T.Color(color),
    end = new T.Color(0x78502d),
    tint = new T.Color()
  const r = frog ? 0.105 : 0.148
  sculpt(
    b,
    color,
    soft,
    [
      [-0.083, r * 0.74, 0.104, -0.023],
      [-0.074, r * 0.98, 0.138, -0.035],
      [-0.047, r, 0.148, -0.051],
      [-0.006, r * 0.923, 0.129, -0.037],
      [0.033, r * 0.83, 0.098, -0.012],
      [0.064, r * 0.72, 0.074, -0.01],
      [0.092, r * 0.51, 0.05, -0.01],
      [0.11, 0.01, 0.01, -0.01],
    ],
    {
      count: 28,
      shape(p) {
        b.paint(tint.copy(main).lerp(end, frog ? 1 - smoothstep(p.y, -0.05, 0.185) : 0), soft)
        return 0.67 + 0.33 * smoothstep(p.y, -0.085, 0.018)
      },
    },
  )
  const k = frog ? 0.037 : 0.041
  for (const i of [-1, 0, 1]) {
    const x = i * (frog ? 0.058 : 0.077)
    oval(
      b,
      frog ? toe : color,
      soft,
      [x, -0.043, -0.149 + 0.019 * i * i],
      [k * 1.08, 0.039, 0.066],
      [0, -i * 0.16, 0],
      18,
    )
    if (!frog) oval(b, toe, soft, [x, -0.049, -0.195 + 0.016 * i * i], [0.032, 0.033, 0.035], [], 16)
  }
}

function creature(b, c, s, side) {
  const { id, color } = c
  const frog = id === 'frog'
  const gold = new T.Color(color),
    darkTip = new T.Color(0x91603a),
    tint = new T.Color()
  link(
    b,
    side,
    false,
    color,
    soft,
    frog
      ? [
          [-0.054, 0.095],
          [0.035, 0.18, 0.185],
          [0.167, 0.192, 0.217],
          [0.304, 0.183, 0.198],
          [0.415, 0.152, 0.163],
          [0.495, 0.133, 0.134, 0.01],
          [0.621, 0.114, 0.116, 0.018],
          [0.734, 0.091, 0.088, 0.01],
          [0.822, 0.077, 0.074],
          [0.876, 0.062, 0.061],
        ]
      : [
          [0.006, 0.08],
          [0.145, 0.116],
          [0.345, 0.13],
          [0.474, 0.132, 0.137],
          [0.609, 0.14, 0.149],
          [0.707, 0.153, 0.159],
          [0.807, 0.142, 0.146],
          [0.872, 0.113, 0.114],
          [0.896, 0.081, 0.081],
        ],
    (p) => {
      if (frog) b.paint(tint.copy(gold).lerp(darkTip, smoothstep(-p.y, 0.689, 0.883) * 0.69), soft)
      return 0.7 + 0.3 * smoothstep(-p.y, 0.36, 0.566)
    },
    32,
  )
  b.bone('boot' + side)
  bareFoot(b, c, s)
  link(
    b,
    side,
    true,
    color,
    soft,
    frog
      ? [
          [-0.112, 0.014],
          [-0.078, 0.082],
          [-0.027, 0.122],
          [0.058, 0.141],
          [0.152, 0.143],
          [0.248, 0.133],
          [0.315, 0.138, 0.134],
          [0.38, 0.133],
          [0.476, 0.108],
          [0.55, 0.083],
          [0.595, 0.067],
        ]
      : [
          [-0.057, 0.066],
          [0.041, 0.146],
          [0.158, 0.143],
          [0.262, 0.127],
          [0.314, 0.128],
          [0.382, 0.124],
          [0.462, 0.11],
          [0.54, 0.104],
          [0.6, 0.089],
        ],
    (p) => {
      if (frog) b.paint(tint.copy(gold).lerp(darkTip, smoothstep(-p.y, 0.458, 0.591)), soft)
      return 0.94 + 0.06 * smoothstep(-p.y, 0.01, 0.18)
    },
    32,
  )
  paw(b, c, s, side)
}

function hand(b, s, side, glove) {
  b.bone('palm' + side)
  oval(b, glove, soft, [0, 0.005, 0.084], [0.042, 0.038, 0.065], [], 20)
  sculpt(
    b,
    glove,
    soft,
    [
      [-0.036, 0.021, 0.031, 0.028],
      [-0.025, 0.047, 0.059, 0.018],
      [-0.004, 0.058, 0.07, 0.023],
      [0.022, 0.055, 0.066, 0.024],
      [0.034, 0.043, 0.046, 0.017],
      [0.039, 0.012, 0.017, 0.009],
    ],
    { count: 18, steps: 2 },
  )
  oval(b, glove, soft, [-s * 0.045, -0.012, 0.032], [0.024, 0.026, 0.052], [-0.28, s * 0.52, 0], 16)
  oval(b, glove, soft, [-s * 0.064, -0.028, -0.007], [0.015, 0.018, 0.034], [-0.53, -s * 0.14, 0], 14)
  if (!b.medium) {
    oval(b, glove, soft, [0, -0.004, -0.039], [0.051, 0.036, 0.047], [], 10)
    return
  }
  for (let i = 0; i < 4; i++) {
    const x = s * (i - 1.5) * 0.024
    const r = 0.014 - i * 0.0006
    b.bone('knuckles' + side)
    oval(b, glove, soft, [x, 0, -0.014], [r, r * 1.06, 0.034], [0, 0, 0], 14)
    b.bone('tips' + side)
    oval(b, glove, soft, [x, 0, -0.014 + i * 0.002], [r * 0.96, r * 1.027, 0.028 - i * 0.001], [], 14)
  }
}

function shoe(b, { color, base, trim }) {
  const sole = -0.041,
    ankle = 0.059
  sculpt(
    b,
    0x171c31,
    rubber,
    [
      [-0.083, 0.079, 0.136, -0.052],
      [-0.078, 0.086, 0.146, -0.052],
      [-0.06, 0.087, 0.149, -0.052],
      [-0.052, 0.085, 0.145, -0.052],
    ],
    { count: 26, steps: 1, exponent: 0.67 },
  )
  sculpt(
    b,
    color,
    soft,
    [
      [-0.056, 0.086, 0.145, -0.052],
      [-0.021, 0.087, 0.143, -0.052],
      [0.007, 0.083, 0.128, -0.046],
      [0.042, 0.078, 0.101, -0.024],
      [0.072, 0.075, 0.08, -0.004],
      [0.092, 0.073, 0.071],
      [0.112, 0.06, 0.06],
      [0.136, 0.026, 0.025],
    ],
    {
      exponent: 0.757,
      count: 28,
      seams: [sole, ankle],
      shape(p) {
        b.paint(p.y < sole ? trim : p.y > ankle ? base : color, soft)
      },
    },
  )
}

function clothed(b, kit, s, side) {
  const { id, color, base, trim } = kit
  const heavy = id === 'mj',
    hood = id === 'rdj'
  link(
    b,
    side,
    false,
    base,
    soft,
    heavy
      ? [
          [-0.102, 0.116],
          [0.021, 0.152, 0.158],
          [0.139, 0.159, 0.179],
          [0.254, 0.14, 0.157],
          [0.348, 0.124, 0.126],
          [0.418, 0.105, 0.116],
          [0.458, 0.104, 0.109],
          [0.54, 0.105, 0.116, 0.016],
          [0.624, 0.096, 0.104, 0.018],
          [0.728, 0.08, 0.084],
          [0.776, 0.083, 0.081],
          [0.802, 0.071, 0.076],
          [0.837, 0.061, 0.063],
        ]
      : [
          [-0.07, 0.091],
          [0.017, 0.119, 0.122],
          [0.106, 0.13, 0.138],
          [0.209, 0.118, 0.134],
          [0.306, 0.107, 0.119],
          [0.363, 0.097, 0.109],
          [0.419, 0.092, 0.101, -0.009],
          [0.461, 0.097, 0.093],
          [0.546, 0.102, 0.111, 0.013],
          [0.63, 0.097, 0.108, 0.012],
          [0.702, 0.09, 0.092],
          [0.746, 0.095, 0.095],
          [0.773, 0.086, 0.086],
          [0.794, 0.093, 0.091],
          [0.803, 0.07, 0.072],
        ],
    (p, a) => {
      const t = -p.y
      const fold =
        Math.sin(107 * t + 2.3 * Math.sin(a)) *
        0.0036 *
        (smoothstep(t, 0.283, 0.404) + smoothstep(t, 0.644, 0.68))
      p.z += fold * Math.cos(a)
      p.x += fold * Math.sin(a)
      return 0.74 + 0.21 * smoothstep(t, 0.069, 0.282) + fold * 3
    },
    32,
  )
  b.bone('boot' + side)
  shoe(b, kit)
  if (hood) {
    const cuff = -0.53,
      border = -0.5
    link(
      b,
      side,
      true,
      color,
      soft,
      [
        [-0.078, 0.016],
        [-0.029, 0.081],
        [0.014, 0.118],
        [0.143, 0.139],
        [0.253, 0.114],
        [0.321, 0.092],
        [0.415, 0.085],
        [0.504, 0.098],
        [0.539, 0.099],
        [0.573, 0.094],
      ],
      (p, a) => {
        b.paint(p.y > border ? color : p.y > cuff ? trim : base, soft)
        const fold = 0.004 * Math.sin(8 * a - 12 * p.y) + 0.008 * Math.sin(5 * a + 8 * p.y)
        p.x += Math.sin(a) * fold
        p.z += Math.cos(a) * fold
        return 0.83 + fold * 9
      },
      32,
      [cuff, border],
    )
  } else if (heavy) {
    const cuff = -0.516,
      stripe = -0.177,
      shoulder = -0.147
    link(
      b,
      side,
      true,
      color,
      soft,
      [
        [-0.086, 0.014],
        [-0.053, 0.052],
        [-0.022, 0.08],
        [0.058, 0.102],
        [0.139, 0.101],
        [0.24, 0.09],
        [0.308, 0.077],
        [0.379, 0.08],
        [0.481, 0.066],
        [0.549, 0.058],
        [0.565, 0.048],
      ],
      (p, a) => {
        b.paint(p.y > shoulder || p.y < cuff ? color : p.y > stripe ? trim : base, soft)
        const fold = 0.006 * Math.sin(129 * p.y + 2 * Math.sin(a)) * smoothstep(-p.y, 0.159, 0.285)
        p.z += Math.cos(a) * fold
        p.x += Math.sin(a) * fold
        return 0.93 + fold * 8
      },
      32,
      [cuff, stripe, shoulder],
    )
    b.bone('sleeve' + side)
    b.loft(color, nylon, [
      [-0.578, 0.049, 0.05],
      [-0.555, 0.054, 0.056],
      [-0.544, 0.058, 0.059],
    ])
  } else {
    link(
      b,
      side,
      true,
      0x573986,
      soft,
      [
        [-0.076, 0.049],
        [-0.037, 0.109, 0.097],
        [0.036, 0.12, 0.135],
        [0.129, 0.096, 0.108],
        [0.211, 0.095, 0.12, -0.013],
        [0.262, 0.081, 0.09],
        [0.313, 0.071, 0.08, 0.001],
        [0.375, 0.086, 0.089, 0.004],
        [0.429, 0.079, 0.078],
        [0.499, 0.057, 0.063],
        [0.581, 0.044, 0.049],
      ],
      (p, a) => {
        const bulge = 0.008 * Math.cos(3 * a + 12 * p.y) * Math.sin((Math.PI * -p.y) / 0.31)
        p.x += bulge * Math.sin(a)
        p.z += bulge * Math.cos(a)
        return 0.77 + 0.23 * smoothstep(-p.y, 0.119, 0.197)
      },
    )
    b.bone('arm' + side)
    const cuff = -0.145
    sculpt(
      b,
      color,
      soft,
      [
        [-0.165, 0.106, 0.13],
        [-0.148, 0.112, 0.135],
        [-0.113, 0.115, 0.129],
        [-0.044, 0.131, 0.142],
        [0.034, 0.125, 0.128],
        [0.082, 0.069, 0.085],
        [0.096, 0.01, 0.012],
      ],
      {
        seams: [cuff],
        shape(p) {
          b.paint(p.y < cuff ? trim : color, soft)
        },
      },
    )
  }
  hand(b, s, side, heavy ? color : base)
}

export function makeLimbs(b, c, s) {
  const side = s < 0 ? 'L' : 'R'
  if (c.id === 'dragon' || c.id === 'frog') creature(b, c, s, side)
  else clothed(b, c, s, side)
}

import * as T from 'three'
import { surfaces } from './runner-finish.js'
import { characterById } from './characters.js'
import { mascot } from './mascots.js'

// The classic suit uses rigid pieces. The sculpted outfits share joint
// frames across each pair of limb segments for continuous elbows and knees.
export const limb = ['thigh', 'shin', 'boot', 'arm', 'sleeve', 'palm', 'knuckles', 'tips']
export const joints = [
  'hips',
  'chest',
  'helmet',
  ...['L', 'R'].flatMap((side) => limb.map((n) => n + side)),
  'belly',
]
export const upperLeg = 0.43,
  upperArm = 0.31
const { twill, nylon, rubber, soft, plate, metal, light, visor, number } = surfaces
const black = 0x111823,
  ink = 0x202b35,
  grey = 0x41505b,
  web = 0x344557,
  bronze = 0xcb974d,
  edge = 0x8b9da6,
  chrome = 0xd0d8d7,
  ice = 0x6be5ee,
  coat = 'coat',
  trim = 'trim'
const { sin, cos, PI, abs } = Math
const sides = [-1, 1]
const yAxis = new T.Vector3(0, 1, 0)
const v = new T.Vector3()
const rotation = new T.Quaternion()
const spin = new T.Euler()
const rgb = new T.Color()
const cube = new T.BoxGeometry()
const unit = new T.SphereGeometry(1, 12, 8)
const coarse = new T.SphereGeometry(1, 8, 5)
const rounded = (u, exponent) => Math.sign(u) * Math.pow(abs(u), exponent)

class Tailor {
  xyz = []
  colors = []
  finish = []
  skin = []
  weights = []
  index = []
  constructor(lod) {
    this.fine = lod === 0
    this.medium = lod < 2
    this.segments = [18, 10, 7][lod]
  }
  bone(key) {
    this.channel = joints.indexOf(key)
  }
  paint(c, props) {
    rgb.set(typeof c === 'string' ? 0xffffff : c)
    this.dye = c === coat ? 128 : c === trim ? 255 : 0
    this.roughness = Math.round(props[0] * 255)
    this.metalness = Math.round(props[1] * 255)
    this.surface = props[2]
  }
  vertex(x, y, z, shade = 1) {
    this.xyz.push(x, y, z)
    const factor = T.MathUtils.clamp(shade, 0, 1) * 65535
    this.colors.push(Math.round(rgb.r * factor), Math.round(rgb.g * factor), Math.round(rgb.b * factor))
    this.finish.push(this.roughness, this.metalness, this.surface, this.dye)
    this.skin.push(this.channel, 0, 0, 0)
    this.weights.push(255, 0, 0, 0)
  }
  // Add a second influence to the last vertex. Keep the dominant joint
  // first so the same geometry can be masked for riders and passengers.
  blend(other, weight) {
    const j = this.skin.length - 4
    const k = Math.round(255 * weight)
    if (!k) return
    const next = joints.indexOf(other)
    if (k >= 128) {
      if (k !== 255) this.skin[j + 1] = this.channel
      this.skin[j] = next
    } else this.skin[j + 1] = next
    this.weights[j] = Math.max(k, 255 - k)
    this.weights[j + 1] = 255 - this.weights[j]
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('color', new T.Uint16BufferAttribute(this.colors, 3, true))
    g.setAttribute('finish', new T.Uint8BufferAttribute(this.finish, 4, true))
    g.setAttribute('skinIndex', new T.Uint8BufferAttribute(this.skin, 4))
    g.setAttribute('skinWeight', new T.Uint8BufferAttribute(this.weights, 4, true))
    g.setIndex(this.index)
    g.computeVertexNormals()
    return g
  }
  shape(g, c, props, x, y, z, w, h, d, rx, ry, rz) {
    const first = this.xyz.length / 3
    const attr = g.attributes.position
    this.paint(c, props)
    rotation.setFromEuler(spin.set(rx, ry, rz))
    for (let i = 0; i < attr.count; i++) {
      v.set(w * attr.getX(i), h * attr.getY(i), d * attr.getZ(i)).applyQuaternion(rotation)
      this.vertex(x + v.x, y + v.y, z + v.z)
    }
    for (const i of g.index.array) this.index.push(first + i)
  }
  box(c, props, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    this.shape(cube, c, props, x, y, z, w, h, d, rx, ry, rz)
  }
  oval(c, props, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    this.shape(this.fine ? unit : coarse, c, props, x, y, z, w, h, d, rx, ry, rz)
  }
  line(c, props, a, b, r, r2 = r, segments = 6) {
    v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const height = v.length()
    rotation.setFromUnitVectors(yAxis, v.normalize())
    this.loft(
      c,
      props,
      [
        [0, r, r],
        [height, r2, r2],
      ],
      1,
      segments,
      a,
      rotation,
    )
  }
  // Cross sections are [y,half width,half depth,x,z,tint]. Darkening the
  // recessed rows gives cloth folds their contact shadow even on low quality.
  loft(c, props, rows, e = 1, n = this.segments, center = null, q = null) {
    this.paint(c, props)
    const first = this.xyz.length / 3
    const count = rows.length
    const sewn = this.fine && !center && count >= 4 && props === twill
    const rim = (i, cap = false) => {
      const [y, w, d, x = 0, z = 0, k = 1] = rows[i]
      for (let j = 0; j < n; j++) {
        const a = (j * 2 * PI) / n
        v.set(x + rounded(sin(a), e) * w, y, z + rounded(cos(a), e) * d)
        // Break the regular rings on the woven undersuit. Keep the end
        // rows planar where the cuff, collar or boot seal meets the seam.
        if (sewn && i > 0 && i < count - 1) {
          const fold = 0.028 * sin(3 * a + 21 * y) * cos(5 * a - 14 * y)
          v.x += (v.x - x) * fold
          v.z += (v.z - z) * fold
          v.y += 0.005 * sin(2 * a + 42 * y)
        }
        if (q) v.applyQuaternion(q)
        if (center) v.set(v.x + center[0], v.y + center[1], v.z + center[2])
        this.vertex(v.x, v.y, v.z, cap && i === 0 ? k * 0.74 : k)
      }
    }
    for (let i = 0; i < count; i++) {
      rim(i)
      if (i)
        for (let j = 0; j < n; j++) {
          const a = first + (i - 1) * n + j,
            b = j + 1 === n ? a - n + 1 : a + 1
          this.index.push(a, b, a + n, b, b + n, a + n)
        }
    }
    rim(0, true)
    rim(count - 1, true)
    const lo = first + count * n,
      hi = lo + n
    for (let j = 1; j < n - 1; j++) this.index.push(lo, lo + j + 1, lo + j, hi, hi + j, hi + j + 1)
  }
  // A separate cap on each axis keeps the edges of soft cases rounded.
  pad(c, props, x, y, z, w, h, d) {
    const dy = Math.min(0.013, h * 0.17)
    this.loft(
      c,
      props,
      [
        [-h / 2, w * 0.45, d * 0.427, 0, 0, 0.65],
        [-h / 2 + dy, w * 0.5, d * 0.5],
        [h / 2 - dy, w * 0.5, d * 0.5],
        [h / 2, w * 0.438, d * 0.422],
      ],
      0.4,
      this.fine ? 14 : 8,
      [x, y, z],
    )
  }
}

function jacket(b) {
  b.bone('chest')
  b.loft(ink, twill, [
    [0.025, 0.14, 0.098],
    [0.12, 0.15, 0.11, 0, 0, 0.67],
    [0.165, 0.15, 0.113],
    [0.216, 0.145, 0.098, 0, 0, 0.78],
    [0.314, 0.17, 0.11],
    [0.43, 0.194, 0.124, 0, -0.01],
    [0.486, 0.205, 0.106],
    [0.527, 0.154, 0.092],
    [0.565, 0.081, 0.069],
  ])
  b.loft(
    coat,
    nylon,
    [
      [0.202, 0.147, 0.112, 0, 0, 0.67],
      [0.217, 0.154, 0.12],
      [0.24, 0.152, 0.117],
      [0.355, 0.187, 0.129, 0, -0.014],
      [0.413, 0.195, 0.134, 0, -0.017],
      [0.485, 0.202, 0.11, 0, -0.015],
      [0.508, 0.163, 0.104, 0, -0.009],
      [0.544, 0.089, 0.084],
    ],
    0.79,
  )
  b.loft(
    black,
    rubber,
    [
      [0.528, 0.102, 0.1],
      [0.583, 0.096, 0.092],
      [0.66, 0.075, 0.073],
    ],
    0.87,
  )
  b.loft(
    ink,
    twill,
    [
      [0.529, 0.116, 0.106],
      [0.565, 0.115, 0.1],
      [0.581, 0.107, 0.096],
      [0.597, 0.105, 0.094],
    ],
    0.87,
  )
  b.loft(
    trim,
    nylon,
    [
      [0.577, 0.113, 0.099],
      [0.586, 0.112, 0.098],
    ],
    0.88,
  )
  if (b.fine) {
    b.loft(
      grey,
      twill,
      [
        [0.596, 0.106, 0.093],
        [0.6, 0.105, 0.092],
      ],
      0.87,
    )
    for (const h of [0.553, 0.562])
      b.loft(
        black,
        twill,
        [
          [h, 0.118, 0.103],
          [h + 0.003, 0.117, 0.102],
        ],
        0.87,
      )
  }
  // Channeled support panels and the spine of the hard-shell daypack.
  b.pad(black, twill, 0, 0.323, 0.166, 0.306, 0.422, 0.158)
  b.pad(coat, plate, 0, 0.352, 0.229, 0.268, 0.355, 0.064)
  b.pad(ink, plate, 0, 0.346, 0.26, 0.216, 0.314, 0.069)
  b.box(black, rubber, 0, 0.372, 0.294, 0.153, 0.14, 0.012)
  b.box(0x1f303c, number, 0, 0.378, 0.302, 0.121, 0.097, 0.008)
  b.box(ice, light, 0, 0.304, 0.301, 0.098, 0.007, 0.004)
  for (const s of sides) {
    b.loft(
      ink,
      nylon,
      [
        [0.241, 0.026, 0.011, 0.105 * s, -0.1],
        [0.318, 0.025, 0.017, 0.117 * s, -0.13],
        [0.391, 0.025, 0.017, 0.131 * s, -0.137],
        [0.438, 0.027, 0.017, 0.14 * s, -0.125],
        [0.502, 0.03, 0.018, 0.143 * s, -0.092],
        [0.536, 0.031, 0.087, 0.13 * s, -0.014],
        [0.548, 0.025, 0.069, 0.126 * s, -0.003],
      ],
      0.48,
      b.medium ? 10 : 6,
    )
    b.box(trim, nylon, 0.139 * s, 0.441, -0.141, 0.033, 0.041, 0.007, 0.41, 0.06 * s, -0.124 * s)
    b.box(ink, plate, 0.07 * s, 0.297, -0.139, 0.118, 0.043, 0.031, 0, -0.15 * s, 0.184 * s)
    if (!b.medium) continue
    b.box(edge, metal, 0.125 * s, 0.364, -0.153, 0.061, 0.041, 0.016, 0, -0.16 * s, -0.19 * s)
    b.box(black, nylon, 0.125 * s, 0.364, -0.163, 0.043, 0.023, 0.009, 0, -0.16 * s, -0.19 * s)
    b.box(trim, nylon, 0.083 * s, 0.205, -0.097, 0.127, 0.032, 0.02, -0.28, -0.3 * s, 0.11 * s)
    b.pad(grey, nylon, 0.136 * s, 0.284, 0.159, 0.093, 0.227, 0.119)
    for (const y of [0.24, 0.332]) {
      b.box(black, rubber, 0.143 * s, y, 0.216, 0.072, 0.035, 0.026)
      b.box(trim, nylon, 0.144 * s, y, 0.23, 0.062, 0.013, 0.008)
    }
    b.box(black, rubber, 0.082 * s, 0.343, 0.29, 0.023, 0.223, 0.014)
    b.box(trim, nylon, 0.082 * s, 0.35, 0.299, 0.015, 0.203, 0.006)
    b.box(edge, metal, 0.082 * s, 0.276, 0.302, 0.032, 0.038, 0.012)
    b.box(ink, nylon, 0.082 * s, 0.276, 0.309, 0.018, 0.022, 0.006)
    b.box(trim, plate, 0.02 * s, 0.47, 0.29, 0.046, 0.014, 0.01, 0, 0, -0.5 * s)
    if (!b.fine) continue
    // Braided carry loop and adjustable shoulder pads.
    for (const [from, to] of [
      [
        [0.146 * s, 0.368, 0.213],
        [0.16 * s, 0.437, 0.221],
      ],
      [
        [0.16 * s, 0.437, 0.221],
        [0.116 * s, 0.516, 0.107],
      ],
      [
        [0.116 * s, 0.516, 0.107],
        [0.119 * s, 0.54, -0.053],
      ],
    ])
      b.line(black, twill, from, to, 0.008)
    b.pad(grey, nylon, 0.161 * s, 0.351, 0.031, 0.057, 0.145, 0.14)
    for (const h of [0.384, 0.308]) b.box(black, rubber, 0.172 * s, h, 0.036, 0.056, 0.031, 0.137)
    b.pad(black, rubber, 0.142 * s, 0.397, 0.205, 0.062, 0.048, 0.044)
    b.box(chrome, metal, 0.142 * s, 0.399, 0.229, 0.046, 0.009, 0.006)
    for (const y of [0.33, 0.421]) b.line(chrome, metal, [s * 0.049, y, 0.304], [s * 0.049, y, 0.309], 0.004)
    for (let j = 0; j < 9; j++) {
      const y = 0.296 + j * 0.012
      b.box(edge, nylon, 0.079 * s, y, 0.302, 0.0015, 0.006, 0.002)
    }
    for (let j = 0; j < 7; j++) {
      const x = (0.111 + (j - 3) * 0.002) * s,
        y = 0.333 + j * 0.012
      b.box(0x859096, twill, x, y, -0.155, 0.003, 0.005, 0.003, -0.13, -s * 0.1, -s * 0.14)
    }
    b.line(grey, twill, [s * 0.061, 0.503, -0.116], [s * 0.098, 0.47, -0.125], 0.0026)
    b.line(grey, twill, [s * 0.098, 0.47, -0.125], [s * 0.139, 0.46, -0.113], 0.0026)
    b.line(black, twill, [s * 0.008, 0.45, -0.142], [s * 0.008, 0.49, -0.126], 0.004)
    b.line(black, twill, [s * 0.008, 0.49, -0.126], [s * 0.008, 0.536, -0.092], 0.004)
    b.box(ink, nylon, s * 0.065, 0.375, -0.145, 0.061, 0.018, 0.009, 0.05, -s * 0.22, 0.42 * s)
    b.box(
      s > 0 ? trim : edge,
      nylon,
      s * 0.066,
      0.377,
      -0.151,
      0.049,
      0.009,
      0.006,
      0.05,
      -s * 0.22,
      0.42 * s,
    )
    b.box(black, twill, s * 0.171, 0.275, 0.201, 0.013, 0.179, 0.041, -0.05)
    for (let k = 0; k < 3; k++)
      b.box(edge, nylon, s * 0.172, 0.295 + k * 0.015, 0.204, 0.014, 0.005, 0.022, -0.05)
    b.line(trim, nylon, [0.156 * s, 0.399, 0.218], [0.146 * s, 0.375, 0.232], 0.003)
    b.line(trim, nylon, [0.156 * s, 0.399, 0.218], [0.168 * s, 0.377, 0.233], 0.003)
    b.line(trim, nylon, [0.146 * s, 0.375, 0.232], [0.168 * s, 0.377, 0.233], 0.003)
  }
  if (!b.medium) return
  b.loft(
    ink,
    nylon,
    [
      [0.287, 0.009, 0.005, 0, -0.134],
      [0.375, 0.009, 0.005, 0, -0.152],
      [0.413, 0.009, 0.005, 0, -0.154],
      [0.46, 0.009, 0.005, 0, -0.14],
    ],
    0.47,
    8,
  )
  b.box(trim, nylon, 0, 0.426, -0.16, 0.017, 0.039, 0.009, 0.24)
  b.box(black, nylon, 0, 0.298, -0.16, 0.129, 0.038, 0.016)
  b.box(edge, metal, -0.007, 0.296, -0.171, 0.044, 0.032, 0.012)
  b.box(ink, nylon, -0.007, 0.296, -0.178, 0.029, 0.021, 0.004)
  b.box(grey, metal, 0, 0.471, 0.277, 0.137, 0.033, 0.014)
  for (let i = 0; i < 4; i++) {
    b.box(black, rubber, 0, 0.219 + i * 0.014, 0.296, 0.11, 0.009, 0.005)
    if (i < 3) b.box(grey, nylon, 0, 0.132 + i * 0.022, -0.108, 0.182, 0.013, 0.018)
  }
  if (b.fine) {
    for (let j = 0; j < 3; j++) {
      const y = 0.227 + j * 0.012
      b.box(ice, light, 0, y, 0.299, 0.08 - j * 0.017, 0.002, 0.003)
    }
    b.line(ink, rubber, [-0.067, 0.503, 0.187], [-0.055, 0.552, 0.175], 0.012)
    b.line(ink, rubber, [0.067, 0.503, 0.187], [0.055, 0.552, 0.175], 0.012)
    b.line(grey, nylon, [-0.055, 0.552, 0.175], [0.055, 0.552, 0.175], 0.013)
    for (let j = 0; j < 8; j++) {
      b.box(edge, nylon, 0, 0.333 + 0.01 * j, -0.15 - 0.002 * Math.min(j, 5), 0.008, 0.003, 0.004)
    }
  }
}

function hips(b) {
  b.bone('hips')
  b.loft(web, twill, [
    [-0.091, 0.118, 0.098],
    [-0.043, 0.164, 0.129],
    [0.031, 0.17, 0.126],
    [0.119, 0.143, 0.098, 0, 0, 0.54],
  ])
  b.loft(
    black,
    nylon,
    [
      [0.053, 0.172, 0.126],
      [0.077, 0.175, 0.13],
      [0.116, 0.162, 0.118],
    ],
    0.73,
  )
  b.box(edge, metal, 0, 0.088, -0.131, 0.089, 0.05, 0.018)
  b.box(black, plate, 0, 0.087, -0.141, 0.06, 0.032, 0.009)
  if (!b.medium) return
  for (const s of sides) {
    b.pad(ink, nylon, s * 0.163, 0.056, 0.016, 0.076, 0.105, 0.11)
    b.box(trim, nylon, s * 0.185, 0.071, 0.014, 0.042, 0.017, 0.103)
    b.box(ink, nylon, s * 0.117, 0.078, -0.09, 0.029, 0.094, 0.042, 0, -0.43 * s, 0)
    b.box(ink, twill, s * 0.102, 0.082, 0.112, 0.025, 0.096, 0.042, 0, 0.43 * s, 0)
    b.pad(grey, rubber, s * 0.048, 0.08, 0.128, 0.074, 0.054, 0.03)
    if (b.fine) {
      b.line(ink, twill, [s * 0.157, 0.018, 0.042], [s * 0.09, -0.013, 0.117], 0.004)
      b.line(ink, twill, [s * 0.09, -0.013, 0.117], [0, -0.03, 0.131], 0.004)
      b.box(ink, nylon, s * 0.048, 0.089, 0.142, 0.065, 0.014, 0.005)
      b.box(chrome, metal, s * 0.043, 0.089, 0.146, 0.009, 0.009, 0.003)
      b.box(grey, nylon, s * 0.179, 0.042, 0.066, 0.026, 0.028, 0.017)
    }
  }
  if (b.fine) {
    b.box(ice, light, 0, 0.088, -0.147, 0.034, 0.005, 0.003)
    for (const s of sides) {
      b.line(bronze, metal, [0.105 * s, 0.108, -0.119], [0.105 * s, 0.134, -0.139], 0.003)
      b.line(bronze, metal, [0.12 * s, 0.108, -0.1], [0.12 * s, 0.134, -0.12], 0.003)
      b.line(bronze, metal, [0.105 * s, 0.134, -0.139], [0.12 * s, 0.134, -0.12], 0.003)
    }
  }
}

function helmet(b) {
  b.bone('helmet')
  // A single curved, polarised face that tucks behind the two pivots.
  b.loft(
    black,
    rubber,
    [
      [-0.142, 0.076, 0.09],
      [-0.128, 0.098, 0.114],
      [-0.059, 0.123, 0.14],
      [0.032, 0.131, 0.145],
      [0.094, 0.108, 0.119],
      [0.134, 0.066, 0.065],
    ],
    0.84,
  )
  b.loft(
    coat,
    plate,
    [
      [-0.087, 0.106, 0.098, 0, 0.057, 0.54],
      [0.005, 0.133, 0.123, 0, 0.048],
      [0.064, 0.135, 0.156, 0, -0.005],
      [0.094, 0.127, 0.15, 0, -0.011],
      [0.134, 0.091, 0.109],
      [0.155, 0.047, 0.062],
      [0.158, 0.014, 0.027],
    ],
    0.88,
  )
  const n = b.fine ? 32 : b.medium ? 18 : 10,
    m = b.fine ? 12 : b.medium ? 6 : 3
  const at = (u, v, r = 0) => {
    const a = (u - 0.5) * 2.92
    const curve = sin(v * PI)
    const flank = sin(a) ** 2
    return [
      (0.132 + 0.007 * curve + r) * sin(a),
      T.MathUtils.lerp(-0.09 + 0.064 * flank, 0.078 - 0.047 * flank, v) - 0.002 * cos(a * 4),
      -(0.154 + 0.019 * curve + r) * cos(a) - 0.022,
    ]
  }
  const start = b.xyz.length / 3
  b.paint(0x91ebec, visor)
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= n; i++) {
      b.vertex(...at(i / n, j / m))
      if (i < n && j < m) {
        const k = start + j * (n + 1) + i
        b.index.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2)
      }
    }
  b.loft(
    coat,
    plate,
    [
      [-0.137, 0.052, 0.04],
      [-0.118, 0.089, 0.051],
      [-0.087, 0.067, 0.045],
    ],
    0.59,
    b.segments,
    [0, 0, -0.105],
  )
  b.box(black, rubber, 0, -0.112, -0.156, 0.084, 0.023, 0.01)
  if (!b.medium) return
  b.pad(ink, rubber, 0, 0.017, 0.157, 0.127, 0.079, 0.038)
  b.box(black, rubber, 0, 0.024, 0.176, 0.089, 0.024, 0.008)
  b.box(ice, light, 0, 0.023, 0.181, 0.067, 0.0055, 0.003)
  for (const s of sides) {
    b.line(black, rubber, [0.107 * s, -0.018, 0.007], [0.135 * s, -0.018, 0.007], 0.068, 0.062, b.segments)
    b.line(edge, metal, [0.134 * s, -0.018, 0.007], [0.145 * s, -0.018, 0.007], 0.055, 0.046, b.segments)
    b.line(ink, plate, [0.145 * s, -0.018, 0.007], [0.15 * s, -0.018, 0.007], 0.043, 0.038, b.segments)
    b.box(trim, nylon, 0.152 * s, -0.019, 0.006, 0.006, 0.011, 0.062, 0.72)
    b.box(coat, plate, s * 0.105, -0.079, -0.066, 0.034, 0.041, 0.144, -0.37, s * 0.43, 0)
    b.box(trim, plate, s * 0.097, -0.075, -0.093, 0.034, 0.011, 0.083, -0.37, s * 0.43, 0)
    b.box(web, rubber, s * 0.065, 0.136, -0.03, 0.029, 0.016, 0.086, -0.17, 0, -s * 0.42)
    b.line(ink, nylon, [s * 0.098, -0.061, 0.078], [s * 0.056, -0.115, 0.116], 0.014, 0.009)
    if (b.fine) {
      for (let j = 0; j < 3; j++) {
        const d = s * (0.042 + j * 0.007)
        b.box(black, nylon, d, 0.147 - 0.003 * j, -0.038, 0.004, 0.007, 0.076, -0.24, 0, -s * 0.33)
      }
      b.line(chrome, metal, [s * 0.05, 0.019, 0.174], [s * 0.05, 0.019, 0.183], 0.004)
      b.line(web, rubber, [s * 0.075, 0.12, -0.086], [s * 0.093, 0.09, -0.104], 0.004)
      b.line(web, rubber, [s * 0.093, 0.09, -0.104], [s * 0.115, 0.066, -0.083], 0.004)
      b.line(trim, plate, [s * 0.021, 0.153, 0.015], [s * 0.021, 0.109, 0.119], 0.006)
      b.line(trim, plate, [s * 0.021, 0.109, 0.119], [s * 0.021, 0.063, 0.152], 0.006)
      b.line(ink, rubber, [s * 0.067, 0.081, 0.126], [s * 0.076, 0.048, 0.151], 0.009, 0.006)
      for (let j = 0; j < 6; j++) {
        const y = -0.019 + 0.029 * cos((j * PI) / 3),
          z = 0.007 + 0.029 * sin((j * PI) / 3)
        b.line(j === 0 ? ice : chrome, j === 0 ? light : metal, [s * 0.149, y, z], [s * 0.153, y, z], 0.0036)
      }
    }
  }
  if (b.fine) {
    for (const j of [0, 1])
      for (let i = 0; i < n; i++) {
        const a = at(i / n, j),
          c = at((i + 1) / n, j)
        b.line(black, soft, a, c, j ? 0.006 : 0.005)
        if (j > 0) b.line(trim, plate, at(i / n, 1.066), at((i + 1) / n, 1.066), 0.004)
      }
    for (let i = -3; i <= 3; i++)
      b.box(grey, rubber, i * 0.011, -0.112, -0.162, 0.004, 0.016, 0.003, -0.14, 0, 0.33)
  }
}

function legs(b, s, side) {
  b.bone('thigh' + side)
  b.loft(web, twill, [
    [-0.447, 0.064, 0.057, 0, -0.011],
    [-0.375, 0.07, 0.083, 0, -0.012],
    [-0.323, 0.079, 0.092, 0, -0.016, 0.8],
    [-0.269, 0.081, 0.099, 0, -0.017],
    [-0.126, 0.093, 0.117, 0, -0.006],
    [-0.071, 0.103, 0.116, 0, 0.006, 0.78],
    [-0.008, 0.097, 0.117, 0, 0.01],
    [0.065, 0.076, 0.09],
  ])
  b.oval(ink, soft, 0, -0.426, -0.002, 0.078, 0.085, 0.081)
  if (b.medium) {
    b.loft(
      ink,
      nylon,
      [
        [-0.302, 0.083, 0.105],
        [-0.188, 0.098, 0.121],
        [-0.119, 0.099, 0.122],
      ],
      0.72,
      12,
      [0, 0, -0.009],
    )
    b.loft(
      black,
      nylon,
      [
        [-0.237, 0.099, 0.119],
        [-0.202, 0.102, 0.128],
      ],
      0.7,
      12,
      [0, 0, -0.009],
    )
    b.pad(coat, plate, 0.09 * s, -0.205, 0, 0.042, 0.134, 0.123)
    b.box(trim, nylon, s * 0.113, -0.18, 0.003, 0.007, 0.023, 0.104)
    b.loft(
      black,
      rubber,
      [
        [-0.38, 0.075, 0.085],
        [-0.348, 0.085, 0.102],
      ],
      0.89,
      12,
      [0, 0, -0.014],
    )
    if (b.fine) {
      b.box(ink, rubber, s * 0.11, -0.228, 0.005, 0.013, 0.063, 0.085)
      b.box(grey, nylon, s * 0.115, -0.219, 0.005, 0.008, 0.031, 0.06)
      for (let j = 0; j < 3; j++)
        b.box(chrome, metal, s * 0.12, -0.213 - 0.006 * j, 0.003, 0.003, 0.0025, 0.034)
      b.line(ink, nylon, [s * 0.077, -0.277, -0.092], [s * 0.068, -0.324, -0.056], 0.009, 0.007)
      b.line(edge, metal, [s * 0.031, -0.273, 0.097], [s * 0.029, -0.347, 0.073], 0.003)
      b.loft(
        ink,
        twill,
        [
          [-0.343, 0.068, 0.084, 0, 0, 0.7],
          [-0.327, 0.082, 0.099],
          [-0.323, 0.079, 0.09],
        ],
        0.96,
        12,
        [0, 0, -0.013],
      )
    }
  }
  b.bone('shin' + side)
  b.loft(ink, twill, [
    [-0.44, 0.045, 0.055],
    [-0.345, 0.047, 0.057],
    [-0.272, 0.048, 0.059, 0, 0.008],
    [-0.183, 0.061, 0.077, 0, 0.013],
    [-0.129, 0.068, 0.081, 0, 0.014, 0.77],
    [-0.073, 0.062, 0.076],
    [0.009, 0.062, 0.057],
  ])
  b.loft(
    coat,
    plate,
    [
      [-0.099, 0.036, 0.011, 0, -0.081, 0.67],
      [-0.077, 0.053, 0.022, 0, -0.082],
      [-0.028, 0.07, 0.031, 0, -0.08],
      [0.025, 0.063, 0.027, 0, -0.078],
      [0.039, 0.048, 0.018, 0, -0.072],
    ],
    0.6,
    b.fine ? 14 : 8,
  )
  if (b.medium) {
    b.loft(
      web,
      nylon,
      [
        [-0.32, 0.052, 0.065, 0, 0.004],
        [-0.166, 0.067, 0.086, 0, 0.011],
        [-0.143, 0.064, 0.082, 0, 0.008],
      ],
      0.76,
      10,
    )
    b.loft(
      black,
      rubber,
      [
        [-0.111, 0.073, 0.088],
        [-0.078, 0.071, 0.084],
      ],
      0.75,
      12,
      [0, 0, 0.01],
    )
    b.loft(
      trim,
      nylon,
      [
        [-0.329, 0.058, 0.065],
        [-0.306, 0.061, 0.071],
      ],
      0.75,
      12,
      [0, 0, 0.002],
    )
    b.oval(black, rubber, 0, -0.024, -0.045, 0.079, 0.091, 0.049)
    b.box(ink, rubber, 0, -0.051, -0.108, 0.072, 0.028, 0.007, 0.13)
    b.box(trim, plate, 0, -0.05, -0.112, 0.047, 0.009, 0.005, 0.13)
    b.pad(0x4b6171, plate, 0, -0.206, -0.065, 0.086, 0.178, 0.031)
    b.box(coat, nylon, s * 0.064, -0.192, 0.006, 0.012, 0.134, 0.031, -0.13, 0, -s * 0.059)
    if (b.fine) {
      b.line(ice, light, [s * 0.035, -0.279, -0.078], [s * 0.038, -0.138, -0.078], 0.003)
      b.line(black, rubber, [s * 0.018, -0.293, 0.074], [s * 0.013, -0.149, 0.098], 0.006)
      for (let k = 0; k < 3; k++)
        b.box(grey, nylon, 0, -0.197 - 0.016 * k, 0.094 - 0.002 * k, 0.069, 0.006, 0.004, 0.13)
      for (const j of sides) {
        b.line(edge, metal, [j * 0.041, 0.006, -0.105], [j * 0.041, 0.006, -0.111], 0.004)
        b.line(grey, plate, [j * 0.043, -0.07, -0.101], [j * 0.057, -0.021, -0.103], 0.003)
      }
      for (let i = 0; i < 3; i++) b.box(grey, nylon, 0, -0.156 - i * 0.016, -0.082, 0.064, 0.005, 0.004)
      for (const j of [-1, 1])
        b.line(edge, metal, [j * 0.074, -0.025, -0.03], [j * 0.082, -0.025, -0.03], 0.009)
    }
  }

  b.bone('boot' + side)
  b.loft(
    black,
    rubber,
    [
      [-0.083, 0.059, 0.137],
      [-0.073, 0.068, 0.147],
      [-0.04, 0.068, 0.147],
    ],
    0.55,
    b.segments,
    [0, 0, -0.052],
  )
  b.loft(
    ink,
    nylon,
    [
      [-0.057, 0.066, 0.149],
      [-0.029, 0.064, 0.145],
      [-0.003, 0.062, 0.11, 0, 0.025],
      [0.028, 0.06, 0.08, 0, 0.044],
      [0.086, 0.057, 0.068, 0, 0.052],
    ],
    0.63,
    b.segments,
    [0, 0, -0.052],
  )
  if (!b.medium) return
  b.loft(
    edge,
    soft,
    [
      [-0.063, 0.068, 0.15],
      [-0.049, 0.069, 0.149],
    ],
    0.55,
    12,
    [0, 0, -0.052],
  )
  b.pad(web, nylon, 0, 0.005, 0.079, 0.084, 0.066, 0.03)
  b.loft(
    black,
    rubber,
    [
      [0.06, 0.064, 0.073],
      [0.082, 0.065, 0.071],
    ],
    0.79,
    12,
  )
  for (const j of sides) b.box(trim, plate, j * 0.018, 0.008, 0.095, 0.047, 0.011, 0.006, 0, 0, j * 0.54)
  if (!b.fine) return
  for (let i = 0; i < 5; i++) {
    const y = -0.013 + i * 0.01,
      z = -0.125 + i * 0.013
    for (const j of sides)
      b.line(
        i === 0 ? trim : edge,
        nylon,
        [j * 0.041, y, z - 0.01],
        [-j * 0.034, y + 0.013, z + 0.014],
        0.0032,
      )
  }
  for (let j = -3; j <= 3; j++) b.box(web, rubber, 0, -0.08, -0.047 + j * 0.033, 0.113, 0.006, 0.013)
  b.line(black, twill, [-0.014, 0.029, 0.075], [-0.011, 0.097, 0.074], 0.009)
  b.line(black, twill, [0.014, 0.029, 0.075], [0.011, 0.097, 0.074], 0.009)
  b.line(black, twill, [-0.011, 0.097, 0.074], [0.011, 0.097, 0.074], 0.009)
  for (const j of sides) b.line(coat, plate, [j * 0.064, -0.043, -0.15], [j * 0.064, 0.013, -0.045], 0.006)
}

function arms(b, s, side) {
  b.bone('arm' + side)
  b.loft(web, twill, [
    [-0.322, 0.055, 0.057],
    [-0.281, 0.065, 0.066],
    [-0.24, 0.063, 0.064, 0, 0.003, 0.59],
    [-0.194, 0.074, 0.084],
    [-0.115, 0.077, 0.087],
    [-0.042, 0.071, 0.083],
    [0.026, 0.067, 0.072],
  ])
  b.loft(
    coat,
    plate,
    [
      [-0.094, 0.083, 0.094, 0.005 * s, 0, 0.72],
      [-0.062, 0.09, 0.104, 0.011 * s],
      [-0.012, 0.095, 0.105, 0.011 * s],
      [0.025, 0.088, 0.099, 0.006 * s],
      [0.064, 0.063, 0.074, -0.004 * s],
      [0.074, 0.041, 0.059, -0.012 * s],
    ],
    0.83,
    b.fine ? 16 : 8,
  )
  if (b.medium) {
    b.loft(
      black,
      nylon,
      [
        [-0.125, 0.084, 0.095],
        [-0.078, 0.093, 0.106],
      ],
      0.87,
      12,
    )
    b.loft(
      trim,
      nylon,
      [
        [-0.112, 0.087, 0.098],
        [-0.093, 0.091, 0.106],
      ],
      0.84,
      12,
    )
    b.pad(grey, plate, s * 0.097, -0.026, 0, 0.023, 0.098, 0.097)
    b.box(trim, plate, s * 0.109, -0.02, 0.009, 0.008, 0.017, 0.069, 0.48)
    b.box(edge, metal, s * 0.109, -0.036, -0.004, 0.008, 0.006, 0.049, 0.48)
    b.loft(
      ink,
      nylon,
      [
        [-0.266, 0.069, 0.068],
        [-0.245, 0.072, 0.075],
      ],
      1,
      12,
    )
    if (b.fine) {
      b.pad(ink, nylon, s * 0.074, -0.18, 0.002, 0.027, 0.104, 0.126)
      b.line(grey, nylon, [s * 0.012, -0.07, 0.103], [s * 0.049, -0.01, 0.098], 0.0032)
      b.line(grey, nylon, [s * 0.049, -0.01, 0.098], [s * 0.069, 0.035, 0.064], 0.0032)
      b.box(black, rubber, s * 0.089, -0.167, 0.001, 0.005, 0.028, 0.113)
      b.line(edge, metal, [s * 0.076, -0.205, -0.044], [s * 0.09, -0.203, -0.044], 0.006, 0.005)
      b.line(trim, nylon, [s * 0.029, -0.13, -0.089], [s * 0.019, -0.239, -0.064], 0.004)
      b.line(chrome, nylon, [s * 0.058, -0.122, 0.066], [s * 0.046, -0.205, 0.071], 0.002)
      for (let i = 0; i < 3; i++) b.box(ice, light, s * 0.091, -0.194, 0.019 - i * 0.012, 0.003, 0.011, 0.007)
    }
  }
  b.bone('sleeve' + side)
  b.loft(ink, twill, [
    [-0.284, 0.044, 0.049],
    [-0.205, 0.048, 0.055, 0, 0.006],
    [-0.141, 0.061, 0.069, 0, 0.004],
    [-0.075, 0.068, 0.073],
    [0, 0.059, 0.057],
  ])
  b.oval(black, soft, 0, 0.002, 0.008, 0.07, 0.071, 0.074)
  b.loft(
    coat,
    plate,
    [
      [-0.209, 0.054, 0.058],
      [-0.17, 0.06, 0.065],
      [-0.086, 0.069, 0.076],
      [-0.062, 0.065, 0.076],
    ],
    0.76,
  )
  if (b.medium) {
    b.loft(
      trim,
      nylon,
      [
        [-0.116, 0.067, 0.076],
        [-0.096, 0.07, 0.077],
      ],
      0.72,
      12,
    )
    b.loft(
      black,
      rubber,
      [
        [-0.263, 0.051, 0.054],
        [-0.218, 0.056, 0.061],
      ],
      0.78,
      12,
    )
    b.pad(grey, plate, s * 0.046, -0.245, 0, 0.021, 0.061, 0.062)
    if (b.fine) {
      b.box(ice, light, s * 0.058, -0.242, 0, 0.004, 0.028, 0.046)
      b.line(black, nylon, [s * 0.058, -0.177, -0.027], [s * 0.062, -0.125, -0.034], 0.006, 0.006)
      for (let j = 0; j < 3; j++) b.box(web, nylon, 0, -0.135 - j * 0.014, 0.071, 0.061, 0.008, 0.006, 0.12)
    }
  }
  b.bone('palm' + side)
  // The origin is the centre of the grasp, not the wrist. It coincides
  // with the motorcycle handle and the flight control toggle.
  b.oval(black, rubber, 0, 0.007, 0.079, 0.048, 0.047, 0.045)
  b.loft(
    ink,
    soft,
    [
      [-0.009, 0.039, 0.033, 0, 0.051],
      [0.017, 0.05, 0.054, 0, 0.031],
      [0.045, 0.047, 0.055, 0, 0.031],
      [0.055, 0.044, 0.037, 0, 0.023],
    ],
    0.75,
    b.segments,
  )
  if (!b.fine) {
    b.oval(ink, rubber, 0, 0.001, -0.019, 0.047, 0.049, 0.034)
    return
  }
  b.pad(grey, plate, 0, 0.054, 0.027, 0.083, 0.011, 0.061)
  b.box(trim, nylon, 0, 0.061, 0.043, 0.064, 0.005, 0.008)
  b.line(ink, rubber, [-s * 0.027, 0.018, 0.056], [-s * 0.051, -0.011, 0.011], 0.021, 0.018)
  b.line(web, nylon, [-s * 0.051, -0.011, 0.011], [-s * 0.033, -0.034, -0.01], 0.018, 0.015)
  b.oval(black, rubber, -s * 0.034, -0.034, -0.01, 0.014, 0.014, 0.014)
  for (let i = 0; i < 4; i++) {
    const x = s * (i - 1.5) * 0.022,
      r = 0.0115 - 0.0007 * i
    b.bone('knuckles' + side)
    b.oval(grey, plate, x, 0.002, 0, r, 0.013, 0.014)
    b.line(ink, nylon, [x, 0, 0], [x, -0.028, -0.034], r, r * 0.93, 8)
    b.line(edge, metal, [x, -0.011, -0.016], [x, -0.008, -0.019], r * 0.74, r * 0.75)
    b.bone('tips' + side)
    b.oval(web, nylon, x, 0, 0, r * 0.98, r, r * 0.96)
    b.line(ink, soft, [x, 0, 0], [x, -0.036, 0.011], r, r * 0.92, 8)
    b.line(black, rubber, [x, -0.036, 0.011], [x, -0.041, 0.032 - i * 0.002], r * 0.93, r * 0.82, 8)
    b.oval(black, rubber, x, -0.041, 0.032 - i * 0.002, r * 0.82, r * 0.82, r * 0.82)
  }
}

const wardrobe = new Map()
export function suitGeometry(level, id) {
  const character = characterById(id)
  if (!wardrobe.has(character)) wardrobe.set(character, [])
  const kits = wardrobe.get(character)
  if (!kits[level]) {
    const b = new Tailor(level)
    if (character) mascot(b, character)
    else {
      hips(b)
      jacket(b)
      helmet(b)
      for (const s of sides) {
        const side = s < 0 ? 'L' : 'R'
        arms(b, s, side)
        legs(b, s, side)
      }
    }
    kits[level] = b.geometry()
    if (character) kits[level].userData.character = id
  }
  return kits[level]
}

// A player's slot can change hands without rebuilding its skeleton.
// Sculpted limbs extend from their upper joints in the bind pose. The
// head and torso share chest space. All other joints use their own origin.
export function wearSuit(mesh, geometry) {
  if (mesh.geometry === geometry) return
  const id = geometry.userData.character
  if (mesh.geometry.userData.character !== id) {
    const character = characterById(id)
    const inverses = mesh.skeleton.boneInverses
    for (let i = 0; i < joints.length; i++) {
      const m = inverses[i].identity()
      if (!character) continue
      const name = joints[i]
      if (name === 'helmet') m.makeTranslation(0, -character.head, 0)
      if (name.startsWith('sleeve')) m.makeTranslation(0, upperArm, 0)
      if (name.startsWith('shin')) m.makeTranslation(0, upperLeg, 0)
    }
  }
  mesh.geometry = geometry
}

// Split on whole triangles. A cut through an elbow can cross from one
// dominant joint to another, and a seated skeleton omits the lower legs.
export function suitParts(include) {
  const keep = joints.map(include)
  const cache = new WeakMap()
  return (source) => {
    if (cache.has(source)) return cache.get(source)
    const geometry = new T.BufferGeometry()
    for (const [key, attr] of Object.entries(source.attributes)) geometry.setAttribute(key, attr)
    const indices = []
    const { skinIndex, skinWeight } = source.attributes
    const visible = (i) => keep[skinIndex.getX(i)] && (!skinWeight.getY(i) || keep[skinIndex.getY(i)])
    const src = source.index.array
    for (let i = 0; i < src.length; i += 3)
      if (visible(src[i]) && visible(src[i + 1]) && visible(src[i + 2]))
        indices.push(src[i], src[i + 1], src[i + 2])
    geometry.setIndex(indices)
    geometry.userData = source.userData
    cache.set(source, geometry)
    return geometry
  }
}

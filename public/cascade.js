import * as T from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { canopy, leafLight } from './garden-canopy.js'
import { Block } from './architecture.js'
import { trimLights } from './terraces.js'
import { buildingLevel } from './terrain.js'
import { finishes } from './surfaces.js'
import { wings, cascadeSites } from './cascade-site.js'
import { cascadeWater } from './cascade-water.js'

const { sin, cos } = Math
const zinc = 0x85919b,
  rim = 0xc0c5c6,
  bronze = 0x705444,
  ink = 0x303e44
const lerp = (a, b, t) => a + (b - a) * t
const mix = ([x, z], [u, v], t) => [lerp(x, u, t), lerp(z, v, t)]
const at = ([x, z], y) => [x, y, z]
const stones = [0x978a78, 0xb29e85, 0x82776c, 0xa29786, 0x9e8870, 0x7b7971]

// Each half-vault ends on the same rising valley as its neighbour. Splitting
// the Y along these three valleys avoids a flat patch or intersecting roofs
// above the atrium, even though the wings have different widths and bearings.
function vaults(b, { ring, h }) {
  const n = ring.length
  const normals = ring.map(([x, z], i) => {
    const [a, c] = ring[(i + 1) % n],
      l = Math.hypot(a - x, c - z)
    return [(z - c) / l, (a - x) / l]
  })
  const corners = ring.map(([x, z], i) => {
    const [a, c] = normals[(i + n - 1) % n],
      [u, v] = normals[i]
    const k = 0.72 / (1 + a * u + c * v)
    return [x + (a + u) * k, z + (c + v) * k]
  })
  const hub = mix(mix(corners[1], corners[4], 0.5), corners[7], 1 / 3)
  const height = (u) => h + 0.22 + 2.43 * 4 * u * (1 - u)
  for (const i of [2, 5, 8]) {
    const j = (i + 1) % n,
      a = corners[i],
      c = corners[j]
    const l = corners[i - 1],
      r = corners[(i + 2) % n]
    const end = (u, dy = 0) => at(mix(a, c, u), height(u) + dy)
    const inner = (u, dy = 0) => at(mix(u <= 0.5 ? l : r, hub, 1 - Math.abs(2 * u - 1)), height(u) + dy)
    const pane = (u, y) => at(mix(ring[i], ring[j], u), y)
    const light = (u, dy) => {
      const [x, y, z] = end(u, dy)
      return [x + normals[i][0] * 0.024, y, z + normals[i][1] * 0.024]
    }
    const count = 48
    for (let s = 0; s < count; s++) {
      const u = s / count,
        v = (s + 1) / count
      b.quad('zinc', zinc, end(u), end(v), inner(v), inner(u), [24 * u, -2, 24 * v, -1])
      b.quad('zinc', rim, end(u), end(v), end(v, -0.24), end(u, -0.24))
      b.quad('zinc', ink, end(u, -0.24), end(v, -0.24), inner(v, -0.24), inner(u, -0.24))
      // Only the central cap protrudes enough to break the silhouette.
      if (s === count / 2) {
        const w = 0.004,
          y = 0.113
        b.quad('zinc', 0xaeb6bc, end(u - w), inner(u - w), inner(u, y), end(u, y))
        b.quad('zinc', 0x65737c, end(u + w), inner(u + w), inner(u, y), end(u, y))
      }
      // Recessed, bronze-framed fanlight behind the end overhang.
      const head = (u) => pane(u, height(u) - 0.16)
      b.quad('zinc', 0x394e5b, pane(u, h - 0.08), pane(v, h - 0.08), head(v), head(u))
      if (s % 2 === 1) {
        const post = (t, y) => at(mix(a, c, t), y)
        b.quad(
          'zinc',
          bronze,
          post(u - 0.003, h),
          post(u + 0.003, h),
          end(u + 0.003, -0.17),
          end(u - 0.003, -0.17),
        )
        b.quad('zinc', ink, post(u - 0.003, h), pane(u, h), head(u), end(u - 0.003, -0.17))
      }
      b.quad('light', 0xffce8e, light(u, -0.194), light(v, -0.194), light(v, -0.161), light(u, -0.161))
    }
    for (const u of [0, 1]) {
      b.quad('zinc', rim, end(u), inner(u), inner(u, -0.32), end(u, -0.32))
      b.quad('zinc', ink, end(u, -0.32), inner(u, -0.32), inner(u, -0.42), end(u, -0.42))
    }
  }
}

// Negative V marks the roof skin. Filter the narrow standing seams by
// screen footprint, so distant subpixel lines converge to smooth zinc.
function zincMaterial(standard) {
  const metal = new T.MeshStandardMaterial({ ...standard, roughness: 0.48, metalness: 0.41 })
  metal.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 panel;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npanel=uv;')
    shader.fragmentShader =
      'varying vec2 panel;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        if(panel.y<0.) {
          float aa = max(.001,fwidth(panel.x));
          float s = fract(panel.x+.5)-.5;
          float seam = 1.-smoothstep(.002,.016+aa*.7,abs(s));
          float profile = smoothstep(-.016,.016,s)*.22-.14;
          diffuseColor.rgb *= 1.+seam*profile*(1.-smoothstep(.03,.14,aa));
        }
      `,
      )
  }
  return metal
}

function local(b, { x, z, dx, dz }) {
  b.x = x
  b.z = z
  b.axis = [dx, -dz]
}

function awnings(b, w) {
  local(b, w)
  const { count, pitch } = w,
    half = 0.36 * pitch
  for (let j = 0; j < count; j++) {
    // The two corner bays share the return and are left clear.
    if (w === wings[0] ? j === count - 1 : j === 0) continue
    const x = 0.4 + (j + 0.5) * pitch
    const cloth = (t, u) => [x + half * t, 3.68 - 0.76 * u - 0.31 * u * (1 - u), 0.14 + 1.39 * u]
    for (let k = 0; k < 6; k++) {
      const u = k / 6,
        v = (k + 1) / 6
      b.quad('linen', 0xbd2132, cloth(-1, u), cloth(1, u), cloth(1, v), cloth(-1, v))
      for (const side of [-1, 1]) {
        const anchor = [x + side * half, 2.88, 0.16]
        b.quad('linen', 0x971528, cloth(side, u), cloth(side, v), anchor, anchor)
      }
    }
    b.trim(x, 3.686, 0.11, 2 * half + 0.05, 0.086, 0.143, bronze, 'zinc')
    b.trim(x, 2.85, 1.502, 2 * half, 0.174, 0.045, 0xb51d2e, 'linen')
    b.trim(x, 2.775, 1.502, 2 * half, 0.033, 0.055, 0x75131f, 'linen')
    for (const side of [-1, 1]) {
      const post = x + side * (half - 0.075)
      b.box(post, 2.864, 0.84, 0.046, 0.052, 1.35, ink, 'zinc')
      b.trim(post, 3.24, 0.105, 0.069, 0.98, 0.097, bronze, 'zinc')
    }
    if (j) {
      const jamb = x - pitch / 2
      b.trim(jamb, 2.19, 0.3, 0.152, 0.64, 0.115, bronze, 'zinc')
      b.trim(jamb, 2.21, 0.412, 0.117, 0.43, 0.082, 0xffde9f, 'light')
    }
  }
}

// Fractured slabs have bevelled shoulders, tilted bedding and a chipped top.
// All rocks use one batch, including those behind the falling curtains.
function slab(b, rand, x, y, z, w, h, d, angle = 0) {
  const tint = stones[Math.floor(rand() * stones.length)]
  const sx = cos(angle),
    sz = sin(angle),
    slope = (rand() - 0.5) * 0.24
  const ring = [
    [-0.68, -1],
    [0.39, -1],
    [1, -0.61],
    [1, 0.47],
    [0.59, 1],
    [-0.51, 1],
    [-1, 0.46],
    [-1, -0.64],
  ]
  const chips = ring.map(([u, v]) => {
    const a = u * (0.92 + 0.15 * rand()) * 0.5 * w,
      c = v * (0.9 + 0.19 * rand()) * 0.5 * d
    const dx = a * sx - c * sz,
      dz = c * sx + a * sz
    const lift = h * (slope * u + (rand() - 0.5) * 0.124)
    const top = 0.59 + 0.29 * rand()
    return [
      [x + 0.91 * dx, y - 0.1 * h, z + 0.91 * dz],
      [x + dx, y + 0.57 * h + lift, z + dz],
      [x + top * dx, y + h + lift, z + top * dz],
    ]
  })
  const peak = [x, y + h * 1.033, z]
  for (let i = 0; i < chips.length; i++) {
    const a = chips[i],
      c = chips[(i + 1) % chips.length]
    b.quad('rock', tint, a[0], c[0], c[1], a[1])
    b.quad('rock', tint, a[1], c[1], c[2], a[2])
    b.quad('rock', tint, a[2], c[2], peak, peak)
  }
}

function sedge(b, rand, x, y, z, size) {
  for (let i = 0; i < 28; i++) {
    const a = i * 2.4,
      h = size * (0.35 + 0.66 * rand())
    const reach = size * (0.23 + 0.76 * rand()),
      width = 0.039 * size
    const blade = (t, side) => [
      x + reach * cos(a) * (0.17 + t * t) + side * width * sin(a),
      y + h * t * (1.44 - 0.68 * t),
      z + reach * sin(a) * (0.17 + t * t) - side * width * cos(a),
    ]
    const tip = blade(1, 0)
    b.quad('linen', 0x395621, blade(0, -1), blade(0, 1), blade(0.55, 1), blade(0.55, -1))
    b.quad('linen', i % 3 ? 0x73873d : 0xa2a554, blade(0.55, -1), blade(0.55, 1), tip, tip)
  }
}

// One pinnate frond with staggered leaflets, a pale midrib and shaded folds.
// The bent geometry below gives it a silhouette even at the waterline.
function fernMaterial() {
  const width = 128,
    height = 384
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const y = (j + 0.5) / height,
        x = ((i + 0.5) / width) * 2 - 1 - 0.044 * sin(7 * y)
      const d = Math.abs(x)
      const row = (y - 0.092 * d) * 17 + (x < 0 ? 0.29 : 0)
      const v = (Math.floor(row) + 0.5) / 17
      const reach = 0.89 * Math.max(0, sin(Math.PI * v)) ** 0.56 * (1 - 0.18 * v + 0.086 * sin(160 * v))
      const u = d / (reach + 0.001),
        across = row - Math.floor(row) - 0.51 + 0.075 * sin(u * 3)
      const vein = d < 0.012 + 0.018 * (1 - y)
      const inner = 0.39 * Math.max(0, 1 - u * u) ** 0.65
      const edge = Math.abs(across)
      const green = vein ? 208 : 133 + 72 * y + (across > 0 ? 19 : -26) + 31 * sin(5 * u) + 21 * cos(80 * v)
      const k = 4 * (j * width + i)
      pixels[k] = green * (vein ? 1.2 : 1)
      pixels[k + 1] = green
      pixels[k + 2] = green * 0.74
      pixels[k + 3] = vein ? 255 : 2900 * (inner - edge)
    }
  const map = new T.DataTexture(new Uint8Array(pixels.buffer), width, height)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  const mat = new T.MeshLambertMaterial({
    map,
    side: T.DoubleSide,
    vertexColors: true,
    alphaTest: 0.28,
    alphaToCoverage: true,
  })
  mat.onBeforeCompile = leafLight
  return mat
}

function fern(b, rand, x, y, z, size) {
  for (let i = 0; i < 9; i++) {
    const a = 2.4 * i + rand() * 0.46
    const r = (0.39 + 0.72 * rand()) * size,
      up = (0.35 + 0.55 * rand()) * size
    const w = size * (0.091 + 0.11 * rand())
    const tint = [0x5b833d, 0x739945, 0x476d38, 0xa1b756][i % 4]
    const leaf = (t, side) => {
      const reach = r * t * (0.56 + 0.44 * t)
      return [
        x + reach * cos(a) - w * side * sin(a),
        y + up * t * (1.89 - 1.42 * t) + w * side * cos(2.7 * a) * 0.43,
        z + reach * sin(a) + w * side * cos(a),
      ]
    }
    for (let j = 0; j < 4; j++) {
      const u = j / 4,
        v = (j + 1) / 4
      b.quad('fern', tint, leaf(u, -1), leaf(u, 1), leaf(v, 1), leaf(v, -1), [0, u, 1, v])
    }
  }
}

function shelf(b, rand, w, levels) {
  local(b, w)
  const { start, end, channels } = w
  for (const { top, base, lip } of levels) {
    const height = top - base
    b.box(
      (start + end) / 2,
      base + height / 2 - 0.08,
      (lip + 3.99) / 2,
      end - start,
      height + 0.06,
      lip - 4.43,
      0x705f53,
      'rock',
    )
    for (let row = 0; row < 3; row++) {
      const y = base + (height * row) / 3
      for (let s = start; s < end - 0.05; ) {
        const len = Math.min(end - s, 1 + rand() * 2.6)
        const depth = 0.51 + 0.22 * rand()
        const spout = channels.some(([a, c]) => a < s + len && c > s)
        const inset = spout ? -0.178 : 0.055
        slab(
          b,
          rand,
          s + len / 2,
          y - 0.08,
          lip + inset,
          len + 0.17,
          height / 3 + 0.075,
          depth,
          rand() * 0.095 - 0.046,
        )
        s += len
      }
      for (const edge of [start, end]) {
        for (let z = 4.25; z < lip; z += 1.18) {
          slab(b, rand, edge, y - 0.09, z + 0.54, 0.77, height / 3 + 0.13, 1.48, rand() * 0.22 - 0.11)
        }
      }
    }
    // Warm recessed fixtures under the lips. There are no extra point lights.
    for (const [a] of channels) {
      b.trim(a - 0.45, top - 0.21, lip - 0.015, 0.36, 0.075, 0.445, ink, 'zinc')
      b.trim(a - 0.45, top - 0.225, lip + 0.427, 0.28, 0.049, 0.026, 0xffc374, 'light')
    }
  }
  // The back of the cascade faces the footpath behind the pool.
  for (let k = 0; k < 6; k++) {
    for (let s = start; s < end - 0.05; ) {
      const width = Math.min(end - s, 1.37 + rand() * 1.62)
      slab(b, rand, s + width / 2, 0.39 * k, 4.28, width + 0.12, 0.43, 0.37)
      s += width
    }
  }
  for (const s of [start, end]) {
    for (let i = 0; i < 8; i++) {
      const u = s + (s === start ? 1 : -1) * (0.15 + rand() * 0.45),
        d = 4.92 + rand() * 3.58
      const h = (0.55 + rand()) * (9.6 - d) * 0.34
      slab(b, rand, u, 0, d, 1.12, h, 1.48, rand() * 0.36)
      if (i % 2 === 0) sedge(b, rand, u, h * 0.86, d, 0.51 + 0.22 * rand())
      else fern(b, rand, u, h * 0.82, d, 0.76 + 0.4 * rand())
    }
  }
}

// The same masses set the shore silhouettes in the reflection field.
// Coordinates are in the existing upper basin. Widths below are radii.
const creek = {
  rocks: [
    [165.6, 667.16, 0.86, 0.53],
    [168.2, 668.61, 1.06, 0.65],
    [158.2, 665.15, 1.04, 0.71],
    [161.3, 666.79, 0.75, 0.43],
    [155.55, 671.76, 0.85, 0.42],
    [152.16, 672.4, 1.23, 0.64],
    [156.45, 675.24, 1.28, 0.63],
    [163.7, 674.96, 0.93, 0.53],
    [167.2, 674.79, 1.17, 0.76],
    [169.8, 676.41, 1.03, 0.61],
    [153.43, 661.4, 0.7, 0.47],
    [156.36, 656.1, 0.86, 0.44],
    [149.4, 664.17, 1.12, 0.6],
    [143.85, 660.9, 1.06, 0.77],
    [167.22, 657.78, 1.19, 0.66],
  ],
  shrubs: [
    [161.26, 666.06, 1.42, 0.72],
    [158.86, 664.96, 1.76, 1.12],
    [158.35, 662.5, 1.32, 0.79],
    [149.88, 668.04, 1.49, 0.94],
    [150.76, 671.33, 1.91, 1.14],
    [152.25, 673.78, 1.26, 0.82],
    [154.39, 675.97, 1.72, 0.95],
    [156.48, 676.16, 1.21, 0.7],
    [164.63, 675.31, 1.53, 0.84],
    [167.23, 675.83, 1.85, 1.16],
    [170.3, 676.9, 1.42, 0.96],
    [173.96, 679.4, 1.7, 1.03],
    [138.9, 659.85, 1.34, 0.72],
    [145.15, 655.4, 1.65, 0.78],
    [157.6, 650.37, 1.77, 1.01],
    [160.2, 660.5, 1.45, 0.89],
    [164.26, 658.98, 1.14, 0.71],
  ],
  rushes: [
    [166.8, 669.04, 0.31, 0.62],
    [164.23, 667.31, 0.29, 0.68],
    [159.3, 666.32, 0.33, 0.72],
    [160.76, 667.01, 0.23, 0.49],
    [156.5, 671.36, 0.31, 0.65],
    [154.85, 672.08, 0.19, 0.41],
    [157.53, 674.91, 0.29, 0.61],
    [163.85, 674.09, 0.34, 0.69],
    [166.47, 674.37, 0.25, 0.52],
    [153.28, 663.33, 0.35, 0.57],
    [164.73, 657.47, 0.38, 0.75],
  ],
}

function arrowheads(b, rand, x, z, r, h) {
  for (let i = 0; i < 14; i++) {
    const a = 2.4 * i + rand() * 0.31,
      reach = r * (0.5 + 1.1 * rand())
    const height = h * (0.53 + 0.57 * rand()),
      width = height * (0.079 + 0.04 * rand())
    const leaf = (t, sign) => {
      const off = sign * width * Math.sin(Math.PI * t) ** 0.86
      const s = reach * (0.34 + 0.69 * t * t)
      return [
        x + cos(a) * s + sin(a) * off,
        0.03 + height * t + 0.27 * Math.abs(off),
        z + sin(a) * s - cos(a) * off,
      ]
    }
    // Fold each lance along its midrib. The common tips must be triangles.
    const base = leaf(0, 0),
      tip = leaf(1, 0)
    for (const side of [-1, 1]) {
      const col = side === 1 ? 0x88b337 : 0x507f27
      const a = leaf(0.37, side),
        c = leaf(0.69, side),
        u = leaf(0.37, 0),
        v = leaf(0.69, 0)
      b.quad('linen', 0x446827, u, a, base, base)
      b.quad('linen', col, u, a, c, v)
      b.quad('linen', col, v, c, tip, tip)
    }
  }
}

function lilyPads(b, rand, x, z, size, count) {
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4,
      spread = size * Math.sqrt(i / count)
    const cx = x + cos(angle) * spread,
      cz = z + sin(angle) * spread * 0.78
    const radius = 0.05 + 0.088 * rand(),
      y = 0.081 + rand() * 0.008
    const color = [0x87ab3e, 0x62842f, 0xb4c95d, 0x73952e][i % 4]
    const hub = [cx, y, cz],
      edge = (k) => {
        const a = angle + (k * (Math.PI * 2 - 0.38)) / 14
        return [cx + cos(a) * radius, y + 0.007 + 0.004 * sin(3 * a), cz + sin(a) * radius * 0.91]
      }
    for (let j = 0; j < 14; j++) b.quad('linen', color, edge(j), edge(j + 1), hub, hub)
  }
}

function creekGarden(b, group, rand) {
  for (const [x, z, r, h] of creek.rocks) slab(b, rand, x, -0.095, z, r * 2, h + 0.095, r * 1.51, rand() * 2)
  for (const clump of creek.rushes) arrowheads(b, rand, ...clump)
  for (const patch of [
    [164.5, 668.91, 0.91, 23],
    [161.7, 670.15, 0.57, 12],
    [157.31, 664.82, 0.76, 24],
    [154.42, 669.95, 0.48, 9],
    [166.4, 654.48, 0.91, 27],
  ]) {
    lilyPads(b, rand, ...patch)
  }
  // Unlike the campus-wide crowns these clipped hedges occupy a single
  // small court. One static mesh lets the frustum cull the entire stand.
  const { geometry, material } = canopy(rand)
  const sprays = 38,
    hedges = new T.InstancedMesh(geometry, material, creek.shrubs.length * sprays)
  hedges.name = '溪谷 · 临水灌木'
  hedges.castShadow = hedges.receiveShadow = true
  const part = new T.Object3D(),
    tint = new T.Color()
  let index = 0
  for (const [x, z, r, h] of creek.shrubs) {
    for (let k = 0; k < sprays; k++) {
      const a = k * 2.4,
        t = Math.sqrt((k + 0.5) / sprays)
      const radius = r * (0.2 + 0.21 * rand())
      const y = h * (0.16 + 0.67 * Math.sqrt(1 - t * t))
      part.position.set(x + 0.89 * cos(a) * r * t, y, z + 0.53 * sin(a) * r * t)
      part.scale.set(radius, radius * 0.73, radius)
      part.rotation.y = a
      part.updateMatrix()
      tint.setHex(k % 3 === 0 ? 0x476e2b : 0x345526).multiplyScalar(0.72 + 0.62 * rand() + (0.45 * y) / h)
      hedges.setMatrixAt(index, part.matrix)
      hedges.setColorAt(index++, tint)
    }
  }
  group.add(hedges)
  // A low apron of tufted grass extends from the lawn into the shallow bend.
  for (let k = 0; k < 42; k++) {
    const u = rand() * 2 - 1
    const z = 675.66 - 0.78 * (1 - u * u) * rand()
    sedge(b, rand, 160.57 + 2.05 * u, 0.056, z, 0.18 + 0.25 * rand())
  }
}

function planting(b, rand, levels) {
  for (const w of wings) shelf(b, rand, w, levels)
  b.x = b.z = 0
  b.face(0)
  // A planted spur separates the two falls and hides the inside mitre.
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4,
        r = (1 - j * 0.25) * Math.sqrt(i / 10)
      const x = 111 + cos(a) * 3.5 * r,
        z = 694 + sin(a) * 4.15 * r
      slab(b, rand, x, j * 0.46, z, 2.7, 0.63 + rand() * 0.21, 2.28, a)
      if (i % 3 === 0) sedge(b, rand, x, j * 0.46 + 0.53, z, 0.8)
      if (i % 2) fern(b, rand, x, j * 0.46 + 0.59, z, 0.81 + 0.58 * rand())
    }
  }
  for (const { ring } of cascadeSites.slice(1)) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        c = ring[(i + 1) % ring.length]
      const bearing = Math.atan2(c[1] - a[1], c[0] - a[0])
      const length = Math.hypot(a[0] - c[0], a[1] - c[1])
      for (let s = 0; s < length; ) {
        const w = Math.min(0.74 + rand() * 1.63, length - s)
        const [x, z] = mix(a, c, (s + w / 2) / length)
        // Low grassy inlets open sightlines to the pebbles on the near
        // shore and interrupt the row of stones on the opposite bank.
        const inlet =
          ring === cascadeSites[2].ring
            ? Math.max(
                1 - T.MathUtils.smoothstep(Math.hypot(x - 165, z - 666.88), 1.9, 3.79),
                1 - T.MathUtils.smoothstep(Math.hypot(x - 160.33, z - 675.34), 1.42, 3.05),
              )
            : 0
        const scale = 1 - 0.83 * inlet
        const h = 0.18 + rand() ** 2 * 0.39 * scale,
          d = 0.59 + rand() * 0.74 * scale
        slab(b, rand, x, -0.052, z, w + 0.38, h, d, bearing)
        // Offset the next course into the shallows. Plants grow out of
        // the joints, leaving the centre of each reach open for reflections.
        const shore = (along, out) => [
          x + along * cos(bearing) + out * sin(bearing),
          z + along * sin(bearing) - out * cos(bearing),
        ]
        if (rand() < 0.76) {
          const [u, v] = shore(0.23 * w, -d * 0.47)
          slab(
            b,
            rand,
            u,
            -0.03,
            v,
            0.4 + 0.47 * w,
            0.135 + 0.16 * rand() * scale,
            0.25 + rand() * 0.39,
            bearing + 0.35 * rand(),
          )
        }
        const [u, v] = shore(-w * 0.37, d * 0.24)
        const patch = 0.51 + 0.26 * sin(x * 0.78) + 0.23 * cos(z * 0.41)
        if (rand() < 0.46 + 0.45 * patch) sedge(b, rand, u, h * 0.26, v, (0.4 + rand() * 0.54) * scale)
        if (rand() < 0.18 + 0.89 * patch) fern(b, rand, u, h * 0.38, v, (0.54 + 0.68 * rand()) * scale)
        if (patch > 0.48) {
          const [p, q] = shore(0.22 * w, d * 0.54)
          fern(b, rand, p, 0.01, q, (0.71 + 0.58 * rand()) * scale)
        }
        s += w
      }
    }
  }
}

export function buildCascade(scene, buildings) {
  const lot = buildings.find((b) => b.style === 'cascade')
  const group = new T.Group(),
    b = new Block()
  group.name = '森林小镇 · 流水庭院'
  // The terrace, ponds and roof all share the same local vertical datum.
  group.position.y = buildingLevel(lot)
  b.x = b.z = 0
  b.face(0)
  vaults(b, lot)
  for (const w of wings) awnings(b, w)
  let seed = 3279
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const water = cascadeWater(group, rand, finishes, lot, creek)
  planting(b, rand, water.levels)
  creekGarden(b, group, rand)
  const standard = { side: T.DoubleSide, vertexColors: true }
  b.addTo(group, {
    zinc: zincMaterial(standard),
    linen: new T.MeshStandardMaterial({ ...standard, roughness: 0.86 }),
    fern: fernMaterial(),
    rock: water.rock,
    light: trimLights(),
  })
  // Share normals across weathered bevels, preserving deep fractures.
  const rock = group.children.find((mesh) => mesh.material === water.rock)
  rock.geometry = toCreasedNormals(rock.geometry, 1.27)
  scene.add(group)
  return { update: water.update }
}

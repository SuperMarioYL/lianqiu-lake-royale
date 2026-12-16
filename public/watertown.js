import * as T from 'three'
import { exteriorGlass } from './landmark-finishes.js'
import { lampPaper, lamplight } from './quay-lights.js'

const { PI, sin, cos, round, min, max } = Math
const sides = [-1, 1]
// Reserve this strip within the lot for the gallery. The outer face of the
// balustrade then agrees with the shared footprint at street level.
const gallery = 1.02
// Signed fraction of the frontage occupied by a transverse gable, as seen
// from the water. Leave the other roof ridges unbroken along the canal.
const crossGables = {
  103: -0.36,
  104: 0.41,
  106: 0.37,
  109: -0.42,
  110: -0.34,
  112: -0.4,
  113: 0.39,
  116: 0.365,
  117: -0.37,
}
const ash = 0x57585a,
  ink = 0x293137,
  limestone = 0xc8bfb1
const teak = 0x79472f,
  cherry = 0xa4623d,
  aged = 0x492a21,
  brass = 0xc79751

// Two seamless, metre-scaled finishes. Tile pans have a raised roll at the
// edges, a recessed overlap every 21 cm and an independent firing variation.
function finish(kind) {
  const n = 512,
    bytes = new Uint8ClampedArray(n * n * 4)
  const clay = kind === 'tile'
  let seed = 4517
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const fired = Array.from({ length: 128 }, random)
  for (let i = 0; i < n * n; i++) {
    const x = i % n,
      y = Math.floor(i / n),
      a = (PI * 2 * x) / n,
      b = (PI * 2 * y) / n
    let v
    if (clay) {
      const u = x % 64,
        t = y % 32
      const seam = Math.pow((1 + cos(a * 8)) * 0.5, 4)
      const value = fired[Math.floor(y / 32) * 8 + Math.floor(x / 64)]
      const shade = 52 * Math.exp(-((u - 13) ** 2) / 52)
      v = 165 + value * 29 + seam * 53 - shade + 11 * sin(3 * a + sin(2 * b))
      v += t < 2 ? -54 : t < 5 ? -21 : t === 31 ? 27 : random() * 19 + 0.28 * t
    } else {
      const grain = b + 0.017 * sin(a * 2 + b) + 0.026 * sin(a + 3 * b) + 0.006 * cos(a * 4 + b * 7)
      const pore = sin(55 * grain + 2 * sin(grain * 11))
      v = 204 + 21 * cos(7 * grain) + 14 * sin(31 * grain) + 23 * pore + 32 * (random() - 0.5)
      v -= 57 * (pore > 0.97 ? 1 : 0)
    }
    bytes.set(clay ? [v - 4, v, v + 4, 255] : [v + 9, v, v - 12, 255], i * 4)
  }
  const map = new T.DataTexture(new Uint8Array(bytes.buffer), n, n)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.anisotropy = 4
  map.generateMipmaps = map.needsUpdate = true
  return new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: clay ? 0.66 : 0.68,
    map,
    bumpMap: map,
    bumpScale: clay ? 0.031 : 0.007,
  })
}

// A workshop face uses U along the elevation and V pointing out. On the
// lakefront, positive V points towards the water. All parts are baked in world space.
class Workshop {
  batches = {}
  tint = new T.Color()
  face(turn, u = 0, v = 0) {
    const a = this.site.yaw,
      angle = (turn * PI) / 2 + a
    this.turn = turn
    this.c = cos(angle)
    this.s = sin(angle)
    this.x = this.site.x + sin(a) * u - cos(a) * v
    this.z = this.site.z + cos(a) * u + sin(a) * v
  }
  quad(style, col, a, b, c, d) {
    const { positions, uv, colors, indices } = (this.batches[style] ??= {
      positions: [],
      uv: [],
      colors: [],
      indices: [],
    })
    const p = positions.length / 3
    const color = this.tint.set(col)
    for (const [u, y, v, s, t, light = 1] of d ? [a, b, c, d] : [a, b, c]) {
      positions.push(this.x + this.s * u - this.c * v, y, this.z + this.c * u + this.s * v)
      uv.push(s ?? (u + v) / 2, t ?? y / 2)
      colors.push(round(color.r * light * 255), round(color.g * light * 255), round(color.b * light * 255))
    }
    indices.push(p, p + 1, p + 2)
    if (d) indices.push(p, p + 2, p + 3)
  }
  panel(col, u, y, v, w, h, style = 'wood', seed = 0) {
    const x0 = u - w / 2,
      x1 = u + w / 2,
      y0 = y - h / 2,
      y1 = y + h / 2
    const glass = style === 'glass'
    const s = glass ? 1 : w / 2,
      t = glass ? 1 : h / 2
    const st = (x, y, m, n) => (glass || Math.abs(w) > h ? [x, y, v, seed + m, n] : [x, y, v, n, m])
    this.quad(style, col, st(x0, y0, 0, 0), st(x1, y0, s, 0), st(x1, y1, s, t), st(x0, y1, 0, t))
  }
  box(col, u, y, v, w, h, d, style = 'wood') {
    const x0 = u - w / 2,
      x1 = u + w / 2,
      y0 = y - h / 2,
      y1 = y + h / 2,
      z0 = v - d / 2,
      z1 = v + d / 2
    this.panel(col, u, y, z1, w, h, style)
    this.panel(col, u, y, z0, -w, h, style)
    for (const s of sides) {
      const x = u + (s * w) / 2,
        l = v + (s * d) / 2,
        r = v - (s * d) / 2
      const st = (y, z) => (h > d ? [x, y, z, y / 2, z / 2] : [x, y, z, z / 2, y / 2])
      this.quad(style, col, st(y0, l), st(y0, r), st(y1, r), st(y1, l))
      const y0s = y + (s * h) / 2
      this.quad(
        style,
        col,
        [x0, y0s, l, x0, l],
        [x1, y0s, l, x1, l],
        [x1, y0s, r, x1, r],
        [x0, y0s, r, x0, r],
      )
    }
  }
  // A square brace between two points in a vertical plane.
  brace(col, a, b, thickness, depth, style = 'wood') {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      length = Math.hypot(dx, dy)
    const end = (q, r, i) => [
      (i ? b : a)[0] + ((q * dy) / length) * thickness * 0.5,
      (i ? b : a)[1] - ((q * dx) / length) * thickness * 0.5,
      a[2] + r * depth * 0.5,
      i * length * 0.45,
      q * 0.18,
    ]
    for (const s of sides) {
      this.quad(style, col, end(-1, s, 0), end(-1, s, 1), end(1, s, 1), end(1, s, 0))
      this.quad(style, col, end(s, -1, 0), end(s, -1, 1), end(s, 1, 1), end(s, 1, 0))
    }
  }
  lathe(style, col, u, z, profile, num = 8) {
    for (let k = 0; k < num; k++) {
      const point = (i, j) => {
        const [y, r] = profile[i],
          phi = (2 * PI * j) / num
        return [u + r * cos(phi), y, z + r * sin(phi), j / num, y]
      }
      for (let i = 1; i < profile.length; i++)
        this.quad(style, col, point(i - 1, k), point(i, k), point(i, k + 1), point(i - 1, k + 1))
    }
  }
  mount(group, materials) {
    for (const [key, { positions, uv, colors, indices }] of Object.entries(this.batches)) {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      g.setAttribute('color', new T.Uint8BufferAttribute(colors, 3, true))
      g.setIndex(indices)
      g.computeVertexNormals()
      const mesh = new T.Mesh(g, materials[key])
      mesh.name = '水镇 · ' + key
      mesh.castShadow = key !== 'light' && key !== 'glass' && key !== 'spill'
      mesh.receiveShadow = key !== 'light' && key !== 'spill'
      group.add(mesh)
    }
  }
}

// The campus glazing already supplies a view-dependent room and reflected
// sky. Add bamboo blinds and openwork transoms to the timber houses only.
function teaGlass() {
  const glass = exteriorGlass()
  const coat = glass.onBeforeCompile
  glass.onBeforeCompile = (shader, renderer) => {
    coat(shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      {
        vec2 p = fract(vBay);
        float seed = baySeed(floor(vBay) + vec2(1.4, 8.5));
        float aa = min(.15, max(.0005, length(fwidth(vBay))));
        float detail = 1.-smoothstep(.012,.042,aa);
        // A narrow rod weights the lower edge of each half-drawn blind.
        float drop = .53 + .29*seed;
        float panel = step(.72, seed)*smoothstep(drop-aa, drop+aa, p.y);
        float weave = .87 + .13*cos(p.y*355.)*(1.-smoothstep(.003,.016,aa));
        float hem = 1.-smoothstep(.004-aa,.009+aa,abs(p.y-drop));
        vec3 bamboo = mix(vec3(.255,.17,.095),vec3(.74,.36,.10),night);
        outgoingLight *= mix(vec3(.94,.87,.76), vec3(1.25,.94,.72), night);
        outgoingLight = mix(outgoingLight, bamboo * weave * (1.-.80*hem), panel*.79);
        vec2 q = abs(fract(p*vec2(8.,2.45)+vec2(0.,.338))-.5);
        float rack = 1.-smoothstep(.035-4.*aa,.04+4.*aa,abs(q.x+q.y-.41));
        float upper = smoothstep(.85,.88,p.y);
        float wood = rack * upper * detail;
        outgoingLight = mix(outgoingLight,vec3(.076,.033,.017),wood);
      }
      #include <opaque_fragment>
    `,
    )
  }
  glass.customProgramCacheKey = () => 'quay-glass'
  return glass
}

function lantern(b, u, top, v) {
  const y = top - 0.5
  b.box(aged, u, y + 0.28, v, 0.035, 0.54, 0.035)
  b.lathe(
    'light',
    0xf6c554,
    u,
    v,
    [
      [y - 0.27, 0.095],
      [y - 0.165, 0.176],
      [y + 0.01, 0.193],
      [y + 0.165, 0.176],
      [y + 0.27, 0.095],
    ],
    10,
  )
  for (const s of sides) b.box(aged, u, y + 0.264 * s, v, 0.207, 0.083, 0.207)
  b.box(brass, u, y - 0.32, v, 0.06, 0.07, 0.06)
  b.box(0xb2311e, u, y - 0.436, v, 0.04, 0.18, 0.04)
}

// A compact stone bed sits behind the balustrade. Its rough blocks also
// conceal the roots of the leaning pine and the culms at the other end.
function rock(b, u, v, y, r, h, tone) {
  const edge = (i, t) => {
    const a = (i * PI) / 3
    const w = r * (1 + 0.17 * cos(3 * a + u) - 0.36 * t)
    return [u + w * cos(a) - 0.1 * t * r, y + h * t * (0.83 + 0.14 * sin(a + v)), v + w * sin(a) * 0.68]
  }
  for (let i = 0; i < 6; i++) {
    b.quad('plain', tone, edge(i, 0), edge(i + 1, 0), edge(i + 1, 1), edge(i, 1))
    b.quad('plain', tone, edge(i, 1), edge(i + 1, 1), [u - 0.11 * r, y + h, v])
  }
}

function pine(b, u, v, y) {
  rock(b, u, v, y, 0.42, 0.52, 0x87877d)
  rock(b, u - 0.39, v + 0.12, y, 0.31, 0.3, 0xafab9c)
  rock(b, u + 0.47, v - 0.04, y, 0.39, 0.72, 0x72766a)
  const lean = cos(u + v) < 0 ? -1 : 1
  const height = 1 + 0.19 * sin(3 * u + v)
  const elbow = [u - 0.26 * lean, y + 0.88 * height, v]
  b.brace(0x503e31, [u, y + 0.27, v], elbow, 0.13, 0.12)
  for (const [dx, dy, r] of [
    [-0.91, 1.04, 0.62],
    [0.49, 1.29, 0.5],
    [-0.17, 1.59, 0.66],
  ]) {
    const x = u + dx * lean,
      top = y + dy * height
    b.brace(0x453729, elbow, [x, top, v], 0.072, 0.097)
    for (let i = 0; i < 9; i++) {
      const a = 2.4 * i + u,
        px = x + r * Math.sqrt(i / 9) * cos(a),
        pz = v + 0.21 * sin(a),
        py = top + 0.13 * cos(a * 3)
      const color = [0x375739, 0x4c6a3c, 0x314f33, 0x5b753b][i % 4]
      const tip = (j) => [
        px + 0.31 * cos((j * PI) / 3),
        py + 0.04 * sin(j * 2),
        pz + 0.18 * sin((j * PI) / 3),
      ]
      for (let j = 0; j < 6; j++) b.quad('plain', color, tip(j), tip(j + 1), [px, py + 0.19, pz])
    }
  }
}

function bamboo(b, u, v, scale) {
  rock(b, u - 0.22, v, 0.37, 0.41, 0.54, 0x9b9c91)
  rock(b, u + 0.23, v + 0.11, 0.37, 0.36, 0.43, 0x808177)
  for (let i = 0; i < round(7 * scale); i++) {
    const phase = i * 2.4 + u,
      x = u + 0.35 * sin(phase),
      z = v + 0.185 * cos(phase),
      h = scale * (2.15 + 1.14 * cos(i * 1.61 + u) ** 2)
    const stalk = (t) => [x + 0.27 * sin(phase) * t, 0.51 + h * t, z]
    b.brace(i % 2 ? 0x63752e : 0x8a9443, stalk(0), stalk(1), 0.034, 0.032, 'plain')
    for (let k = 0; k < 7; k++) {
      const [sx, sy] = stalk(0.34 + k * 0.105)
      const dir = (k + i) % 2 ? 1 : -1
      const len = 0.11 + 0.23 * sin(phase + k) ** 2
      const tx = sx + dir * len
      b.brace(0x768343, [sx, sy, z], [tx, sy + 0.16, z], 0.015, 0.013, 'plain')
      for (let j = 0; j < 5; j++) {
        const a = phase + j * 2.4,
          dx = 0.12 * dir + 0.21 * cos(a),
          dz = 0.14 * sin(a),
          dy = 0.12 * cos(j + k)
        const at = (t, spread) => [tx + dx * t, sy + 0.16 + dy * t + spread - 0.185 * t * t, z + dz * t]
        b.quad(
          'plain',
          [0x52702f, 0x7e963f, 0x3a6239][j % 3],
          at(0, 0),
          at(0.44, 0.042),
          at(1, 0),
          at(0.47, -0.034),
        )
      }
    }
  }
}

// A single glass panel spans the sliding leaves so the reflection and the
// room behind it continue across both tracks.
function slidingBay(b, x, v, w, head, seed) {
  const sill = 0.38,
    h = head - sill,
    y = sill + h / 2
  b.panel(0x1f302e, x, y, v, w, h, 'glass', seed)
  const leaves = w > 3 ? 4 : 2
  for (let j = 0; j <= leaves; j++) {
    const u = x + (j / leaves - 0.5) * w
    b.box(0x513e30, u, y, v + 0.037, j % 2 ? 0.043 : 0.071, h, 0.071)
  }
  b.box(aged, x, head - 0.03, v + 0.064, w, 0.13, 0.12)
  b.box(teak, x, head - 0.146 * h, v + 0.05, w, 0.059, 0.078)
  b.box(0x604939, x, sill + 0.078, v + 0.056, w, 0.148, 0.084)
  for (const s of sides) b.box(0xac8b5a, x + s * 0.079, 1.47, v + 0.088, 0.027, 0.43, 0.038, 'plain')
}

// Dark wooden screens and narrow bronze door pulls stand proud of the
// reflective glass. The smaller upper panes form a continuous transom.
function sash(b, x, sill, v, w, h, seed, door, front) {
  const y = sill + h * 0.5
  b.panel(0x162431, x, y, v, w, h, 'glass', seed)
  const trans = sill + h * 0.768
  for (const s of sides) b.panel(aged, x + (s * (w - 0.12)) / 2, y, v + 0.023, 0.12, h)
  for (const f of [-0.5, 0, 0.5]) {
    b.panel(teak, x + w * 0.5 * f, y, v + 0.026, 0.048, h)
  }
  b.box(aged, x, trans, v + 0.047, w, 0.077, 0.086)
  b.panel(teak, x, trans + 0.09, v + 0.033, w, 0.031)
  b.panel(teak, x, sill + 0.12, v + 0.028, w, 0.14)
  if (front) {
    for (let j = 0; j < 8; j++) {
      b.panel(teak, x + w * ((j + 0.5) / 8 - 0.5), trans + h * 0.128, v + 0.041, 0.029, h * 0.16)
    }
    for (const s of sides) {
      if (door) b.box(brass, x + s * 0.102, sill + 1.03, v + 0.053, 0.027, 0.57, 0.038, 'plain')
      else b.panel(aged, x + s * w * 0.375, sill + 0.42, v + 0.04, w * 0.25, 0.037)
    }
    if (!door && seed % 4 === 0) {
      // Openwork half shutters flank selected bays.
      for (const side of sides) {
        const mid = x + w * side * 0.371
        const pitch = (trans - sill - 0.238) / 5
        for (let i = 0; i < 5; i++) {
          const base = sill + 0.18 + i * pitch
          for (const s of sides)
            b.brace(
              aged,
              [mid - s * w * 0.11, base, v + 0.059 + s * 0.018],
              [mid + s * w * 0.11, base + pitch, v + 0.059 + s * 0.018],
              0.031,
              0.023,
            )
        }
      }
    }
    b.box(cherry, x, sill - 0.045, v + 0.09, w + 0.07, 0.095, 0.23)
  }
}

// A circular garden window is recessed into selected blank plaster bays.
function moonWindow(b, x, y, v, r) {
  const around = (angle, radius, depth) => [
    x + r * radius * cos(angle),
    y + r * radius * sin(angle),
    v + depth,
  ]
  const center = [x, y, v + 0.022]
  for (let i = 0; i < 20; i++) {
    const a = (i * PI) / 10,
      c = ((i + 1) * PI) / 10
    b.quad('plain', ink, center, around(a, 0.94, 0.022), around(c, 0.94, 0.022))
    b.quad(
      'wood',
      aged,
      around(a, 0.9, 0.03),
      around(a, 1.072, 0.081),
      around(c, 1.072, 0.081),
      around(c, 0.9, 0.03),
    )
  }
  for (let i = -2; i <= 2; i++) {
    const half = Math.sqrt(0.89 - (i * 0.31) ** 2) * r
    b.panel(teak, x + i * r * 0.31, y, v + 0.04, 0.046, half * 2)
    b.panel(cherry, x, y + i * r * 0.31, v + 0.043, half * 2, 0.038)
  }
}

function warmStep(b, x, y, v, width, depth) {
  b.quad(
    'spill',
    0xf7a151,
    [x - width, y, v, -1, 0],
    [x + width, y, v, 1, 0],
    [x + width, y, v + depth, 1, 1],
    [x - width, y, v + depth, -1, 1],
  )
}

// Paired corbels support a short tiled hood on the lane-facing side. Keep
// all low solid pieces inside the footprint, clear of the walking surface.
function streetDoor(b, x, v, span, head, tea) {
  const h = min(3.03, head - 0.155),
    r = span * 0.49,
    edge = v + 0.82
  b.quad(
    'tile',
    ink,
    [x - r, h, edge, -r / 1.47, 0.25],
    [x + r, h, edge, r / 1.47, 0.25],
    [x + r, h + 0.27, v, r / 1.47, 0],
    [x - r, h + 0.27, v, -r / 1.47, 0],
  )
  b.box(aged, x, h - 0.077, edge, 2 * r + 0.05, 0.15, 0.147)
  b.box(0xb68753, x, h - 0.125, edge + 0.079, 2 * r, 0.026, 0.016, 'plain')
  b.box(limestone, x, 0.087, v + 0.246, span * 0.72, 0.172, 0.396, 'plain')
  b.box(ash, x, 0.197, v + 0.18, span * 0.69, 0.098, 0.24, 'plain')
  for (const s of sides) {
    const u = x + s * (r - 0.29)
    b.box(teak, u, h - 0.15, v + 0.424, 0.114, 0.148, 0.76)
    if (tea && s < 0) {
      lantern(b, u, h - 0.15, v + 0.514)
      warmStep(b, u, 0.019, v + 0.3, 1.73, 2.02)
    }
  }
}

function elevation(b, span, depth, eave, rows, wood, seed, canopy, tea, gable) {
  const front = b.turn === 0
  const v = depth / 2
  const side = b.turn % 2 === 1
  const bays = max(2, round(span / (front ? 3.58 : 3.45))),
    step = span / bays
  const gap = (eave - 0.41) / rows
  const doorIndex = Math.floor(bays / 2)
  for (let j = 0; j <= bays; j++) {
    const x = (j - bays / 2) * step
    if (!gable || j === 0 || j === bays) {
      b.box(wood, x, eave * 0.5 + 0.052, v + 0.082, 0.152, eave - (side ? 0.145 : 0.16), 0.14)
      if (front) b.box(ash, x, 0.26, v + 0.105, 0.232, 0.34, 0.194, 'plain')
    }
    if (j === bays) continue
    for (let k = 0; k < rows; k++) {
      const center = x + step * 0.5,
        base = 0.29 + k * gap
      const door = !side && !k && j === doorIndex
      if (front && gable) {
        if (!k && j === 0)
          sash(b, center, 1.06, v + 0.03, step * 0.66, min(gap - 1.04, 1.68), seed, false, false)
        if (k && j === bays - 1) {
          for (const dx of [-0.31, 0, 0.31]) {
            b.panel(aged, center + dx, base + gap * 0.55, v + 0.02, 0.24, 1.16)
            b.panel(ink, center + dx, base + gap * 0.55, v + 0.026, 0.157, 1.05, 'plain')
          }
        }
        continue
      }
      if (front && !k) {
        slidingBay(b, center, v + 0.029, step - 0.16, base + gap - 0.19, seed * 7 + j)
        continue
      }
      if (!door && !front && !tea && (j + k + seed) % 4 === 0) {
        if (!k) moonWindow(b, center, base + gap * 0.54, v, min(0.84, step * 0.29, gap * 0.29))
        else
          for (const s of sides)
            b.panel(aged, center + s * 0.12, base + gap * 0.71, v + 0.03, 0.115, gap * 0.25)
        continue
      }
      if (door && !front) streetDoor(b, center, v, step, base + gap, tea)
      const sill = door ? 0.36 : base + (front ? 0.38 : 0.64)
      const width = step - (front ? 0.27 : 0.51)
      sash(b, center, sill, v + 0.029, width, base + gap - 0.26 - sill, seed + j + k * 2, door, front || door)
      if (!door) {
        const rail = sill + min(0.37, gap * 0.075)
        b.panel(wood, center, rail, v + 0.094, width, 0.084)
        if (!k) {
          b.panel(aged, center, 0.402, v + 0.036, step - 0.17, 0.27)
          b.panel(teak, center, 0.406, v + 0.04, step - 0.38, 0.176)
        }
      }
    }
  }
  for (let i = 1; i <= rows; i++) {
    const y = 0.29 + gap * i + (side ? 0.012 : 0)
    b.box(aged, 0, y - 0.067, v + 0.096, span + (side ? -0.031 : 0.39), 0.205, 0.187)
    if (i < rows && !(front && gable)) {
      b.box(wood, 0, y + 0.071, v + 0.22, span + (side ? -0.105 : 0.975), 0.12, 0.53)
      b.box(ink, 0, y + 0.193, v + 0.245, span + (side ? -0.137 : 1.12), 0.083, 0.618, 'plain')
      if (front) {
        b.box(wood, 0, y + 0.81, v + 0.479, span + 0.26, 0.068, 0.089)
        b.box(aged, 0, y + 0.31, v + 0.47, span + 0.25, 0.06, 0.078)
        for (let k = 0; k <= bays * 6; k++)
          b.box(
            k % 6 ? teak : wood,
            (k / (bays * 6) - 0.5) * span,
            y + 0.55,
            v + 0.473,
            k % 6 ? 0.044 : 0.105,
            k % 6 ? 0.45 : 0.76,
            0.065,
          )
      }
    }
  }
  if (!front || gable) return
  for (let k = 0; k <= bays; k++) {
    const u = (k / bays - 0.5) * span
    b.box(cherry, u, eave - 0.27, v + 0.335, 0.27, 0.136, 0.6)
    b.box(aged, u, eave - 0.425, v + 0.239, 0.205, 0.18, 0.35)
    if (k === doorIndex && (tea || seed % 4 === 1)) {
      const top = canopy ? min(3.14, 0.12 + gap) - 0.13 : 0.14 + gap
      const x = u + 0.31
      b.box(aged, x, top + 0.037, v + 0.28, 0.069, 0.074, 0.528)
      lantern(b, x, top, v + 0.49)
      warmStep(b, x, 0.374, v + 0.15, 1.73, 1.36)
    }
  }
}

function endWall(b, w, d, cap, h, hip, trim, point) {
  const rise = h - cap - 0.16,
    end = w / 2,
    depth = d / 2 + 0.76
  for (const s of sides) {
    const crest = point(0, s, 1),
      peak = [crest[0], crest[1], 0, 0, 0]
    for (const p of sides) {
      for (let j = 0; j < 5; j++) {
        const a = point(j / 5, s, p),
          c = point((j + 1) / 5, s, p)
        // A fan shares exact edges with the adjoining bent roof fields.
        if (hip) {
          const sidePoint = (q) => [q[0], q[1], q[2], q[2] / 1.47, (Math.abs(q[0]) - end - 0.55 + hip) / 3.3]
          const foot = [s * (end + 0.55), cap, 0, 0, hip / 3.3]
          b.quad('tile', trim, foot, sidePoint(a), sidePoint(c))
          if (j === 4) {
            b.quad('wood', aged, foot, c, [c[0], cap - 0.1, c[2]], [foot[0], cap - 0.1, 0])
          }
        } else {
          const gable = (q, y) => [s * end, y, q[2]]
          const support = gable(a, cap)
          b.quad('plain', 0xf2f0e7, gable(a, a[1]), support, gable(c, cap), gable(c, c[1]))
          const soffit = (q) => [q[0], q[1] - 0.113, q[2]]
          b.quad('wood', aged, soffit(a), soffit(c), gable(c, c[1] - 0.113), gable(a, a[1] - 0.113))
        }
        b.quad('wood', aged, a, c, [c[0], c[1] - 0.155, c[2]], [a[0], a[1] - 0.155, a[2]])
        b.quad(
          'plain',
          ash,
          a,
          c,
          [c[0] - 0.125 * s, c[1] + 0.058, c[2]],
          [a[0] - 0.125 * s, a[1] + 0.058, a[2]],
        )
      }
      if (hip) continue
      // The waterside gables have a clear limewashed face under the deep eave.
      if (b.turn === 1) continue
      // Exposed truss, small louvred vents and end posts under the bargeboard.
      b.box(aged, s * (end + 0.105), cap + rise * 0.423, p * 0.08, 0.166, rise * 0.876, 0.125)
      b.box(teak, s * (end + 0.094), cap + 0.079, p * depth * 0.49, 0.181, 0.146, depth * 0.959)
      for (let k = 0; k < 6; k++) {
        const y = cap + 0.29 + rise * 0.067 * k
        const x = s * (end + 0.06),
          z = p * depth * 0.203,
          half = depth * 0.113
        b.quad(
          'wood',
          ink,
          [x, y - 0.04, z - half],
          [x, y - 0.04, z + half],
          [x - 0.047 * s, y + 0.04, z + half],
          [x - 0.047 * s, y + 0.04, z - half],
        )
      }
    }
    if (hip) {
      b.box(aged, s * (end + 0.508), cap - 0.11, 0, 0.093, 0.182, depth * 2)
      b.box(ash, s * (end + 0.55), cap - 0.031, 0, 0.106, 0.074, depth * 2 + 0.023, 'plain')
    } else {
      b.box(trim, peak[0], peak[1] + 0.026, 0, 0.26, 0.205, 0.21, 'plain')
    }
  }
}

// Pale and smoke-fired grey tiles in related families, with a darker
// glazed cap and a slight lift at the corners of each eave.
const roofColors = [0x626667, 0x747775, 0x5f6467, 0x525b5d, 0x6f726f, 0x5f686b, 0x686c6b]
function roof(b, w, d, cap, h, hip, seed) {
  const half = w / 2 + 0.55,
    depth = d / 2 + 0.76
  const rise = h - cap - 0.16,
    top = half - hip
  const color = roofColors[seed % roofColors.length]
  const lift = hip ? 0.21 : 0.072 + (seed % 3) * 0.022
  const roll = (u) => lift * max(0, (Math.abs(u) - 0.61) / 0.39) ** 2
  const runs = max(14, round((half * 2) / 0.19))
  b.box(ink, 0, h - 0.146, 0, 2 * top + 0.22, 0.209, 0.27, 'plain')
  b.box(0x43494b, 0, h - 0.054, 0, 2 * top + 0.09, 0.078, 0.19, 'plain')
  for (const s of sides) b.box(ink, s * (top - 0.059), h - 0.064, 0, 0.23, 0.128, 0.303, 'plain')

  const point = (t, u, s) => {
    const x = (top + hip * t) * u
    const y = h - 0.16 - rise * (1.16 * t - 0.16 * t * t) + roll(u) * t ** 3
    return [x, y, s * t * depth, ((x / half + 1) * runs) / 16 - 1 / 16, (depth * t) / 3.3]
  }
  endWall(b, w, d, cap, h, hip, color, point)
  const cuts = [-1, -0.88, -0.75, -0.61, 0.61, 0.75, 0.88, 1]
  for (const s of sides) {
    for (let k = 1; k < cuts.length; k++) {
      const u = cuts[k - 1],
        v = cuts[k]
      for (let j = 0; j < 5; j++) {
        const t = j / 5,
          next = (j + 1) / 5
        b.quad('tile', color, point(t, u, s), point(t, v, s), point(next, v, s), point(next, u, s))
      }
      const fascia = (q, dy, dz) => [q * half, cap + roll(q) + dy, s * (depth + dz), (q * half) / 2, dy]
      for (const [y0, y1, z, col] of [
        [-0.24, -0.088, -0.029, aged],
        [-0.088, 0, 0, ink],
        [-0.174, -0.145, -0.023, cherry],
      ]) {
        b.quad('wood', col, fascia(u, y0, z), fascia(v, y0, z), fascia(v, y1, z), fascia(u, y1, z))
      }
      b.quad(
        'wood',
        aged,
        fascia(u, -0.24, -0.029),
        fascia(v, -0.24, -0.029),
        fascia(v, -0.24, -0.155),
        fascia(u, -0.24, -0.155),
      )
    }
    for (let i = 0, n = round(w / 0.42); i < n; i++) {
      const x = (i / (n - 1) - 0.5) * w
      b.box(teak, x, cap + roll(x / half) - 0.165, s * (depth - 0.43), 0.088, 0.132, 0.725)
    }
    // The bump map continues the tile rolls from their hollow, projecting
    // ends. Geometry is needed only where each roll breaks the silhouette.
    for (let i = 0; i < runs; i++) {
      const u = (2 * (i + 0.5)) / runs - 1
      const tip = (dx, dy, dz) => [u * half + dx, cap + roll(u) + dy, s * (depth + dz)]
      const rim = tip(0, 0.053, 0.061),
        root = tip(0, 0.067, -0.14)
      for (const dir of sides) {
        b.quad('plain', color, root, rim, tip(0.066 * dir, -0.012, 0.061), tip(0.066 * dir, 0.01, -0.14))
      }
      b.quad('plain', ink, tip(-0.066, -0.012, 0.061), rim, tip(0.066, -0.012, 0.061))
    }
  }
}

// A low projecting roof shelters the door and waterside gallery. Its own
// line of slender posts leaves a visible cavity between timber and glazing.
function portico(b, span, depth, clear, tea, seed) {
  const v = depth / 2,
    edge = v + 1.16
  const width = tea ? span : span * 0.72
  const y = min(3.14, clear - 0.17)
  const color = tea ? 0x485059 : 0x626465
  for (const s of sides) {
    b.quad(
      'tile',
      color,
      [0, y, edge, 0, 0.4],
      [width * s * 0.5, y, edge, width * s * 0.34, 0.4],
      [s * width * 0.42, y + 0.37, v, s * width * 0.286, 0],
      [0, y + 0.37, v, 0, 0],
    )
    b.quad(
      'wood',
      aged,
      [0, y - 0.089, edge],
      [width * s * 0.5, y - 0.089, edge],
      [s * width * 0.42, y + 0.27, v],
      [0, y + 0.27, v],
    )
    b.quad(
      'plain',
      ash,
      [width * s * 0.5, y, edge],
      [width * s * 0.5, y - 0.107, edge],
      [s * width * 0.42, y + 0.246, v],
      [s * width * 0.42, y + 0.37, v],
    )
  }
  b.box(ink, 0, y - 0.038, edge, width, 0.136, 0.156, 'plain')
  b.box(aged, 0, y - 0.186, edge - 0.16, width - 0.21, 0.165, 0.168)
  b.box(cherry, 0, y - 0.263, edge - 0.16, width - 0.42, 0.038, 0.185)
  for (let i = 0, n = Math.max(3, round(width / 2.45)); i <= n; i++) {
    const x = (0.5 - i / n) * (width - 0.89)
    b.box(aged, x, y - 0.32, edge - 0.158, 0.342, 0.144, 0.267)
    b.box(woodColor(seed), x, y / 2 - 0.04, edge - 0.158, 0.141, y - 0.54, 0.147)
    b.box(ash, x, 0.406, edge - 0.158, 0.234, 0.186, 0.23, 'plain')
    b.box(0xb8894c, x, 0.552, edge - 0.159, 0.16, 0.063, 0.16, 'plain')
    for (const s of sides) {
      if ((i === 0 && s === 1) || (i === n && s === -1)) continue
      b.brace(teak, [x, y - 0.77, edge - 0.158], [x + 0.52 * s, y - 0.237, edge - 0.158], 0.079, 0.097)
    }
  }
}

function roofLantern(b, length, h, seed) {
  const w = length * 0.48
  b.box(aged, 0, h - 0.74, 0, w, 1.11, 1.5)
  for (const s of sides) {
    const n = max(2, round(w / 1.01))
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * w
      b.panel(0x314b58, x, h - 0.396, 0.761 * s, s * (w / n - 0.076), 0.293, 'glass', seed + i)
    }
    b.quad(
      'tile',
      0x59616b,
      [-w / 2 - 0.31, h, 0, 0, 0],
      [w / 2 + 0.31, h, 0, w / 1.47, 0],
      [w / 2 + 0.31, h - 0.211, s * 1.026, w / 1.47, 0.32],
      [-w / 2 - 0.31, h - 0.211, s * 1.026, 0, 0.32],
    )
    b.box(ink, 0, h - 0.222, s * 1.014, w + 0.68, 0.088, 0.063, 'plain')
    b.quad('wood', aged, [(s * w) / 2, h - 0.2, -0.88], [(s * w) / 2, h - 0.2, 0.88], [(s * w) / 2, h, 0])
  }
  b.box(ash, 0, h - 0.032, 0, w + 0.76, 0.064, 0.097, 'plain')
}

function room(b, u, v, width, depth, h, tea, seed, wing, joined = 0) {
  v -= gallery / 2
  const step = tea ? 0.8 : 0.55,
    w = width - 0.58,
    d = depth - step - 0.55 - gallery
  // The long low gallery seen from the train is single-height. At the
  // transverse end a narrower roof meets it below the main ridge.
  const count = h >= 8 && b.site.index !== 116 ? 2 : 1
  const cap = max(h - (wing ? w * 0.3 : d * 0.235) - 0.48, count * 2.83 + 0.42)
  const canopy = !wing && count > 1 && (tea || seed % 3 === 1)
  const paint = wing ? 0xf2f0e7 : [0xe7e0d2, 0xf5eee4, 0xe6dfd1][seed % 3],
    wood = woodColor(seed)

  b.face(0, u, v)
  b.box(paint, 0, cap * 0.5 + 0.059, 0, w, cap - 0.118, d, 'plain')
  b.box(0x958574, 0, 0.048, 0, w + 0.24, 0.456, d + 0.24, 'plain')
  for (let j = 0; j < 4; j++) {
    // The two wings share this internal wall. Carry the plaster up to
    // the unequal roof levels without windows facing the adjoining room.
    if (joined && j === (joined > 0 ? 1 : 3)) continue
    b.face(j, u, v)
    elevation(b, j % 2 ? d : w, j % 2 ? w : d, cap, count, wood, seed + j * 2, canopy, tea, wing)
  }
  b.face(0, u, v)
  if (canopy) portico(b, w, d, 0.29 + (cap - 0.41) / count, tea, seed)
  b.face(wing ? 1 : 0, u, v)
  const length = wing ? d : w
  const lantern = !wing && b.site.index === 108
  const hip = !wing && tea && count > 1 ? min(w, d) * 0.214 : 0
  roof(b, length, wing ? w : d, cap, lantern ? h - 0.59 : h, hip, seed)
  if (lantern) roofLantern(b, length, h, seed)
  return cap
}

function woodColor(seed) {
  return [teak, 0x663b28, 0x8b5434][Math.abs(seed) % 3]
}

// Two layers of fine diagonal slats, set back from the handrail. The
// openings are real, so the sliding doors remain visible through them.
function lattice(b, x, edge, width) {
  const cells = round(width / 0.39)
  for (let j = 0; j < cells; j++) {
    const a = x + (j / cells - 0.5) * width,
      c = a + width / cells
    for (const s of sides) {
      const z = edge + s * 0.016,
        lo = 0.86 - s * 0.24,
        hi = 0.86 + s * 0.24
      b.quad(
        'wood',
        s > 0 ? 0xb58857 : 0x97693f,
        [a - 0.023, lo, z, 0, 0],
        [a + 0.023, lo, z, 0, 0.021],
        [c + 0.023, hi, z, 0.32, 0.021],
        [c - 0.023, hi, z, 0.32, 0],
      )
    }
  }
}

function terrace(b, w, d, tea) {
  b.face(0)
  const base = d / 2 - gallery
  const edge = base + 0.87
  b.box(0x79593c, 0, 0.172, base, w + 0.55, 0.305, 1.85)
  b.box(aged, 0, 0.123, edge, 0.99 * w, 0.165, 0.153)
  for (let k = 0; k < 11; k++)
    b.box(k % 2 ? 0x946442 : 0x976744, 0, 0.341, edge - 0.073 - k * 0.145, w + 0.45, 0.052, 0.135)
  const n = Math.max(3, round(w / 2.45)),
    pitch = (w + 0.24) / n,
    opening = Math.floor(n / 2)
  const wing = crossGables[b.site.index]
  for (let j = 0; j <= n; j++) {
    const x = (j / n - 0.5) * (w + 0.24)
    const stone = wing && (wing > 0 ? j > opening : j <= opening)
    if (stone) {
      b.box(0xc3c4bb, x, 0.687, edge, 0.152, 0.717, 0.152, 'plain')
      b.box(0xe2e2d9, x, 1.065, edge, 0.196, 0.07, 0.196, 'plain')
    } else {
      b.box(0x795637, x, 0.595, edge, 0.115, 1.2, 0.115)
      b.box(0xa6825c, x, 1.22, edge, 0.147, 0.066, 0.147, 'plain')
    }
    b.box(0x665954, x, -0.37, edge - 0.11, 0.217, 0.933, 0.26)
    if (j === n || j === opening) continue
    const mid = x + pitch / 2
    if (stone) {
      b.box(0xd5d4ca, mid, 0.946, edge, pitch - 0.12, 0.103, 0.118, 'plain')
      b.box(0xbabcb4, mid, 0.546, edge, pitch - 0.12, 0.158, 0.097, 'plain')
      b.box(0xc3c4bb, mid, 0.75, edge, 0.104, 0.312, 0.098, 'plain')
    } else {
      b.box(0x9b6f47, mid, 1.125, edge, pitch - 0.063, 0.093, 0.098)
      b.box(0x795637, mid, 0.615, edge, pitch - 0.063, 0.067, 0.092)
      lattice(b, mid, edge, pitch - 0.11)
    }
  }
  // The stone foothold aligns with the deliberate opening in the balustrade.
  const gate = (opening + 0.5 - n / 2) * pitch
  for (let i = 0; i < 2; i++)
    b.box(limestone, gate, 0.078 + i * 0.117, edge + 0.055 - i * 0.16, 1.9 - i * 0.05, 0.149, 0.145, 'plain')
  pine(b, -w * 0.36, edge - 0.58, 0.37)
  if (tea || wing || b.site.index === 111)
    bamboo(b, w * 0.394, edge - 0.46, b.site.index === 116 ? 1.14 : 0.89 + 0.12 * cos(w))
  if (b.site.index === 116) bamboo(b, -w * 0.245, edge - 0.42, 0.58)
  if (tea) {
    const u = w * 0.224,
      v = base + 0.285
    b.box(teak, u, 0.872, v, 1.16, 0.115, 0.57)
    for (const s of sides) {
      b.box(aged, u + s * 0.45, 0.595, v, 0.085, 0.54, 0.39)
      b.box(cherry, u + s * 0.87, 0.675, v, 0.46, 0.09, 0.38)
      b.box(aged, u + s * 0.87, 0.5, v, 0.173, 0.34, 0.18)
      b.lathe(
        'plain',
        0xf7e0b6,
        u + s * 0.25,
        v,
        [
          [0.933, 0.045],
          [1.017, 0.063],
          [1.018, 0.046],
        ],
        10,
      )
    }
  }
}

export function buildWaterTown(scene, buildings) {
  const group = new T.Group(),
    sections = new Map()
  group.name = '水镇 · 河街'
  for (const site of buildings) {
    if (!['canal', 'teahouse'].includes(site.style)) continue
    const id = Math.floor(site.z / 65)
    if (!sections.has(id)) sections.set(id, new Workshop())
    const b = sections.get(id)
    const { d: w, w: d, h } = site,
      tea = site.style === 'teahouse'
    b.site = site
    const seed = Math.floor(Math.abs(site.x * 5 + site.z * 3)) % 13
    const gable = crossGables[site.index]
    if (!gable) {
      room(b, 0, 0.11, w, d - 0.13, h, tea, seed, false)
    } else {
      const side = Math.sign(gable)
      const span = w * Math.abs(gable)
      const mainEave = room(b, (-side * span) / 2, -0.18, w - span, d - 0.36, h, tea, seed, false, side)
      const wingEave = room(
        b,
        (side * (w - span)) / 2,
        0.11,
        span,
        d - 0.25,
        h * (tea || site.index === 116 ? 0.8 : 0.86),
        tea,
        seed + 1,
        true,
        -side,
      )
      // The joining timber must stop under both intersecting roof fields.
      const height = min(mainEave, wingEave) - 0.14
      b.face(0)
      b.box(aged, side * (w / 2 - span), height / 2, 0.05 - gallery / 2, 0.71, height, d - 2.42 - gallery)
    }
    terrace(b, w - 0.58, d, tea)
  }
  if (!sections.size) return group
  const std = (props) => new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, ...props })
  const materials = {
    plain: std({ roughness: 0.81 }),
    wood: finish('wood'),
    tile: finish('tile'),
    glass: teaGlass(),
    light: lampPaper(),
    spill: lamplight(),
  }
  for (const section of sections.values()) section.mount(group, materials)
  scene.add(group)
  return group
}

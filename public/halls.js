import * as T from 'three'
import { exteriorGlass, masonryFinish } from './landmark-finishes.js'

const { sin, cos, PI } = Math
const cream = 0xf1e6cd,
  sill = 0xd7c8a9,
  sand = 0xe2d5b9,
  shadow = 0x8d806c
const black = 0x19252c,
  bronze = 0x967953,
  gilt = 0xf4b745,
  white = 0xf2f6ef
const up = new T.Vector3(0, 1, 0)

// Work in elevation coordinates. Rotate a whole facade, including its joints
// and fittings, then bake it into one indexed buffer per surface finish.
class Workshop {
  parts = {}
  axis = 0
  add(kind, tint, geometry, x = 0, y = 0, z = 0) {
    const b = (this.parts[kind] ??= { pos: [], normal: [], color: [], uv: [], index: [] })
    const rgb = new T.Color(tint)
    const start = b.pos.length / 3
    const { position: p, normal: n } = geometry.attributes
    const c = cos(this.axis),
      s = sin(this.axis)
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i) + x,
        py = p.getY(i) + y,
        pz = p.getZ(i) + z
      const nx = n.getX(i),
        ny = n.getY(i),
        nz = n.getZ(i)
      b.pos.push(c * px + s * pz, py, c * pz - s * px)
      b.normal.push(c * nx + s * nz, ny, c * nz - s * nx)
      const light = py < 0.1 ? 0.63 : ny < -0.6 ? 0.77 : 1
      b.color.push(rgb.r * light, rgb.g * light, rgb.b * light)
      if (kind === 'glass') {
        // Single framed openings use one room each. Run the virtual floors
        // continuously across the folds of the gallery's glass curtain wall.
        if (geometry.attributes.uv) {
          const uv = geometry.attributes.uv
          b.uv.push(Math.round(x * 3) + uv.getX(i), Math.floor(y) + uv.getY(i))
        } else {
          const span = Math.abs(pz) > 12 ? 4.25 : 4.75
          b.uv.push(px / span + 4, (py - 0.5) / 3.32)
        }
      } else b.uv.push((Math.abs(nx) > 0.6 ? pz : px) / 3.2, (Math.abs(ny) > 0.6 ? pz : py) / 3.2)
    }
    const indices = geometry.index
    for (let i = 0; i < (indices ? indices.count : p.count); i++)
      b.index.push(start + (indices ? indices.getX(i) : i))
  }
  box(x, y, z, w, h, d, color, kind = 'trim') {
    this.add(kind, color, new T.BoxGeometry(w, h, d), x, y, z)
  }
  column(x, z, y0, y1, r0, r1, color, kind = 'trim') {
    this.add(kind, color, new T.CylinderGeometry(r1, r0, y1 - y0, 16), x, (y1 + y0) / 2, z)
  }
  beam(a, b, r, color, kind = 'trim') {
    const v = new T.Vector3(...a),
      end = new T.Vector3(...b),
      dir = end.clone().sub(v)
    const g = new T.CylinderGeometry(r, r, dir.length(), 6)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, dir.normalize()))
    this.add(kind, color, g, ...v.lerp(end, 0.5).toArray())
  }
  quad(a, b, c, d, color, kind = 'trim') {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute([...a, ...b, ...c, ...d], 3))
    geo.setIndex([0, 1, 2, 0, 2, 3])
    geo.computeVertexNormals()
    this.add(kind, color, geo)
  }
  finish(group, materials) {
    for (const [key, b] of Object.entries(this.parts)) {
      const geo = new T.BufferGeometry()
      for (const [name, values, count] of [
        ['position', b.pos, 3],
        ['normal', b.normal, 3],
        ['color', b.color, 3],
        ['uv', b.uv, 2],
      ]) {
        geo.setAttribute(name, new T.Float32BufferAttribute(values, count))
      }
      geo.setIndex(b.index)
      const mesh = new T.Mesh(geo, materials[key])
      mesh.name = group.name + ' · ' + key
      mesh.castShadow = key !== 'glass'
      mesh.receiveShadow = true
      group.add(mesh)
    }
  }
}

function sash(b, x, y, z, w, h) {
  b.box(x, y, z + 0.025, w + 0.24, h + 0.28, 0.12, shadow)
  b.box(x, y, z + 0.1, w, h, 0.06, 0x223242, 'glass')
  for (const sign of [-1, 1]) {
    b.box(x + sign * (w / 2 + 0.11), y, z + 0.16, 0.18, h + 0.36, 0.27, cream)
    b.box(x + sign * w * 0.23, y, z + 0.151, 0.048, h, 0.061, bronze)
  }
  b.box(x, y - h / 2 - 0.1, z + 0.14, w + 0.59, 0.24, 0.48, sill)
  b.box(x, y + h / 2 + 0.1, z + 0.135, w + 0.53, 0.29, 0.34, cream)
  for (const f of [-0.17, 0.24]) b.box(x, y + h * f, z + 0.16, w, 0.065, 0.072, black)
}

// The three openings go all the way through the outer arcade, with a
// recessed glazed vestibule. The narrower radial stones frame the reveals.
function portico(b) {
  const r = 1.73,
    level = 7.66,
    step = 4.28
  const pt = (x, a, z, radius = r) => [x + radius * cos(a), level + radius * sin(a), z]
  for (const x of [-step, 0, step]) {
    b.box(x, 5.18, 8.58, 3.85, 9.1, 0.14, 0x192530, 'glass')
    for (let i = -2; i <= 2; i++) b.box(x + i * 0.78, 5.09, 8.68, 0.06, 9, 0.08, i === 0 ? gilt : bronze)
    for (const y of [3.75, 7.5]) b.box(x, y, 8.7, 3.9, 0.11, 0.08, bronze)
    for (const s of [-1, 1]) {
      b.box(x + s * 0.86, 2.12, 8.765, 0.08, 3.04, 0.095, bronze)
      b.box(x + s * 0.14, 1.73, 8.842, 0.049, 0.71, 0.072, gilt, 'brass')
    }
    for (let i = 0; i < 5; i++) {
      const a = (PI * (i + 1)) / 6
      b.beam([x, level, 8.7], pt(x, a, 8.7), 0.034, bronze)
    }
    for (let j = 0; j < 18; j++) {
      const l = (j * PI) / 18,
        h = ((j + 1) * PI) / 18
      b.quad(
        pt(x, l, 10.12),
        pt(x, h, 10.12),
        [x + r * cos(h), 10.28, 10.12],
        [x + r * cos(l), 10.28, 10.12],
        sand,
        'stone',
      )
      b.quad(pt(x, l, 8.5), pt(x, l, 10.12), pt(x, h, 10.12), pt(x, h, 8.5), sill)
      const outer = j === 8 || j === 9 ? r + 0.49 : r + 0.33
      b.quad(
        pt(x, l, 10.22),
        pt(x, h, 10.22),
        pt(x, h, 10.22, outer),
        pt(x, l, 10.22, outer),
        j % 2 ? cream : sand,
      )
      b.quad(
        pt(x, l, 10.22, outer),
        pt(x, h, 10.22, outer),
        pt(x, h, 10.11, outer),
        pt(x, l, 10.11, outer),
        sill,
      )
    }
  }
  for (const x of [-1.5, -0.5, 0.5, 1.5].map((k) => k * step)) {
    b.box(x, 4.08, 9.32, step - 2 * r, 7.3, 1.6, cream, 'stone')
    b.box(x, 8.99, 9.32, step - 2 * r, 2.68, 1.6, sand, 'stone')
    b.column(x, 10.02, 1.05, 7.38, 0.39, 0.32, cream)
    for (const [y, w, h, col] of [
      [0.72, 1.14, 0.84, sill],
      [1.21, 1.05, 0.15, cream],
      [7.24, 0.84, 0.14, sill],
      [7.52, 1.12, 0.25, cream],
    ]) {
      b.box(x, y, 9.61, w, h, 1.77, col)
    }
    // Brass wall lanterns mounted off the stone columns.
    b.box(x, 3.23, 10.38, 0.16, 0.17, 0.58, bronze, 'brass')
    for (const y of [2.48, 3.15]) b.column(x, 10.62, y, y + 0.09, 0.22, 0.22, bronze, 'brass')
    b.column(x, 10.62, 2.56, 3.17, 0.17, 0.17, 0xffdb95, 'warm')
    for (const side of [-1, 1]) b.box(x + side * 0.13, 2.86, 10.76, 0.033, 0.64, 0.036, bronze, 'brass')
  }
  b.box(0, 11.27, 9.1, 13.72, 2.04, 2.04, cream, 'stone')
  for (const [y, w, h, depth, col] of [
    [10.32, 13.96, 0.2, 1.94, sill],
    [11.68, 14, 0.2, 1.9, sill],
    [12.28, 14.42, 0.36, 2.11, cream],
  ]) {
    b.box(0, y, 9.33, w, h, depth, col)
  }
  for (let i = -10; i <= 10; i++) b.box(i * 0.64, 12, 10.18, 0.28, 0.24, 0.2, sand)
  for (let i = 0; i < 4; i++) {
    b.box(0, 0.084 + i * 0.16, 9.46 - i * 0.17, 14 - i * 0.26, 0.17, 2 - i * 0.31, sand, 'stone')
    b.box(0, 0.148 + i * 0.16, 10.47 - i * 0.325, 14 - i * 0.26, 0.04, 0.035, shadow)
  }
}

function palace(b) {
  b.box(0, 6.25, 0, 31.25, 12.4, 17, cream, 'stone')
  for (const [y, h, w, d, col] of [
    [0.27, 0.54, 31.92, 17.52, shadow],
    [0.72, 0.37, 31.7, 17.4, sill],
    [6.42, 0.21, 31.5, 17.17, sill],
    [10.96, 0.31, 31.67, 17.44, cream],
    [11.31, 0.16, 31.69, 17.48, sill],
    [11.74, 0.34, 32, 17.79, cream],
    [12.42, 0.16, 31.81, 17.65, sand],
    [12.56, 0.12, 31.86, 17.7, shadow],
  ]) {
    b.box(0, y, 0, w, h, d, col)
  }
  b.box(0, 12.66, 0, 30.9, 0.1, 16.9, 0x515653)
  for (let i = 0; i < 4; i++) {
    b.axis = (i * PI) / 2
    const z = i % 2 ? 15.625 : 8.5
    const bays = i % 2 ? [-6.1, -3.05, 0, 3.05, 6.1] : [-13.6, -10.95, -8.3, 8.3, 10.95, 13.6]
    for (const x of bays) {
      sash(b, x, 3.58, z, 1.47, 4.4)
      sash(b, x, 8.64, z, 1.42, 3.22)
    }
    if (i % 2 === 0) portico(b)
    const railWidth = i % 2 ? 15.6 : 29.9
    b.box(0, 13, z - 0.15, railWidth, 0.11, 0.16, shadow)
    const bars = Math.round(railWidth / 0.37)
    for (let j = 1; j < bars; j++)
      b.box((j / bars - 0.5) * railWidth, 12.78, z - 0.15, 0.048, 0.4, 0.07, bronze)
    for (const u of [-1, 1]) {
      const corner = u * (i % 2 ? 7.95 : 15.05)
      b.box(corner, 6.06, z + 0.1, 0.88, 10.28, 0.27, sand, 'stone')
      for (let j = 0; j < 4; j++) {
        const x = u * (i % 2 ? 7.8 - j * 2.23 : 14.95 - j * 4.21)
        b.box(x, 12.85, z - 0.09, 0.74, 0.61, 0.72, sill)
        b.add('trim', cream, new T.SphereGeometry(0.39, 12, 8), x, 13.4, z - 0.09)
      }
    }
  }
  b.axis = 0
  b.box(0, 14.92, 0, 13.4, 4.64, 10.8, cream, 'stone')
  b.box(0, 16.94, 0, 13.82, 0.18, 11.22, sill)
  b.box(0, 17.24, 0, 14.18, 0.4, 11.48, cream)
  b.box(0, 17.48, 0, 14.23, 0.09, 11.51, shadow)
  for (let i = 0; i < 4; i++) {
    b.axis = (i * PI) / 2
    for (const x of [-3.63, 0, 3.63]) sash(b, x, 14.95, i % 2 ? 6.7 : 5.4, 1.37, 2.23)
  }
  b.axis = 0
  b.column(0, 0, 17.51, 17.99, 3.28, 3.16, sill)
  b.column(0, 0, 17.96, 21.45, 2.16, 2.16, 0x625644)
  for (let i = 0; i < 12; i++) {
    const a = (i * PI) / 6,
      x = 2.74 * cos(a),
      z = 2.74 * sin(a)
    b.column(x, z, 17.95, 21.24, 0.235, 0.2, cream)
    b.column(x, z, 21.08, 21.36, 0.28, 0.35, cream)
  }
  b.column(0, 0, 21.32, 21.65, 3.28, 3.38, cream)
  b.column(0, 0, 21.65, 21.84, 3.51, 3.51, shadow)
  b.column(0, 0, 21.84, 22.18, 2.81, 1.15, bronze, 'brass')
  b.column(0, 0, 22.18, 22.8, 1.08, 0.98, gilt, 'brass')
  b.column(0, 0, 22.8, 38.96, 0.83, 0.046, gilt, 'brass')
  for (let i = 0; i < 10; i++) {
    const a = (PI * i) / 5
    b.beam(
      [0.812 * cos(a), 22.82, 0.812 * sin(a)],
      [0.09 * cos(a), 38.1, 0.09 * sin(a)],
      0.028,
      0xffda71,
      'brass',
    )
  }
  b.add('brass', 0xffdb82, new T.SphereGeometry(0.061, 10, 6), 0, 38.939, 0)
}

function fold(b) {
  const span = 9.5,
    base = 10.56,
    ridge = 13,
    slope = (ridge - base) / (span / 2)
  const height = (x) => ridge - Math.abs(x) * slope
  const eave = 8.5,
    face = 7.94
  b.box(0, 0.25, 0, 37.98, 0.5, 16.43, 0xb9bfc0)
  for (const turn of [0, PI]) {
    b.axis = turn
    for (let i = 0; i < 4; i++) {
      const x = span * (i - 1.5)
      // The roof folds soften at the centre spine. The edge remains a deep pleat.
      for (const side of [-1, 1]) {
        const x1 = x + (side * span) / 2
        const roof = (t, rear) => [
          x + (side * t * span) / 2,
          rear ? 12.54 - t * 1.2 : ridge - t * (ridge - base),
          rear ? 0 : eave,
        ]
        for (let k = 0; k < 6; k++) {
          const l = k / 6,
            r = (k + 1) / 6
          b.quad(roof(l, false), roof(r, false), roof(r, true), roof(l, true), side === 1 ? 0xe3e9ea : white)
          b.beam(roof(l, false), roof(l, true), 0.024, 0xb6bec2)
        }
        b.quad([x, ridge, eave], [x1, base, eave], [x1, base - 0.23, eave], [x, ridge - 0.23, eave], white)
        b.quad(
          [x, ridge - 0.23, eave],
          [x1, base - 0.23, eave],
          [x1, base - 0.23, face],
          [x, ridge - 0.23, face],
          0x889998,
        )
        b.beam([x, ridge - 0.05, eave], [x1, base - 0.05, eave], 0.062, white)
      }
      const n = 10
      for (let k = 0; k < n; k++) {
        const a = span * (k / n - 0.5),
          d = a + span / n
        const glass = [0x0e2538, 0x1a3042, 0x192835, 0x102a39][(i + k) % 4]
        b.quad(
          [x + a, 0.5, face],
          [x + d, 0.5, face],
          [x + d, height(d) - 0.22, face],
          [x + a, height(a) - 0.22, face],
          glass,
          'glass',
        )
        const ph = height(a) - 0.74
        b.box(x + a, ph / 2 + 0.5, face + 0.07, 0.083, ph, 0.23, k === 0 ? 0x617079 : 0xc1cbd1)
      }
      for (const h of [1.1, 3.82, 6.53, 8.87]) b.box(x, h, face + 0.024, span, 0.062, 0.09, 0x344958)
      if (i === 1 || i === 2) {
        b.box(x, 1.95, face + 0.16, 3.83, 3.1, 0.12, 0x13222e, 'glass')
        b.box(x, 3.56, face + 0.37, 4, 0.15, 0.96, white)
        for (const d of [-1.86, 0, 1.86]) b.box(x + d, 2, face + 0.244, 0.12, 2.93, 0.095, 0xb6bcb9)
        for (const d of [-0.17, 0.17]) b.box(x + d, 1.69, face + 0.38, 0.043, 0.68, 0.065, gilt, 'brass')
        for (const d of [-1.63, 1.63]) {
          b.beam([x + d, 3.63, face + 0.79], [x + d, 4.47, face + 0.05], 0.026, bronze, 'brass')
          b.box(x + d, 3.465, face + 0.51, 0.21, 0.044, 0.43, 0xffe2a9, 'warm')
        }
        for (let j = 0; j < 3; j++)
          b.box(
            x,
            0.084 + j * 0.16,
            face + 0.84 - j * 0.28,
            4.38 - j * 0.14,
            0.17,
            1.48 - j * 0.52,
            sill,
            'stone',
          )
      }
    }
    // Each inverted fork flows out of the pier on a continuous curve.
    for (let i = 0; i <= 4; i++) {
      const x = span * (i - 2)
      b.box(x, base / 2, 8.18, 0.43, base - 0.18, 0.56, white)
      for (const sign of [-1, 1]) {
        if ((i === 0 && sign === -1) || (i === 4 && sign === 1)) continue
        // The upper end of the arc meets the sloping soffit tangentially.
        const curve = (t) => {
          const dx = 0.215 + 2.06 * t * t
          return [x + sign * dx, base + slope * dx - 0.28 - 1.82 * (1 - t) ** 2]
        }
        for (let k = 0; k < 12; k++) {
          const [xa, ya] = curve(k / 12),
            [xb, yb] = curve((k + 1) / 12)
          const ta = base + slope * Math.abs(xa - x) - 0.09,
            tb = base + slope * Math.abs(xb - x) - 0.09
          b.quad([xa, ya, 8.46], [xb, yb, 8.46], [xb, tb, 8.46], [xa, ta, 8.46], white)
          b.quad([xa, ya, 8.46], [xb, yb, 8.46], [xb, yb, 7.93], [xa, ya, 7.93], 0xb2bebb)
        }
      }
    }
    b.axis += PI / 2
    for (const side of [-1, 1]) {
      b.quad(
        [0, 0.5, 18.94],
        [side * 8.5, 0.5, 18.94],
        [side * 8.5, base, 18.94],
        [0, 11.34, 18.94],
        0x183046,
        'glass',
      )
      b.beam([0, 11.34, 19], [side * 8.5, base, 19], 0.12, white)
      for (let k = 0; k < 8; k++) {
        const ph = 10.84 - ((11.34 - base) * (k + 0.5)) / 8.5
        b.box(side * (k + 0.5), ph / 2 + 0.48, 19, 0.089, ph, 0.12, 0xc3cec8)
      }
    }
  }
}

export function buildHalls(scene, buildings) {
  const std = (props) => new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, ...props })
  const materials = {
    stone: masonryFinish(),
    trim: std({ roughness: 0.67 }),
    glass: exteriorGlass(),
    warm: new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
    brass: std({ roughness: 0.3, metalness: 0.68 }),
  }
  for (const { x, z, w, d, h, style } of buildings) {
    if (style !== 'spire' && style !== 'fold') continue
    const b = new Workshop(),
      group = new T.Group()
    if (style === 'spire') {
      palace(b)
      group.name = '金穗会馆'
      group.scale.set(w / 32, h / 39, d / 21)
    } else {
      fold(b)
      group.name = '折翼厅'
      group.rotation.y = Math.PI / 2
      group.scale.set(d / 38, h / 13, w / 17)
    }
    group.position.set(x, 0, z)
    b.finish(group, materials)
    scene.add(group)
  }
}

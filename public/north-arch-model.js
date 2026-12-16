import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bridgeFinish, paving, station } from './bridge-finishes.js'
import { northArch, northHeight, northPoint, northSoffit } from './north-arch.js'

const { from, to, d, radius } = northArch
const width = to - from
const half = d / 2
const white = 0xf7f6ef
const trim = 0xd8dfe1
const dark = 0x39414b
const glow = [1.55, 1.22, 0.79]

// Coordinates on every surface are measured along the tram normal. The
// road still follows its original curve, including the short southern leg.
function surface() {
  const geometry = new T.PlaneGeometry(width, d, width * 4, 14).rotateX(-Math.PI / 2)
  const { position: p, uv } = geometry.attributes
  const lateral = []
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + (from + to) / 2
    const offset = p.getZ(i)
    const [x, z] = northPoint(u, offset)
    const [distance, side] = station(x, z)
    uv.setXY(i, distance, Math.sign(offset) * side)
    lateral.push(offset)
    p.setXYZ(i, x, northHeight(u) + 0.022, z)
  }
  geometry.setAttribute('lateral', new T.Float32BufferAttribute(lateral, 1))
  geometry.computeVertexNormals()
  const mesh = new T.Mesh(geometry, paving(northArch))
  mesh.receiveShadow = true
  mesh.name = northArch.name + ' · 铺装'
  return mesh
}

export function buildNorthArch(scene, blockers) {
  const pieces = []
  function add(geometry, color, light = [0, 0, 0]) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    const p = g.attributes.position
    const rgb = new Float32Array(p.count * 3)
    const wash = new Float32Array(p.count * 3)
    const tint = new T.Color(color)
    for (let i = 0; i < p.count; i++) {
      const [x, z] = northPoint(p.getX(i), p.getZ(i))
      p.setXYZ(i, x, p.getY(i), z)
      tint.toArray(rgb, 3 * i)
      wash.set(light, 3 * i)
    }
    g.deleteAttribute('uv')
    g.setAttribute('color', new T.BufferAttribute(rgb, 3))
    g.setAttribute('wash', new T.BufferAttribute(wash, 3))
    g.computeVertexNormals()
    pieces.push(g)
  }
  function strip(a, b, z, depth, bottom, top, color, light, arc = false) {
    const n = arc ? 128 : Math.ceil((b - a) * 2)
    const g = new T.BoxGeometry(1, 1, depth, n)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const t = p.getX(i) + 0.5
      const u = a + (b - a) * (arc ? (1 - Math.cos(Math.PI * t)) / 2 : t)
      p.setXYZ(i, u, p.getY(i) < 0 ? bottom(u) : top(u), z + p.getZ(i))
    }
    add(g, color, light)
  }
  const at = (level) => (u) => northHeight(u) + level
  const soil = () => -0.52
  const base = at(-0.31)
  // The structural barrel sits behind the pierced cheeks. Leave a shadow
  // recess inside each roundel rather than painting a disc on the front.
  strip(from, to, 0, d - 0.07, at(-0.32), at(0.004), trim)
  strip(from, -radius, 0, d - 1.45, soil, base, 0x9ba6a8)
  strip(radius, to, 0, d - 1.45, soil, base, 0x9ba6a8)
  // End the soffit exactly at each cheek. Overlap would put two curved
  // surfaces on the same plane in the head-on view from the carriage.
  const cheek = 0.62
  strip(-radius, radius, 0, d - 2 * cheek, northSoffit, base, 0xeae8de, [0.16, 0.124, 0.088], true)
  const wing = 12
  const face = new T.Shape()
  face.moveTo(-wing, -0.25)
  face.lineTo(-radius, -0.25)
  for (let i = 0; i <= 128; i++) {
    const u = -radius * Math.cos((Math.PI * i) / 128)
    face.lineTo(u, northSoffit(u))
  }
  face.lineTo(radius, -0.25)
  face.lineTo(wing, -0.25)
  for (let i = wing; i >= -wing; i -= 0.25) face.lineTo(i, northHeight(i) - 0.14)
  face.closePath()
  const circles = []
  for (const sign of [-1, 1]) {
    for (const [offset, r] of [
      [8.14, 0.66],
      [10.05, 0.39],
    ]) {
      const x = sign * offset
      const y = northHeight(x) - 1.34
      const path = new T.Path()
      path.absarc(x, y, r, 0, 2 * Math.PI, true)
      face.holes.push(path)
      circles.push([x, y, r])
    }
  }
  for (const sign of [-1, 1]) {
    const edge = sign * half
    const fascia = new T.ExtrudeGeometry(face, { depth: cheek, bevelEnabled: false, curveSegments: 18 })
    add(fascia.translate(0, 0, edge - ((sign + 1) * cheek) / 2), white)
    for (const [x, y, r] of circles) {
      add(new T.TorusGeometry(r + 0.042, 0.041, 6, 36).translate(x, y, edge), 0xffffff)
    }
    strip(
      -radius,
      radius,
      edge,
      0.165,
      (u) => northSoffit(u) + 0.02,
      (u) => northSoffit(u) + 0.22,
      0xffffff,
      [0.2, 0.17, 0.14],
      true,
    )
    // Stepped stone returns meet the wing walls at both sides of the vault.
    for (const [a, b] of [
      [from, -wing],
      [wing, to],
    ]) {
      strip(a, b, edge - sign * 0.34, 0.49, soil, base, 0xe1e3df)
      for (let i = a; i < b; i += 1) {
        const y = Math.floor((northHeight(i + 0.5) - 0.47) * 5) / 5
        if (y <= 0) continue
        strip(i + 0.008, i + 0.992, edge - sign * 0.068, 0.076, soil, () => y, 0xe9e9e2)
        strip(
          i,
          i + 1,
          edge - sign * 0.056,
          0.11,
          () => y,
          () => y + 0.055,
          white,
        )
      }
    }
    strip(from, to, edge - sign * 0.052, 0.17, at(-0.235), at(0.036), white)
    strip(from, to, edge + sign * 0.04, 0.024, at(-0.163), at(-0.113), 0xffeacc, glow)
    const rail = edge - sign * 0.11
    for (const h of [0.11, 0.46, 0.99])
      strip(from + 1, to - 1, rail, 0.115, at(h - 0.034), at(h + 0.034), h === 0.46 ? dark : trim)
    for (let i = from + 1; i <= to - 1; i += 1.6) {
      const y = northHeight(i)
      add(new T.BoxGeometry(0.083, 0.99, 0.105).translate(i, y + 0.5, rail), dark)
    }
    // Recessed strip lights and curved panel joints on the white soffit.
    const u = sign * 2.77
    for (let i = -4; i <= 4; i++) {
      const y = northSoffit(u)
      add(new T.BoxGeometry(0.26, 0.062, 1.79).translate(u, y - 0.022, i * 2.4), dark)
      add(new T.BoxGeometry(0.163, 0.034, 1.69).translate(u, y - 0.055, i * 2.4), 0xfff4dd, glow)
    }
  }
  for (let z = -9; z <= 9; z += 3)
    strip(
      -radius,
      radius,
      z,
      0.047,
      (u) => northSoffit(u) - 0.011,
      (u) => northSoffit(u) + 0.031,
      0xa6aaa8,
      undefined,
      true,
    )
  const group = new T.Group()
  group.name = '练秋湖 · ' + northArch.name
  const shell = new T.Mesh(mergeGeometries(pieces), bridgeFinish(false))
  shell.name = northArch.name + ' · 白拱与栏杆'
  shell.castShadow = shell.receiveShadow = true
  group.add(surface(), shell)
  scene.add(group)
  blockers.push(shell)
}

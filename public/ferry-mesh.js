import * as T from 'three'

const cube = new T.BoxGeometry()
const cylinder = new T.CylinderGeometry(1, 1, 1, 10)
const up = new T.Vector3(0, 1, 0)
const tint = new T.Color()
const point = new T.Vector3()

// Smooth normals within one curved panel. Separate panels keep the folds at
// the edges of the structure sharp. Both sides of thin panels are visible.
export class Panels {
  positions = []
  indices = []
  colors = []

  vertex(x, y, z) {
    this.positions.push(x, y, z)
    this.colors.push(tint.r, tint.g, tint.b)
  }

  sheet(color, across, along, at) {
    tint.set(color)
    const width = across + 1
    for (let j = 0; j <= along; j++) {
      for (let i = 0; i <= across; i++) {
        const k = this.positions.length / 3
        this.vertex(...at(i / across, j / along))
        if (i && j) this.indices.push(k - width - 1, k - width, k - 1, k - 1, k - width, k)
      }
    }
  }

  patch(color, a, b, c, d) {
    this.sheet(color, 1, 1, (u, v) => (v ? (u ? c : d) : u ? b : a))
  }

  shape(color, geometry, x, y, z, rotation, dims) {
    const start = this.positions.length / 3
    const vertices = geometry.attributes.position
    tint.set(color)
    for (let i = 0; i < vertices.count; i++) {
      point.fromBufferAttribute(vertices, i)
      if (dims) point.multiply(dims)
      if (rotation) point.applyQuaternion(rotation)
      this.vertex(x + point.x, y + point.y, z + point.z)
    }
    if (geometry.index) for (const i of geometry.index.array) this.indices.push(start + i)
    else for (let i = 0; i < vertices.count; i++) this.indices.push(start + i)
  }

  box(color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    const rotation = rx || ry || rz ? new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)) : null
    this.shape(color, cube, x, y, z, rotation, new T.Vector3(w, h, d))
  }

  rod(color, from, to, radius, endRadius = radius, sides = 10) {
    const a = new T.Vector3(...from),
      b = new T.Vector3(...to)
    const dir = b.clone().sub(a),
      length = dir.length()
    const rotation = new T.Quaternion().setFromUnitVectors(up, dir.normalize())
    const body =
      radius === endRadius && sides === 10
        ? cylinder
        : new T.CylinderGeometry(endRadius / radius, 1, 1, sides)
    const center = a.lerp(b, 0.5)
    this.shape(color, body, center.x, center.y, center.z, rotation, new T.Vector3(radius, length, radius))
  }

  // The section does not repeat its first point. Rings have a continuous
  // normal at the join, unlike the cut edges of a partial sheet.
  loft(color, sections, count, at, capped = true) {
    tint.set(color)
    const first = this.positions.length / 3
    for (const section of sections) {
      const row = this.positions.length / 3
      for (let i = 0; i < count; i++) {
        this.vertex(...at(section, (Math.PI * 2 * i) / count))
        if (row === first) continue
        const a = row + i,
          b = row + ((i + 1) % count)
        this.indices.push(a - count, b - count, a, a, b - count, b)
      }
    }
    if (!capped) return
    for (const atStart of [true, false]) {
      const row = this.positions.length / 3
      const offset = atStart ? first : row - 2 * count
      for (let i = 0; i < count; i++) {
        const k = 3 * (offset + i)
        this.vertex(this.positions[k], this.positions[k + 1], this.positions[k + 2])
      }
      for (let i = 1; i < count - 1; i++) {
        if (atStart) this.indices.push(row, row + i + 1, row + i)
        else this.indices.push(row, row + i, row + i + 1)
      }
    }
  }

  // Finish the current run of vertices before switching projections.
  unwrap(project) {
    this.uv ??= []
    for (let i = (this.uv.length / 2) * 3; i < this.positions.length; i += 3) {
      this.uv.push(...project(point.fromArray(this.positions, i)))
    }
  }

  geometry() {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    if (this.uv) geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    // Preserve sRGB-derived blues near black without storing three floats.
    const vertexColors = Uint16Array.from(this.colors, (c) => Math.round(65535 * c))
    const normal = Int16Array.from(geometry.attributes.normal.array, (n) => Math.round(32767 * n))
    geometry.setAttribute('color', new T.Uint16BufferAttribute(vertexColors, 3, true))
    geometry.setAttribute('normal', new T.Int16BufferAttribute(normal, 3, true))
    geometry.computeBoundingSphere()
    return geometry
  }
}

export const ivory = 0xe2e6e4
export const cool = 0xc5d0d8
export const cobalt = 0x153d5f
export const slate = 0x2a4154
export const alloy = 0xa3b5bd
export const night = 0x11212e
export const orange = 0xf6651e
export const honey = 0xffb947
export const cream = 0xffedc3

export const sides = [-1, 1]
export const { PI, sin, cos } = Math
export const { lerp } = T.MathUtils

// An aircraft's two sides need opposite lettering directions.
export function number07(skin, ink, at) {
  const w = 0.14
  for (const [x0, y0, x1, y1] of [
    [0, 0, w, 1],
    [0.51, 0, 0.51 + w, 1],
    [w, 0, 0.51, w],
    [w, 1 - w, 0.51, 1],
    [0.8, 1 - w, 1.45, 1],
  ])
    skin.sheet(ink, 2, 4, (u, v) => at(lerp(x0, x1, u), lerp(y0, y1, v)))
  skin.sheet(ink, 2, 4, (u, v) => at(0.97 + 0.165 * u + 0.315 * v, (1 - w) * v))
}

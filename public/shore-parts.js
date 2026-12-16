import * as T from 'three'
import { platformPoint } from './paths.js'

const paint = new T.MeshStandardMaterial({ roughness: 0.57, metalness: 0.12 })
const glow = new T.MeshBasicMaterial()
const box = new T.BoxGeometry()
const drum = new T.CylinderGeometry(0.5, 0.5, 1, 12)

// Keep the bridge, track and moving carriages in separate local spaces. Each
// uses a handful of GPU batches irrespective of its number of individual parts.
export class Kit {
  constructor(name) {
    this.name = name
    this.parts = {}
    this.part = new T.Object3D()
  }

  piece(kind, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    this.part.position.set(x, y, z)
    this.part.scale.set(w, h, d)
    this.part.rotation.set(rx, ry, rz)
    this.part.updateMatrix()
    ;(this.parts[kind] ??= []).push([this.part.matrix.clone(), color])
  }

  box(...args) {
    this.piece('box', ...args)
  }
  drum(...args) {
    this.piece('drum', ...args)
  }
  glow(...args) {
    this.piece('glow', ...args)
  }

  // Local X follows the beam. The vertical and lateral dimensions are
  // independent of the slope, including on the curved bracket at each stop.
  beam(color, a, b, h, w, kind = 'box') {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z
    this.piece(
      kind,
      color,
      (a.x + b.x) / 2,
      (a.y + b.y) / 2,
      (a.z + b.z) / 2,
      Math.hypot(dx, dy, dz) + 0.004,
      h,
      w,
      0,
      Math.atan2(-dz, dx),
      Math.atan2(dy, Math.hypot(dx, dz)),
    )
  }

  finish(scene, custom = {}) {
    const group = new T.Group()
    group.name = this.name

    for (const [kind, list] of Object.entries(this.parts)) {
      if (!list.length) continue
      const geometry = custom[kind]?.geometry ?? (kind === 'drum' || kind === 'glow' ? drum : box)
      const mat = custom[kind]?.material ?? (kind === 'glow' ? glow : paint)
      const mesh = new T.InstancedMesh(geometry, mat, list.length)
      const tint = new T.Color()
      list.forEach(([matrix, color], i) => {
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, tint.set(color))
      })
      mesh.castShadow = custom[kind]?.castShadow ?? (kind !== 'glow' && kind !== 'reed')
      mesh.receiveShadow = kind !== 'glow'
      mesh.name = this.name + ' · ' + kind
      group.add(mesh)
    }
    scene.add(group)
    return group
  }
}

// Keep the same origin and chainage as the simulation. A centred tangent
// removes the jumps in the outward normal at the route's polyline vertices.
export function frameAt(point, s, span = 2.6) {
  const p = point(s),
    a = point(s - span),
    b = point(s + span)
  const k = 1 / Math.hypot(b.x - a.x, b.z - a.z)
  return { x: p.x, z: p.z, dx: (b.x - a.x) * k, dz: (b.z - a.z) * k, s }
}

export function at(p, offset, height, along = 0) {
  const { x, z } = platformPoint(p, along, offset)
  return { x, y: (p.y ?? 0) + height, z }
}

// Shared vertices along the curved strips keep highlights continuous. Start
// a fresh strip at a profile break to retain the sharp fold of a rolled edge.
export class Skin {
  constructor() {
    this.xyz = []
    this.rgb = []
    this.indices = []
    this.tint = new T.Color()
  }

  sheet(path, divisions, vertex, color) {
    const n = this.xyz.length / 3,
      row = divisions + 1
    this.tint.set(color)
    for (let i = 0; i < path.length; i++) {
      for (let j = 0; j <= divisions; j++) {
        const { x, y, z } = vertex(path[i], j / divisions)
        this.xyz.push(x, y, z)
        this.rgb.push(this.tint.r, this.tint.g, this.tint.b)
        if (!i || !j) continue
        const k = n + i * row + j
        this.indices.push(k - row - 1, k - row, k - 1, k - 1, k - row, k)
      }
    }
  }

  // Profile entries contain offset, elevation and the colour to the next edge.
  profile(path, section) {
    for (let i = 1; i < section.length; i++) {
      const [a, h, tint] = section[i - 1],
        [b, k] = section[i]
      this.sheet(path, 1, (p, j) => (j ? at(p, b, k) : at(p, a, h)), tint)
    }
  }

  finish(parent, name, material, cast = true) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    const mesh = new T.Mesh(geometry, material)
    mesh.name = name
    mesh.castShadow = cast
    mesh.receiveShadow = !material.isMeshBasicMaterial
    parent.add(mesh)
    return mesh
  }
}

// Small detail batches cover only a short stretch of bank or rail. Test the
// group bounds once per frame instead of visiting its many individual pieces.
export function detailRange() {
  const entries = []
  function add(group, distance) {
    const sphere = new T.Sphere()
    for (const mesh of group.children) {
      if (mesh.isInstancedMesh) {
        mesh.computeBoundingSphere()
        sphere.union(mesh.boundingSphere)
      } else {
        mesh.geometry.computeBoundingSphere()
        sphere.union(mesh.geometry.boundingSphere)
      }
    }
    if (sphere.isEmpty()) return
    group.visible = false
    entries.push({ group, sphere, distance })
  }
  function update(position, quality) {
    const scale = quality === 'low' ? 0.68 : quality === 'medium' ? 1 : 1.28
    for (const { group, sphere, distance } of entries)
      group.visible = sphere.center.distanceToSquared(position) < (distance * scale + sphere.radius) ** 2
  }
  return { add, update }
}

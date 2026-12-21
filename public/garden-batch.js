import { stats } from './performance.js'
import * as T from 'three'
import { branchDetail, splitSpray } from './garden-branches.js'

const identity = new T.Quaternion()
const transform = new T.Matrix4()
const tint = new T.Color()

function grow(data, length) {
  const next = new Float32Array(length)
  if (data) next.set(data)
  return next
}

// Keep nearby details in contiguous metre tiles. Changing the visible tile
// set copies only those tiles to one draw per material. Only the canopy and
// its contact shading need enough GPU space to show the whole campus.
export class Batch {
  constructor(
    geometry,
    material,
    name,
    { reach, casts = false, normals = false, panorama = false, tiled = false },
  ) {
    // Pendulous willow trails already have their own segmented mesh.
    if (normals && !material.defines?.TRAILING) {
      geometry = splitSpray()
      branchDetail(material.map, name)
    }
    this.geometry = geometry
    this.material = material
    this.name = name
    this.casts = casts
    this.reach = reach
    this.normals = normals
    this.panorama = panorama
    this.tiled = tiled
    this.tile = reach > 300 ? 112 : reach < 54 ? 24 : normals ? 32 : 48
    this.cells = new Map()
  }
  add(p, size, color, rotation = identity, { normal, anchor = p } = {}) {
    // A lamp's two heads and its pole must enter the same tile together.
    const a = Math.floor(anchor.x / this.tile),
      b = Math.floor(anchor.z / this.tile)
    const key = a * 512 + b
    let cell = this.cells.get(key)
    if (!cell) {
      cell = { x: (a + 0.5) * this.tile, z: (b + 0.5) * this.tile, n: 0, capacity: 0 }
      this.cells.set(key, cell)
    }
    if (cell.n === cell.capacity) {
      cell.capacity = cell.n ? cell.n * 2 : 8
      cell.m = grow(cell.m, cell.capacity * 16)
      cell.c = grow(cell.c, cell.capacity * 3)
      if (this.normals) cell.v = grow(cell.v, cell.capacity * 3)
    }
    transform.compose(p, rotation, size).toArray(cell.m, cell.n * 16)
    tint.set(color).toArray(cell.c, cell.n * 3)
    if (this.normals) normal.toArray(cell.v, cell.n * 3)
    cell.n++
  }
  mount(scene) {
    const cells = Array.from(this.cells.values())
    if (!cells.length) return
    this.cells.clear()
    const { reach, panorama, tile } = this
    const radius = reach + tile * Math.SQRT1_2 + 4
    // The wide canopy never changes its instance data. Keep one buffer per
    // original tile so each camera (including shadows) culls independently.
    if (this.tiled) {
      for (const cell of cells) {
        const mesh = new T.InstancedMesh(this.geometry, this.material, cell.n)
        mesh.name = 'garden.' + this.name
        mesh.receiveShadow = true
        mesh.castShadow = this.casts
        mesh.instanceMatrix.array.set(cell.m.subarray(0, 16 * cell.n))
        mesh.instanceColor = new T.InstancedBufferAttribute(cell.c.slice(0, 3 * cell.n), 3)
        mesh.computeBoundingSphere()
        mesh.visible = false
        cell.m = cell.c = null
        cell.mesh = mesh
        scene.add(mesh)
      }
      return rangeUpdater(cells, reach, radius, panorama)
    }
    // The densest tiles filling a square enclosing the circular query give
    // a safe upper bound on the number of instances visible at one time.
    const maxTiles = panorama ? cells.length : (Math.ceil((2 * radius) / tile) + 1) ** 2
    cells.sort((a, b) => b.n - a.n)
    const capacity = cells.slice(0, maxTiles).reduce((s, c) => s + c.n, 0)
    const mesh = new T.InstancedMesh(this.geometry, this.material, capacity)
    mesh.name = 'garden.' + this.name
    mesh.receiveShadow = !(this.material.isMeshBasicMaterial || this.material.isShaderMaterial)
    mesh.castShadow = this.casts
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
    if (this.normals) {
      this.geometry.setAttribute(
        'crownNormal',
        new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3),
      )
    }
    const normal = this.geometry.attributes.crownNormal
    for (const c of cells) {
      if (c.n === c.capacity) continue
      c.m = c.m.slice(0, c.n * 16)
      c.c = c.c.slice(0, c.n * 3)
      if (normal) c.v = c.v.slice(0, c.n * 3)
    }
    const streams = [mesh.instanceMatrix, mesh.instanceColor]
    if (normal) streams.push(normal)
    for (const stream of streams) stream.setUsage(T.DynamicDrawUsage)
    mesh.visible = false
    mesh.count = 0
    mesh.frustumCulled = false
    scene.add(mesh)
    return rangeUpdater(cells, reach, radius, panorama, () => {
      let count = 0
      for (const c of cells) {
        if (!c.active) continue
        mesh.instanceMatrix.array.set(c.m, count * 16)
        mesh.instanceColor.array.set(c.c, count * 3)
        if (normal) normal.array.set(c.v, count * 3)
        count += c.n
      }
      mesh.visible = count !== 0
      mesh.count = count
      if (!count) return
      for (const stream of streams) {
        stats?.sample('vegetationBytes', count * stream.itemSize * stream.array.BYTES_PER_ELEMENT)
        stream.clearUpdateRanges()
        stream.addUpdateRange(0, count * stream.itemSize)
        stream.needsUpdate = true
      }
    })
  }
}

function rangeUpdater(cells, reach, radius, panorama, repack) {
  let lastX = Infinity,
    lastZ = Infinity,
    lastY = Infinity
  return ({ x, y, z }) => {
    if ((x - lastX) ** 2 + (z - lastZ) ** 2 + (y - lastY) ** 2 < 16) return
    lastX = x
    lastY = y
    lastZ = z
    const plan = panorama && y > 520
    const radius2 = radius * radius - Math.max(0, y - 17) ** 2
    let changed = false
    for (const c of cells) {
      const active = plan || (y < reach + 17 && (c.x - x) ** 2 + (c.z - z) ** 2 <= radius2)
      if (active !== c.active) {
        c.active = active
        if (c.mesh) c.mesh.visible = active
        changed = true
      }
    }
    if (changed) repack?.()
  }
}

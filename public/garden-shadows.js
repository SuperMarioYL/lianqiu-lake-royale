import * as T from 'three'
import { fields, terrainAt } from './terrain.js'
import { Batch } from './garden-batch.js'

const lift = 0.027

// Use one instanced plane on level ground. On a slope, project the decal
// onto the exact survey triangles so broad tree shadows follow the grade.
// The outermost texels are transparent, including beyond either UV edge.
export function groundShadows(map) {
  const material = new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    opacity: 0.63,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  })
  const level = new Batch(new T.PlaneGeometry().rotateX(-Math.PI / 2), material, 'contact', {
    reach: 590,
    panorama: true,
  })
  const patches = fields.map((field) => ({ field, position: [], uv: [], index: [] }))
  function add(x, z, w, d, exteriorY) {
    const left = x - w / 2,
      right = x + w / 2,
      top = z - d / 2,
      bottom = z + d / 2
    const patch =
      exteriorY === undefined &&
      patches.find(
        ({ field }) => right > field.left && left < field.right && bottom > field.top && top < field.bottom,
      )
    const y = exteriorY ?? terrainAt(x, z) + lift
    if (patch) {
      const { field, position, uv, index } = patch
      const step = field.step
      const x0 = field.left + Math.floor((left - field.left) / step) * step
      const z0 = field.top + Math.floor((top - field.top) / step) * step
      const cols = Math.ceil((right - x0) / step) + 1
      const rows = Math.ceil((bottom - z0) / step) + 1
      const first = position.length / 3
      let curved = false
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const a = x0 + step * i,
            b = z0 + step * j
          const height = terrainAt(a, b) + lift
          if (Math.abs(height - y) > 0.005) curved = true
          position.push(a, height, b)
          uv.push((a - left) / w, (bottom - b) / d)
        }
      }
      if (curved) {
        for (let j = 0; j < rows - 1; j++) {
          for (let i = 0; i < cols - 1; i++) {
            // Skip cells outside the radial falloff, especially the corners
            // of a broad crown and the overscan around a small grass clump.
            const dx = Math.max(0, Math.abs(x0 + step * (i + 0.5) - x) - step / 2)
            const dz = Math.max(0, Math.abs(z0 + step * (j + 0.5) - z) - step / 2)
            if ((dx / w) ** 2 + (dz / d) ** 2 > 0.25) continue
            const k = first + j * cols + i
            index.push(k, k + cols, k + 1, k + 1, k + cols, k + cols + 1)
          }
        }
        return
      }
      position.length = first * 3
      uv.length = first * 2
    }
    level.add(new T.Vector3(x, y, z), new T.Vector3(w, 1, d), 0xffffff)
  }
  return {
    add,
    mount(scene) {
      for (const { position, uv, index } of patches) {
        if (!index.length) continue
        const geometry = new T.BufferGeometry()
        geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3))
        geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
        geometry.setIndex(index)
        const mesh = new T.Mesh(geometry, material)
        mesh.name = 'garden.slopeContact'
        scene.add(mesh)
      }
      patches.length = 0
      return level.mount(scene)
    },
  }
}

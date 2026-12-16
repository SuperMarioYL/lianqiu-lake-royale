import * as T from 'three'
import { Block } from './architecture.js'
import { masonryFinish } from './landmark-finishes.js'
import { trimLights } from './terraces.js'
import { borderBeds, spring, plot, stepWidth, stairTreads } from './forecourt.js'
import { terrainAt } from './terrain.js'
import { finishes } from './surfaces.js'

export function buildForecourt(scene) {
  const root = new T.Group()
  root.name = '春笋站 · 层台与花境'
  const b = new Block()
  b.x = spring.x
  b.z = spring.z
  b.axis = [spring.dx, -spring.dz]
  for (const [i, { front, back, y }] of stairTreads.entries()) {
    const t = back - front
    b.box(0, y - 0.21, front + t / 2, stepWidth, 0.42, t, 0xddcfb6, 'stone')
    b.box(0, y - 0.045, front - 0.008, stepWidth + 0.015, 0.089, 0.035, 0xf0e8d3)
    b.box(0, y + 0.003, front + 0.046, stepWidth - 0.15, 0.006, 0.038, 0x635443)
    if (i % 3 === 0) b.panel(0, y - 0.109, front - 0.002, stepWidth - 0.25, 0.028, 0xffe4b2, 'light')
  }
  let seed = 17
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const leaves = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshStandardMaterial({
      map: finishes.grass.albedo,
      roughness: 0.88,
      color: new T.Color().setScalar(3.1),
    }),
    2 * 39 * 3,
  )
  const petals = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshLambertMaterial(), 2 * 39 * 4)
  let k = 0,
    m = 0
  const obj = new T.Object3D(),
    color = new T.Color()
  function add(mesh, i, u, y, v, w, h, d, tint) {
    const [x, z] = plot(u, v)
    obj.position.set(x, y, z)
    obj.scale.set(w, h, d)
    obj.rotation.set(rnd() * 0.32, rnd() * Math.PI, rnd() * 0.14)
    obj.updateMatrix()
    mesh.setMatrixAt(i, obj.matrix)
    mesh.setColorAt(i, color.set(tint).multiplyScalar(0.81 + 0.33 * rnd()))
  }
  for (const { u, v, width, length } of borderBeds) {
    for (let j = 0; j < 39; j++) {
      const pitch = length / 39,
        x = u + (j - 19) * pitch
      const high = terrainAt(...plot(x, v + width * 0.5))
      b.box(x, high - 0.295, v, pitch + 0.001, 0.82, width, 0x968471, 'stone')
      b.box(x, high + 0.118, v, pitch + 0.002, 0.049, width + 0.05, 0xd3be9c)
      b.box(x, high + 0.15, v, pitch + 0.002, 0.04, width - 0.18, 0x584131)
      for (let n = -1; n <= 1; n++) {
        const s = 0.29 + rnd() * 0.14
        add(
          leaves,
          k++,
          x,
          high + 0.25 + 0.11 * rnd(),
          v + n * 0.38,
          s,
          s * 0.77,
          s,
          n === -1 ? 0x91ab5b : 0x6c973f,
        )
      }
      for (let n = 0; n < 4; n++) {
        add(
          petals,
          m++,
          x + 0.21 * (rnd() - 0.5),
          high + 0.55 + rnd() * 0.1,
          v + 0.82 * (rnd() - 0.5),
          0.053,
          0.064,
          0.046,
          j % 9 < 6 ? 0x9a74c9 : 0xffebe6,
        )
      }
    }
  }
  b.addTo(root, {
    stone: masonryFinish(),
    trim: new T.MeshStandardMaterial({ vertexColors: true }),
    light: trimLights(),
  })
  leaves.castShadow = leaves.receiveShadow = true
  root.add(leaves, petals)
  scene.add(root)
}

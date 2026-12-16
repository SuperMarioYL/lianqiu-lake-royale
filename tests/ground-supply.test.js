import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Color, Matrix4, PerspectiveCamera, Scene, Vector3 } from 'three'
import { createEffects } from '../public/effects.js'
import { supplySpec, supplyTiers } from '../public/supplies.js'
import { groundY, lootPoints } from '../public/world.js'

function setup() {
  const scene = new Scene()
  const camera = new PerspectiveCamera(67, 16 / 9, 0.12, 1300)
  const fx = createEffects(scene)
  const batches = scene.children.filter((node) => node.isInstancedMesh)
  assert.equal(batches.length, 4)
  const [body, lamps, halo, badges] = batches
  function tick(items, time = 0) {
    fx.update(1 / 60, time, items, camera)
  }
  return { camera, batches, body, lamps, halo, badges, tick }
}

test('single rewards keep their glyphs while multi-reward tiers have independent colours and insignia', () => {
  const { tick, batches, body, lamps, halo, badges } = setup()
  const origin = { x: 0, z: 0 }
  const items = [
    { ...origin, id: 1, kind: 'shield' },
    { ...origin, id: 2, kind: 'med', tier: 'terminal' },
    { ...origin, id: 3, kind: 'boost', tier: 'unknown' },
    { ...origin, id: 4, kind: 'shield', tier: 'ascend' },
    { ...origin, id: 5, kind: 'boost', tier: 'storage' },
  ]
  tick(items)
  assert.deepEqual(
    batches.map((m) => m.count),
    [8, 8, 5, 5],
  )
  assert.equal(body.instanceMatrix, lamps.instanceMatrix)
  const { symbol } = badges.geometry.attributes
  const { emblem } = lamps.geometry.attributes
  assert.deepEqual(Array.from(symbol.array.slice(0, 5)), [0, 1, 2, 3, 4])
  assert.deepEqual(Array.from(emblem.array.slice(0, 8)), [0, 1, 2, 3, 3, 4, 4, 4])
  const tint = new Color()
  for (const [i, item] of items.entries()) {
    const spec = supplySpec(item.tier)
    assert.equal(halo.geometry.attributes.stack.getX(i), spec.rank)
    for (const mesh of [halo, badges]) {
      mesh.getColorAt(i, tint)
      assert.equal('#' + tint.getHexString(), spec.color)
      assert.equal(mesh.material.depthWrite, false)
      assert.equal(mesh.material.depthTest, true)
    }
  }
  // The next snapshot removes the old positions and moves an item without
  // changing its id. Counts and per-instance data must shrink together.
  tick([
    { ...items[4], x: 75 },
    { ...items[3], x: 101 },
    { ...origin, id: 6, kind: 'unknown' },
  ])
  assert.deepEqual(
    batches.map((m) => m.count),
    [3, 3, 1, 1],
  )
  assert.equal(symbol.getX(0), 4)
  assert.equal(halo.instanceMatrix.getX(0), Math.fround(supplySpec('storage').scale * 1.18))
  const pose = new Matrix4()
  halo.getMatrixAt(0, pose)
  assert.ok(Math.abs(pose.elements[12] - 75) < 1e-5)
  tick([])
  assert.ok(batches.every((m) => !m.visible && m.count === 0))
})

test('tier size changes the physical module width, depth, height and actual air gaps', () => {
  const { tick, body, lamps } = setup()
  const vertex = new Vector3(),
    matrix = new Matrix4()
  function bounds(index) {
    const box = new Box3()
    for (const mesh of [body, lamps]) {
      mesh.getMatrixAt(index, matrix)
      const { position } = mesh.geometry.attributes
      for (let i = 0; i < position.count; i++) {
        box.expandByPoint(vertex.fromBufferAttribute(position, i).applyMatrix4(matrix))
      }
    }
    return box
  }
  const sizes = []
  for (const tier of supplyTiers) {
    const item = { id: 0, x: 0, z: 0, tier, kind: 'med' }
    tick([item])
    assert.equal(body.count, supplySpec(tier).rank)
    const box = bounds(0)
    let gap = 0
    for (let i = 1; i < body.count; i++) {
      const layer = bounds(i)
      gap = layer.min.y - box.max.y
      assert.ok(gap > 0.05)
      box.union(layer)
    }
    sizes.push(box.getSize(new Vector3()))
    if (body.count > 1) {
      tick([item], 0.48)
      const air = bounds(1).min.y - bounds(0).max.y
      assert.ok(Math.abs(gap - air) > 0.01)
    }
  }
  assert.ok(sizes[0].x > 0.72, 'the smallest terminal still reads at a distance')
  for (const i of [1, 2]) {
    assert.ok(sizes[i].x > 1.24 * sizes[i - 1].x)
    assert.ok(sizes[i].z > 1.24 * sizes[i - 1].z)
    assert.ok(sizes[i].y > 1.58 * sizes[i - 1].y)
  }
})

test('the largest stack clears the terrain and the projection follows all eight slope samples', () => {
  const { camera, tick, body, halo } = setup()
  const p = new Vector3(),
    matrix = new Matrix4()
  const { floorA, floorB, position } = halo.geometry.attributes
  body.geometry.computeBoundingBox()
  const { min, max } = body.geometry.boundingBox
  for (const [id, { x, z }] of lootPoints.entries()) {
    camera.position.set(x, 2, z + 4)
    const item = { x, z, id, tier: 'storage', kind: 'boost' }
    for (const t of [0, 1.2, 2.4, 3.6]) {
      tick([item], t)
      body.getMatrixAt(0, matrix)
      for (const a of [min.x, max.x])
        for (const b of [min.z, max.z]) {
          p.set(a, min.y, b).applyMatrix4(matrix)
          assert.ok(p.y > groundY(p.x, p.z), 'buried corner at ' + id)
        }
    }
    halo.getMatrixAt(0, matrix)
    for (let j = 0; j < 8; j++) {
      const dy = (j < 4 ? floorA : floorB).array[j % 4]
      p.fromBufferAttribute(position, j + 1).multiplyScalar(0.72)
      p.set(p.x, 0.72 * dy, p.y).applyMatrix4(matrix)
      const air = p.y - groundY(p.x, p.z)
      assert.ok(air > 0.02 && air < 0.08, 'projection lost contact at ' + id)
    }
  }
})

test('four fixed batches accommodate an entire pool of three-layer items and reuse the same buffers', () => {
  const { tick, batches } = setup()
  const buffers = batches.map((m) => m.instanceMatrix)
  const pool = lootPoints.map((_, id) => ({ id, x: 0, z: 0, kind: 'med', tier: 'storage' }))
  tick(pool)
  for (const [i, mesh] of batches.entries()) {
    assert.equal(mesh.count, i < 2 ? pool.length * 3 : pool.length)
    assert.equal(mesh.count, mesh.instanceMatrix.count)
  }
  tick([pool.at(-1)])
  for (const [i, mesh] of batches.entries()) {
    assert.equal(mesh.instanceMatrix, buffers[i])
    assert.equal(mesh.instanceMatrix.updateRanges[0].count, mesh.count * 16)
  }
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, Raycaster, Vector3 } from 'three'
import { buildIsland } from '../public/island.js'
import { islandBridges, isIsland, isLake, isWater } from '../public/lake.js'
import { edgeDistance2, streets } from '../public/paths.js'
import { quayTrees } from '../public/quay-trees.js'
import { buildWaterTown } from '../public/watertown.js'
import { BODY_RADIUS, buildings, free, groundY } from '../public/world.js'

test('town roofs, terraces and planted trees stay on the island', () => {
  for (const tree of quayTrees) assert.ok(isIsland(tree.x, tree.z))
  const town = buildWaterTown(new Group(), buildings)
  for (const mesh of town.children) {
    if (mesh.material.transparent) continue
    const p = mesh.geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      assert.ok(isIsland(p.getX(i), p.getZ(i)))
    }
  }
})

test('both axes of the timber crossings have a clear, level deck connected to the road', () => {
  const town = buildIsland(new Group(), buildings)
  const boards = town.children.find((mesh) => mesh.name.endsWith('wood'))
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0))
  for (const { x, z, w, d } of islandBridges) {
    const at = (u, v) => (d > w ? [x + v, z - u] : [x + u, z + v])
    const half = Math.max(w, d) / 2
    const [tx, tz] = at(half, 0)
    assert.ok(streets.some((road) => road.segments.some((e) => edgeDistance2(e, tx, tz) < e.r ** 2)))
    for (const side of [-1.8, 0, 1.8]) {
      assert.ok(isIsland(...at(-half, side)))
      assert.ok(!isLake(...at(half, side)))
      let span = 0
      let visible = 0
      for (let u = -half; u <= half; u += 0.25) {
        const [a, b] = at(u, side)
        assert.equal(groundY(a, b), 0)
        assert.ok(!isWater(a, b) && free(a, b, BODY_RADIUS))
        if (isIsland(a, b) || !isLake(a, b)) continue
        span++
        ray.ray.origin.set(a, 1, b)
        if (ray.intersectObject(boards).some((hit) => Math.abs(hit.point.y - 0.033) < 0.001)) visible++
      }
      // Each plank has a narrow seam. Sample enough cross sections to
      // distinguish those seams from a missing or incorrectly turned deck.
      assert.ok(span > 0 && visible > span * 0.8)
    }
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { Block } from '../public/architecture.js'
import { gardenRoof, parkHall } from '../public/east-terrace.js'
import { onSlopeBand } from '../public/east-site.js'
import { buildings, obstacles, free, propHeight } from '../public/world.js'
import { lotReviews } from '../public/checklist.js'
import { onRoad, trackGap } from '../public/paths.js'
import { buildingLevel, terrainAt } from '../public/terrain.js'
import { isLake } from '../public/lake.js'
import { lotView } from '../public/register-view.js'
import { alignCamera } from '../public/match-camera.js'

function exterior(lot, draw) {
  const b = new Block()
  b.x = lot.x
  b.z = lot.z
  b.face(0)
  b.offsetY = buildingLevel(lot)
  draw(b, lot)
  return b.batches
}

test('the eastern block follows the original hill and clears both road edges and the water', () => {
  const lot = buildings[120]
  assert.equal(lot.style, 'parkHall')
  assert.equal(lotReviews[lot.index].blender.primary, 'B14')
  assert.equal(lotReviews[lot.index].confidence, 'approx')
  const levels = lot.ring.map(([x, z]) => terrainAt(x, z))
  assert.ok(Math.max(...levels) - Math.min(...levels) > 3)
  assert.ok(!free(lot.x, lot.z, 0.46, terrainAt(lot.x, lot.z)))
  assert.equal(propHeight(lot.x, lot.z, Infinity, 0.46, 0), buildingLevel(lot) + lot.h)
  const meshes = exterior(lot, parkHall)
  for (const { positions, indices } of Object.values(meshes)) {
    assert.ok(indices.every((i) => i >= 0 && i < positions.length / 3))
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y, z] = positions.slice(i, i + 3)
      assert.ok(Number.isFinite(x + y + z))
      assert.ok(y <= buildingLevel(lot) + lot.h)
      assert.ok(!isLake(x, z) && !onRoad(x, z) && trackGap(x, z) > 5)
    }
  }
})

test('both blue bands clear the planting and fit all four views of the green terrace', () => {
  const lot = buildings[119]
  const { roofGlass } = exterior(lot, gardenRoof)
  const points = []
  for (let i = 0; i < roofGlass.positions.length; i += 3) {
    const p = new Vector3().fromArray(roofGlass.positions, i)
    assert.ok(!onRoad(p.x, p.z) && !isLake(p.x, p.z))
    points.push(p)
  }
  assert.ok(points.some((p) => p.y < 9) && points.some((p) => p.y > 10))
  assert.ok(!obstacles.some((o) => ['tree', 'lamp'].includes(o.kind) && onSlopeBand(o.x, o.z, o.w / 2)))
  const c = new PerspectiveCamera()
  for (const size of [
    [1440, 630],
    [360, 300],
    [475, 740],
  ])
    for (let i = 0; i < 4; i++) {
      alignCamera(c, lotView(119, size, i))
      for (const p of points) {
        const q = p.clone().project(c)
        assert.ok(Math.abs(q.x) < 0.89 && Math.abs(q.y) < 0.86 && Math.abs(q.z) < 1)
      }
    }
})

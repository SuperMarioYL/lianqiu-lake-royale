import assert from 'node:assert/strict'
import test from 'node:test'
import { Raycaster, Scene } from 'three'
import { buildings, contains } from '../public/footprints.js'
import { buildLandmarks } from '../public/landmarks.js'

test('D6 roof and footprint leave the guide’s curved courtyard and its mouth open', () => {
  const lot = buildings.find((b) => b.style === 'crescent')
  const scene = new Scene()
  buildLandmarks(scene, [lot])
  scene.updateMatrixWorld(true)
  const ray = new Raycaster()
  ray.ray.direction.set(0, -1, 0)
  const check = (x, z, covered) => {
    assert.equal(contains(lot.ring, x, z), covered, 'footprint at ' + x + ',' + z)
    ray.ray.origin.set(x, 50, z)
    assert.equal(ray.intersectObjects(scene.children).length > 0, covered, 'roof at ' + x + ',' + z)
  }

  // The two wings and the broad bend must remain distinct from the courtyard.
  for (const [x, z] of [
    [55, 134],
    [75, 176],
    [110, 155],
    [125, 102],
  ])
    check(x, z, true)
  for (const [x, z] of [
    [93, 142],
    [105, 130],
    [121, 135],
    [132, 144],
  ])
    check(x, z, false)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three'
import { arcadeOutline, arcadePiers, arcadeSoffit } from '../public/arcade-site.js'
import { buildings } from '../public/footprints.js'
import { buildPlateau } from '../public/plateau.js'
import { trackPoint, platformPoint } from '../public/paths.js'
import { lotView } from '../public/register-view.js'
import { alignCamera } from '../public/match-camera.js'

const lot = buildings.find((b) => b.style === 'arcade')

test('the roof covers both sides of a full coach and all eleven arches open to the platform', () => {
  const scene = new Scene()
  const hall = buildPlateau(scene, [lot])
  scene.updateMatrixWorld()
  const solid = hall.children.filter((o) => !o.material.transparent)
  const roof = new Raycaster(new Vector3(), new Vector3(0, 1, 0), 0, 14)
  // Survey a fixed stretch of track so moving the whole gallery off the
  // train cannot silently move the test with it.
  for (let s = 146; s <= 224; s += 2) {
    const rail = trackPoint(s)
    for (const offset of [-1.55, 0, 1.55]) {
      const { x, z } = platformPoint(rail, 0, offset)
      roof.ray.origin.set(x, 0.25, z)
      const hit = roof.intersectObjects(solid, false)[0]
      assert.ok(hit && hit.point.y > 5.1 && hit.point.y < 7, 'no clear vault at metre ' + s)
      assert.ok(Math.abs(hit.point.y - arcadeSoffit(x, z)) < 0.004)
    }
  }
  assert.equal(arcadePiers.length, 12)
  const gate = new Raycaster(new Vector3(), new Vector3(-1, 0, 0), 0, 5)
  for (const [i, pier] of arcadePiers.entries()) {
    gate.ray.origin.set(pier.x + 2.5, 1.6, pier.z)
    assert.ok(gate.intersectObjects(solid, false).length > 0)
    if (i === 0) continue
    gate.ray.origin.z = (arcadePiers[i - 1].z + pier.z) / 2
    assert.equal(gate.intersectObjects(solid, false).length, 0)
  }
})

test('all four survey views include the gallery above the track', () => {
  const camera = new PerspectiveCamera()
  for (const size of [
    [1440, 630],
    [360, 300],
    [475, 740],
  ]) {
    for (let side = 0; side < 4; side++) {
      alignCamera(camera, lotView(lot.index, size, side))
      for (const [x, z] of arcadeOutline)
        for (const y of [0, 14]) {
          const p = new Vector3(x, y, z).project(camera)
          assert.ok(Math.abs(p.x) < 0.83 && Math.abs(p.y) < 0.77 && Math.abs(p.z) < 1)
          assert.ok(((p.y + 1) * size[1]) / 2 > 60)
        }
    }
  }
})

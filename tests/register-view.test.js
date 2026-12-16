import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { alignCamera } from '../public/match-camera.js'
import { buildings } from '../public/footprints.js'
import { buildingLevel, terrainAt } from '../public/terrain.js'
import { northAlong, northOpening, northSoffit } from '../public/north-arch.js'
import { deckY } from '../public/lake.js'
import { moonOpening, moonSoffit } from '../public/viaduct.js'
import { pointAt, streets } from '../public/paths.js'
import { vehicleSpec } from '../public/fleet.js'
import { carPoints, groundY, pavementY, propHeight, trace } from '../public/world.js'
import { lotView, roadView } from '../public/register-view.js'

test('four inspection angles fit every footprint and its roof on desktop and mobile', () => {
  const camera = new PerspectiveCamera()
  for (const size of [
    [1440, 630],
    [360, 300],
    [475, 740],
  ]) {
    for (const b of buildings) {
      const base = buildingLevel(b)
      const sides = new Set()
      for (let side = 0; side < 4; side++) {
        const shot = lotView(b.index, size, side)
        alignCamera(camera, shot)
        const [x, y, z, tx, ty, tz] = shot.pose
        sides.add([Math.sign(x - tx), Math.sign(z - tz)].join(','))
        assert.equal(shot.up, undefined)
        assert.equal(camera.aspect, size[0] / size[1])
        assert.ok(ty > base && y > base + b.h)
        assert.ok(y > propHeight(x, z, Infinity, 2, pavementY(x, z)) + 2)
        assert.ok(shot.fog[1] > shot.fog[0] && shot.fog[1] < camera.far)
        for (const [u, v] of b.ring) {
          for (const h of [base, base + b.h]) {
            const p = new Vector3(u, h, v)
            assert.ok(p.distanceTo(camera.position) < shot.fog[0])
            p.project(camera)
            assert.ok(Math.abs(p.x) < 0.83 && Math.abs(p.y) < 0.77 && Math.abs(p.z) < 1)
            assert.ok(((1 + p.y) * size[1]) / 2 > 60, 'angle buttons must not cover the facade')
          }
          const ray = new Vector3(u, base + b.h + 0.2, v).sub(camera.position)
          const distance = ray.length()
          ray.normalize()
          assert.ok(
            trace(x, y, z, ray.x, ray.y, ray.z, distance) >= distance - 1e-5,
            'obstructed lot ' + b.index,
          )
        }
      }
      assert.equal(sides.size, 4)
    }
  }
})

test('overhead road shots follow distance along the polyline, with a reversible upright axis', () => {
  const size = [390, 325]
  const camera = new PerspectiveCamera()
  for (const [index, street] of streets.entries()) {
    assert.deepEqual(roadView(index, size), roadView(index, size, 0.5))
    for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
      const { x, z } = pointAt(street, fraction * street.length)
      const shot = roadView(index, size, fraction)
      const reversed = roadView(index, size, fraction, false, true)
      assert.deepEqual(shot.pose, reversed.pose)
      assert.ok(Math.abs(Math.hypot(...shot.up) - 1) < 1e-8)
      assert.ok(shot.up.every((n, i) => n === -reversed.up[i]))
      assert.deepEqual(shot.pose.slice(3, 6), [x, pavementY(x, z), z])
      assert.ok(shot.pose[1] > propHeight(x, z, Infinity, 0.3, pavementY(x, z)) + 1)
      alignCamera(camera, shot)
      const p = new Vector3(x, pavementY(x, z), z).project(camera)
      assert.ok(Math.hypot(p.x, p.y) < 1e-8 && Math.abs(p.z) < 1)
    }
  }
})

test('street-level inspection follows hills and bridge decks without entering buildings or parked cars', () => {
  let bridge = false,
    hill = false
  const size = [1024, 430]
  for (const [index, street] of streets.entries()) {
    const steps = Math.ceil(street.length / 0.5)
    for (let i = 0; i <= steps; i++) {
      const shot = roadView(index, size, i / steps, true)
      const [x, y, z] = shot.pose
      const north = street.kind !== 'boulevard' && northOpening(x, z, 0.3)
      const under = north || moonOpening(x, z, 0.3)
      const floor = under ? groundY(x, z, 0) : pavementY(x, z)
      assert.equal(shot.up, undefined)
      assert.ok(shot.pose.every(Number.isFinite))
      assert.equal(y, floor + 1.65)
      assert.ok(y > propHeight(x, z, under ? y : Infinity, 0.25, floor) + 0.1)
      if (under) {
        assert.equal(floor, 0)
        assert.ok(y + 0.1 < (north ? northSoffit(Math.abs(northAlong(x, z)) + 0.3) : moonSoffit(x)))
      }
      if (!under && deckY(x, z) > 3) bridge = true
      if (terrainAt(x, z) > 2) hill = true
      for (const [id, car] of carPoints.entries()) {
        const dx = x - car.x,
          dz = z - car.z
        const { length, width } = vehicleSpec(id)
        const local = new Vector3(dx, 0, dz).applyAxisAngle(new Vector3(0, 1, 0), car.yaw)
        assert.ok(Math.abs(local.x) > width / 2 + 0.2 || Math.abs(local.z) > length / 2 + 0.2)
      }
    }
  }
  assert.ok(bridge && hill)
})

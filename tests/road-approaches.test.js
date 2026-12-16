import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groundY, free, isWater, BODY_RADIUS } from '../public/world.js'
import { streets, pointAt, avenueZ } from '../public/paths.js'
import { bridgeAt, bridges, tramSpan } from '../public/lake.js'
import { stepPlayer } from '../public/motion.js'

// Check the actual simulation, including short streets that end beside a ramp.
test('each street centreline can be walked both ways without a step or obstruction', () => {
  for (const [index, path] of streets.entries()) {
    const steps = Math.ceil(path.length / 0.16)
    for (const dir of [1, -1]) {
      const start = pointAt(path, dir > 0 ? 0 : path.length)
      const p = { x: start.x, z: start.z, y: groundY(start.x, start.z), vy: 0, air: false }
      for (let k = 1; k <= steps; k++) {
        const s = (path.length * (dir > 0 ? k : steps - k)) / steps
        const { x, z } = pointAt(path, s)
        const dx = x - p.x,
          dz = z - p.z,
          y = p.y
        stepPlayer(
          p,
          { forward: 1, strafe: 0, yaw: Math.atan2(dx, -dz) },
          'play',
          k / 30,
          Math.hypot(dx, dz) / 5.4,
        )
        if (p.air || Math.abs(p.y - y) > 0.08 || Math.hypot(p.x - x, p.z - z) > 0.002 || isWater(x, z))
          assert.fail('street ' + index + ' discontinuity at ' + s)
      }
    }
  }
})

test('shore paths stay on the lower level outside the viaduct railings', () => {
  for (const [index, end] of [
    [21, 0],
    [78, -1],
  ]) {
    const { points, width } = streets[index]
    const [x, z] = points.at(end)
    assert.equal(bridgeAt(x, z), undefined)
    assert.ok(free(x, z, width / 2))
  }
})

test('the tram arch remains walkable just beyond both ends of its pavement', () => {
  const half = bridges.find((b) => b.bend).d / 2 + 2
  for (let x = tramSpan.from + 1; x <= tramSpan.to - 1; x += 0.25)
    for (let dz = -half; dz <= half; dz += 0.125) {
      const z = avenueZ(x) + dz
      assert.equal(groundY(x, z, 0), 0)
      assert.ok(free(x, z, BODY_RADIUS, 0), 'obstruction near ' + x + ', ' + z)
    }
})

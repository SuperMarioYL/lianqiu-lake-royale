import { board } from '../public/airborne.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arcadePiers, arcadeRoof, arcadeSoffit } from '../public/arcade-site.js'
import { track, trackPoint, tramDistance } from '../public/paths.js'
import { free, groundY, obstacles, trace } from '../public/world.js'
import { stepPlayer } from '../public/motion.js'
import { trainView, shots } from '../public/viewpoints.js'

test('the stone footings stop walkers and each bay opens onto a continuous concourse', () => {
  const supports = obstacles.filter((o) => o.kind === 'arcadePier')
  assert.equal(supports.length, arcadePiers.length)
  for (const [i, pier] of arcadePiers.entries()) {
    const { x, z } = pier
    assert.equal(free(x, z), false)
    const p = { x: x + 2.4, z, y: groundY(x + 2.4, z), vy: 0, air: false }
    assert.ok(free(p.x, p.z))
    stepPlayer(p, { forward: 1, strafe: 0, yaw: -Math.PI / 2 }, 'play', 1, 1)
    assert.ok(p.x > x + pier.w / 2 && p.x < x + 1.6)
    if (!i) continue
    // A platform lamp sits near the middle of one bay. Use the open side.
    const center = (arcadePiers[i - 1].z + z) / 2
    const lane = [center, center - 0.75, center + 0.75].find((v) => {
      const walker = { x: -111.2, z: v, y: 0, vy: 0, air: false }
      stepPlayer(walker, { forward: 1, strafe: 0, yaw: Math.PI / 2 }, 'play', 2.5, 2.5)
      return walker.x > -98 && !walker.air && walker.y === groundY(walker.x, walker.z) && walker.y >= 0
    })
    assert.notEqual(lane, undefined, 'blocked bay ' + i)
  }
})

test('the train camera passes below the gallery, including arrival before the loop resets', () => {
  let prev = trainView(tramDistance(-10))
  for (let i = -599; i <= 1500; i++) {
    const s = tramDistance(i / 60)
    const point = trackPoint(s)
    const lens = trainView(s)
    const [x, y, z] = lens
    assert.ok(Math.hypot(x - prev[0], y - prev[1], z - prev[2]) < 0.34)
    if (s > track.length) {
      const same = trainView(s - track.length)
      assert.ok(lens.every((n, j) => Math.abs(n - same[j]) < 1e-6))
    }
    const range = Math.hypot(point.x - x, 1.9 - y, point.z - z)
    const clear = trace(x, y, z, (point.x - x) / range, (1.9 - y) / range, (point.z - z) / range, range)
    assert.ok(range - clear < 0.001)
    prev = lens
  }
  const [x, y, z, a, b, c] = shots.find((shot) => shot.stop === '孔桥站').pose
  const length = Math.hypot(a - x, b - y, c - z)
  assert.equal(trace(x, y, z, (a - x) / length, (b - y) / length, (c - z) / length, length), length)
})

test('the roof keeps a landing outside but admits ground traffic through the open ends', () => {
  const p = { index: 0 }
  board(p, 0)
  Object.assign(p, { x: -110, y: 42, z: -722, flight: 'glide', open: 1, stageTime: 2 })
  const input = { forward: 1, strafe: 0, yaw: 0 }
  for (let i = 1; i <= 150; i++) stepPlayer(p, input, 'drop', i / 30, 1 / 30)
  assert.ok(!p.air && p.y === 0 && p.z > arcadeRoof.z + arcadeRoof.d / 2)
  stepPlayer(p, input, 'play', 17, 17)
  assert.ok(p.z < arcadeRoof.z - arcadeRoof.d / 2 && p.y === groundY(p.x, p.z) && !p.air)
  for (let s = 146; s < 225; s += 0.5) {
    const { x, z } = trackPoint(s)
    assert.ok(free(x, z, 1.85) && groundY(x, z) === 0)
    const roof = 20 - trace(x, 20, z, 0, -1, 0, 20)
    const ceiling = 1.6 + trace(x, 1.6, z, 0, 1, 0, 16)
    assert.ok(Math.abs(roof - arcadeRoof.h) < 0.001)
    assert.ok(Math.abs(ceiling - arcadeSoffit(x, z)) < 0.001 && ceiling > 5.1)
  }
})

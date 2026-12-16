import test from 'node:test'
import assert from 'node:assert/strict'
import { AdditiveBlending, Group, Scene, Vector3 } from 'three'
import { createBikeLight } from '../public/bike-light.js'
import { createMotorcycle } from '../public/motorcycle.js'
import { carPose } from '../public/driving.js'
import { dusk } from '../public/daylight.js'
import { wetness } from '../public/rainlight.js'
import { free, groundY, isWater } from '../public/world.js'
import { bridges } from '../public/lake.js'
import { ringRoad, pointAt } from '../public/paths.js'

function setup(t) {
  const scene = new Scene()
  const draw = createBikeLight(scene)
  const bike = createMotorcycle(10)
  const night = dusk.value,
    wet = wetness.value
  t.after(() => {
    dusk.value = night
    wetness.value = wet
  })
  dusk.value = 1
  const light = scene.children[0]
  function place(x, z, yaw = 0) {
    const { pitch, roll, y } = carPose({ id: 10, x, z, yaw })
    bike.root.position.set(x, y, z)
    bike.root.rotation.set(pitch, -yaw, roll, 'YXZ')
    bike.update(1, 16, 0, true)
    draw(bike, 0)
  }
  return { scene, bike, light, draw, place }
}

function samples(light) {
  assert.ok(light.visible)
  const { index, drawRange, attributes, boundingSphere } = light.geometry
  const { position, beam } = attributes
  assert.ok(drawRange.count > 0 && drawRange.count < 8400)
  const values = []
  const point = (i) => new Vector3().fromBufferAttribute(position, index.getX(i))
  for (let i = 0; i < drawRange.count; i += 3) {
    const a = point(i),
      b = point(i + 1),
      c = point(i + 2)
    const center = a.clone().add(b).add(c).divideScalar(3)
    assert.ok(!isWater(center.x, center.z) && free(center.x, center.z, 0.001))
    assert.ok(b.sub(a).cross(c.sub(a)).y > 0)
    assert.ok(boundingSphere.containsPoint(a))
    const lift = a.y - groundY(a.x, a.z)
    assert.ok(lift > 0.022 && lift < 0.045)
    values.push({ point: a, side: beam.getX(index.getX(i)), depth: beam.getY(index.getX(i)) })
  }
  return values
}

test('one additive road light mesh follows night, rider visibility and brake state', (t) => {
  const { scene, bike, light, draw, place } = setup(t)
  assert.equal(scene.children.length, 1)
  assert.equal(light.visible, false)
  assert.equal(light.material.blending, AdditiveBlending)
  assert.equal(light.material.depthWrite, false)
  assert.equal(light.material.depthTest, true)
  const { x, z, dx, dz } = pointAt(ringRoad, 3469)
  place(x, z, Math.atan2(dx, -dz))
  const first = samples(light)
  assert.ok(first.some((v) => v.depth > 12) && first.some((v) => v.depth < -3))
  const { uniforms } = light.material
  assert.equal(uniforms.brake.value, 0)
  bike.update(0.05, 11, 0, true)
  wetness.value = 0.91
  draw(bike, 0, bike.braking)
  assert.equal(uniforms.brake.value, 1)
  assert.equal(uniforms.wet.value, 0.91)
  bike.update(0.35, 11, 0, true)
  draw(bike, 0, bike.braking)
  assert.equal(uniforms.brake.value, 0)
  draw()
  assert.equal(light.visible, false)
  draw(bike, 0)
  draw(null)
  assert.equal(light.visible, false)
  dusk.value = 0
  draw(bike, 0)
  assert.equal(light.visible, false)
  dusk.value = 1
  bike.root.visible = false
  draw(bike, 0)
  assert.equal(light.visible, false)
})

test('beam turns in the world frame while tail follows the bike, including on a curved bridge deck', (t) => {
  const { bike, light, draw } = setup(t)
  const group = new Group()
  group.add(bike.root)
  group.rotation.y = -Math.PI / 2
  const { x: cx, z: cz } = bridges.find((b) => b.name === '连拱桥')
  group.position.set(cx, 0, cz)
  bike.root.position.y = groundY(cx, cz)
  bike.update(0.1, 16, 0, true)
  for (const steer of [-1, 1]) {
    draw(bike, steer)
    const points = samples(light)
    const center = points.filter((p) => p.side === 0)
    assert.ok(
      center.some(
        ({ point: { x, y, z } }) => x - cx > 10 && (z - cz) * steer > 1.6 && y < bike.root.position.y,
      ),
    )
    assert.ok(center.some(({ point: { x, z } }) => x - cx < -3 && Math.abs(z - cz) < 0.01))
  }
  bike.update(0.5, 16, 1, true)
  draw(bike)
  assert.ok(samples(light).some(({ point: { x, z }, side }) => x - cx > 8 && z - cz > 0.7 && side === 0))
})

test('light stops at the waterline and at a wall, then recovers when the bike moves', (t) => {
  const { light, place } = setup(t)
  // Open water in the northern inlet and the 5 m wall immediately ahead
  // of the lane at z=-440. The shore and wall are independent obstructions.
  assert.ok(isWater(210, -895))
  assert.ok(!free(-244, -445, 0.01))
  for (const [x, z] of [
    [210, -890],
    [-244, -440],
  ]) {
    place(x, z)
    const forward = samples(light).filter((p) => p.depth > 0)
    assert.ok(forward.length > 0)
    assert.ok(forward.every(({ point }) => point.z > z - 4.8))
  }
  place(-80.2, 58.2, Math.PI / 4)
  assert.ok(samples(light).some((p) => p.depth > 10))
})

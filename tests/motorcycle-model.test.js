import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Group, PerspectiveCamera, Raycaster, Vector3 } from 'three'
import { createMotorcycle } from '../public/motorcycle.js'
import { motorcycleSteeringTangent, vehicleSpec } from '../public/fleet.js'
import { footrest, frontHub, handleGrip, rearHub, saddle } from '../public/motorcycle-fit.js'

const closeTo = (a, b, e) => assert.ok(Math.abs(a - b) < e, a + ' vs ' + b)
const bounds = (model) => {
  model.root.updateMatrixWorld(true)
  const result = new Box3()
  model.root.traverseVisible((obj) => {
    if (obj.isMesh && obj.name !== 'roadContact') result.expandByObject(obj, true)
  })
  return result
}

test('four electric bikes share indexed parts and retain the specified proportions and mounting points', () => {
  const bikes = [8, 9, 10, 11].map(createMotorcycle)
  const color = new Set()
  for (const bike of bikes) {
    const box = bounds(bike),
      size = box.getSize(new Vector3())
    const spec = vehicleSpec(8)
    closeTo(size.z, spec.length, 0.001)
    closeTo(size.x, spec.width, 0.001)
    closeTo(size.y, spec.height, 0.001)
    closeTo(box.min.y, 0, 0.0001)
    closeTo(rearHub[2] - frontHub[2], spec.wheelbase, 0.0001)
    const panel = bike.root.getObjectByName('shell')
    color.add(panel.material.color.getHex())
    assert.ok(panel.geometry === bikes[0].root.getObjectByName('shell').geometry)
    const ray = new Raycaster()
    for (const anchor of [saddle, footrest(-1), footrest(1)]) {
      const point = new Vector3(...anchor)
      ray.set(point.clone().add(new Vector3(0, 0.05, 0)), new Vector3(0, -1, 0))
      const hits = ray.intersectObject(bike.root.getObjectByName('bikeBody'))
      assert.ok(
        hits.some((hit) => hit.point.distanceTo(point) < 0.0015),
        'missing anchor ' + anchor,
      )
    }
  }
  assert.equal(color.size, 4)
})

test('the raked fork rolls toward the steering arc and both grips stay in the rider frame', () => {
  const { root, mount, update } = createMotorcycle()
  const stem = root.getObjectByName('steering')
  const front = root.getObjectByName('frontWheel')
  const back = root.getObjectByName('rearWheel')
  for (const speed of [0, 3.5, 18, 25, -3]) {
    for (const steer of [-1, -0.45, 0, 0.45, 1]) {
      update(0.75, speed, steer, true)
      root.updateMatrixWorld(true)
      const forkNormal = new Vector3(1, 0, 0).applyQuaternion(stem.quaternion)
      closeTo(forkNormal.z / forkNormal.x, motorcycleSteeringTangent(speed, steer), 1e-7)
      for (const side of [-1, 1]) {
        const actual = new Vector3(...handleGrip(side)).applyMatrix4(stem.children[0].matrixWorld)
        const rider = new Vector3(...handleGrip(side, mount.userData.steeringAngle)).applyMatrix4(
          mount.matrixWorld,
        )
        assert.ok(actual.distanceTo(rider) < 1e-7)
      }
      if (speed > 10 && steer) assert.ok(mount.rotation.z * steer < 0)
      for (const wheel of [front, back]) {
        closeTo(new Box3().expandByObject(wheel, true).min.y, 0, 0.0006)
      }
    }
  }
})

test('a parked motorcycle deploys its side stand and discards it while riding', () => {
  const bike = createMotorcycle(11)
  const stand = bike.root.getObjectByName('sideStand')
  for (let i = 0; i < 120; i++) bike.update(1 / 60, 0, 0, false)
  bounds(bike)
  assert.ok(stand.visible && bike.mount.rotation.z > 0.08)
  closeTo(new Box3().expandByObject(stand, true).min.y, 0, 0.004)
  for (let i = 0; i < 90; i++) bike.update(1 / 60, 12, 0, true)
  assert.equal(stand.visible, false)
  closeTo(bike.mount.rotation.z, 0, 1e-5)
  const front = bike.root.getObjectByName('frontWheel')
  const back = bike.root.getObjectByName('rearWheel')
  assert.ok(Math.abs(front.rotation.x - back.rotation.x) > 0.02)
})

test('distance switching preserves the passenger mount, and lamp state is per vehicle', () => {
  const camera = new PerspectiveCamera(90, 1, 0.12, 300)
  const first = createMotorcycle(8),
    second = createMotorcycle(8)
  const rider = new Group()
  first.mount.add(rider)
  const checked = new Set()
  for (const [distance, near] of [
    [0, true],
    [18, false],
    [14, false],
    [10, true],
    [14, true],
  ]) {
    camera.position.set(0, 0, distance)
    first.update(0.1, 18, 0, true, camera)
    assert.equal(first.root.getObjectByName('bikeBody').visible, near)
    assert.equal(first.root.getObjectByName('bikeDistant').visible, !near)
    let passenger = false,
      draws = 0,
      triangles = 0
    first.root.traverseVisible((obj) => {
      if (obj === rider) passenger = true
      if (!obj.isMesh) return
      draws++
      const g = obj.geometry
      triangles += g.index.count / 3
      if (checked.has(g)) return
      checked.add(g)
      const { position, normal } = g.attributes
      assert.ok(g.index.array.every((i) => i < position.count))
      assert.ok(position.array.every(Number.isFinite))
      const n = new Vector3()
      for (let i = 0; i < normal.count; i++) closeTo(n.fromBufferAttribute(normal, i).length(), 1, 0.001)
    })
    assert.ok(passenger)
    assert.ok(near ? triangles < 55000 && draws <= 14 : triangles < 4000 && draws <= 3)
    const size = bounds(first).getSize(new Vector3())
    const spec = vehicleSpec(8)
    closeTo(size.y, spec.height, 0.01)
    closeTo(size.z, spec.length, 0.025)
    closeTo(size.x, spec.width, 0.025)
  }
  const lamp = (bike) => bike.root.getObjectByName('lamps').material
  assert.ok(lamp(first).emissiveIntensity > lamp(second).emissiveIntensity)
})

test('turn signals, brake lights and the speedometer follow independent circuits', () => {
  const bike = createMotorcycle(10)
  const lamps = bike.root.getObjectByName('lamps')
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' }
  lamps.material.onBeforeCompile(shader)
  const {
    signals: { value: blink },
    speedDisplay: { value: readout },
  } = shader.uniforms
  const { segment } = lamps.geometry.attributes
  const codes = new Set(segment.array)
  for (let code = -2; code <= 32; code++) assert.ok(codes.has(code))
  bike.update(0.16, 20, -1, true)
  // 20 m/s becomes 72 km/h, shown as the segment masks for 7 and 2.
  assert.deepEqual([readout.x, readout.y], [7, 91])
  assert.equal(readout.w, 0)
  assert.ok(blink.x > blink.y)
  bike.update(0.29, 20, -1, true)
  assert.ok(blink.x < blink.y)
  bike.update(0.05, 15, 0, true)
  assert.equal(readout.w, 1)
  assert.equal(blink.x, blink.y)
  bike.update(0.31, 15, 1, true)
  assert.equal(readout.w, 0)
  assert.ok(blink.x < blink.y)
  bike.update(0.01, -3, 0, true)
  assert.deepEqual([readout.x, readout.y], [6, 6])
})

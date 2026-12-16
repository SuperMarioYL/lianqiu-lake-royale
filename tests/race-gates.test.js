import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Matrix4, PerspectiveCamera, Scene, Triangle, Vector3 } from 'three'
import { createRaceGates } from '../public/race-gates.js'
import { gateModel } from '../public/race-gate-model.js'
import { courses } from '../public/courses.js'
import { dusk } from '../public/daylight.js'
import { avenueZ } from '../public/paths.js'
import { groundY, obstacles } from '../public/world.js'
import { tramSoffit } from '../public/viaduct.js'

function fixture() {
  const route = {
    id: 37,
    name: '月亮桥',
    radius: 4.6,
    gates: [-26, 0, 26].map((x) => ({ x, z: 0, y: groundY(x, 0), yaw: Math.PI / 2 })),
  }
  const scene = new Scene()
  const gates = createRaceGates(scene, [route])
  const camera = new PerspectiveCamera()
  const me = { x: -38, y: 5.6, z: 0, alive: true, race: null }
  camera.position.set(me.x - 4, me.y + 2, 0)
  const visible = () => scene.children.filter((node) => node.isGroup && node.visible)
  return { gates, camera, me, visible, scene, route }
}

test('free roam shows only a nearby start and clears it for flight, death and remote views', () => {
  const { gates, camera, me, visible } = fixture()
  gates.update(0, camera, me)
  assert.deepEqual(
    visible().map((o) => o.userData.mode),
    ['idle'],
  )
  for (const patch of [{ x: 120 }, { flight: 'glide' }, { alive: false }, { y: 80 }]) {
    gates.update(1, camera, { ...me, ...patch })
    assert.equal(visible().length, 0)
  }
  camera.position.z = 400
  gates.update(2, camera, me)
  assert.equal(visible().length, 0)
})

test('current and preview gates advance in sequence, reusing buffers on promotion', () => {
  const { gates, camera, me, visible, route } = fixture()
  me.race = { course: route.id, next: 0, started: null }
  gates.update(0, camera, me)
  const [start, second] = visible()
  assert.deepEqual([start.userData.mode, second.userData.mode], ['current', 'ahead'])
  assert.ok(start.children[1].material.opacity > second.children[1].material.opacity)
  const body = second.children[0].geometry
  const earlier = start.children[0].geometry
  let disposed = false
  earlier.addEventListener('dispose', () => {
    disposed = true
  })
  me.race.next = 1
  gates.update(1, camera, me)
  assert.ok(disposed)
  assert.equal(second.userData.mode, 'current')
  assert.ok(second.name.endsWith('计时门 2'))
  assert.equal(second.children[0].geometry, body)
  assert.deepEqual(
    visible()
      .map((o) => o.userData.index)
      .sort(),
    [1, 2],
  )
  const dir = new Vector3(0, 0, -1).applyQuaternion(second.quaternion)
  assert.ok(dir.distanceTo(new Vector3(1, 0, 0)) < 1e-6)
  me.race.next = 2
  gates.update(2, camera, me)
  assert.equal(visible().length, 1)
  assert.ok(visible()[0].name.endsWith('终点'))
  gates.clear()
  assert.equal(visible().length, 0)
})

test('every route uses upright, open gates and follows the road plane under each guide', () => {
  const previous = obstacles.length
  const point = new Vector3(),
    up = new Vector3(0, 1, 0)
  for (const course of courses)
    for (const [index, gate] of course.gates.entries()) {
      const { body, lights } = gateModel(course, index)
      const label = course.name + ' ' + index
      assert.ok((body.index.count + lights.index.count) / 3 < 4000, label)
      body.computeBoundingBox()
      const usable = body.boundingBox.max.x - 0.64
      assert.ok(usable > course.radius * 0.75 && usable <= course.radius, label)
      const lane = new Box3(new Vector3(-usable, 0.24, -0.61), new Vector3(usable, 2.45, 0.61))
      const tri = new Triangle()
      const at = (p, i) => p.fromBufferAttribute(body.attributes.position, body.index.getX(i))
      for (let j = 0; j < body.index.count; j += 3) {
        at(tri.a, j)
        at(tri.b, j + 1)
        at(tri.c, j + 2)
        assert.ok(tri.getArea() > 1e-9 && !lane.intersectsTriangle(tri), label)
      }
      const p = lights.attributes.position
      let checked = 0
      for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i)
        if (Math.abs(point.z) < 0.314) continue
        point.applyAxisAngle(up, -gate.yaw).add(gate)
        const d = point.y - groundY(point.x, point.z)
        assert.ok(d > 0.038 && d < 0.079, label + ' road gap ' + d)
        checked++
      }
      assert.ok(checked > 140, label)
    }
  assert.equal(obstacles.length, previous)
})

test('the same crossing uses a lower crown below the viaduct and a wider opening on deck', () => {
  const gate = { x: 127, z: avenueZ(127), y: 0, yaw: 0 }
  const course = { gates: [gate, gate], radius: 3.3 }
  const lower = gateModel(course, 0)
  lower.body.computeBoundingBox()
  assert.ok(lower.body.boundingBox.max.y < tramSoffit(gate.x))
  const p = lower.lights.attributes.position
  for (let j = 0; j < p.count; j++) if (Math.abs(p.getZ(j)) > 0.42) assert.ok(p.getY(j) < 0.08)
  gate.y = groundY(gate.x, gate.z)
  course.radius = 4.6
  const upper = gateModel(course, 0)
  upper.body.computeBoundingBox()
  assert.ok(upper.body.boundingBox.max.y > 5.1)
  assert.ok(upper.body.boundingBox.max.x > lower.body.boundingBox.max.x + 1)
})

test('the chevrons chase on the shared clock and remain visible at night', () => {
  const { gates, camera, me, visible, route } = fixture()
  me.race = { course: route.id, next: 0 }
  const saved = dusk.value
  try {
    dusk.value = 0
    gates.update(0, camera, me)
    const led = visible()[0].children[1]
    const initial = led.geometry.attributes.color.array.slice()
    const day = led.material.color.r
    gates.update(0.27, camera, me)
    assert.notDeepEqual(led.geometry.attributes.color.array, initial)
    dusk.value = 1
    gates.update(0, camera, me)
    assert.deepEqual(led.geometry.attributes.color.array, initial)
    assert.ok(led.material.color.r > day)
  } finally {
    dusk.value = saved
  }
})

test('the finish plays once after race removal, then frees the line for a new start', () => {
  const { gates, camera, me, scene, route, visible } = fixture()
  const confetti = scene.children.find((o) => o.isInstancedMesh)
  gates.pass(route.id, 1, false)
  gates.update(10, camera, me)
  assert.ok(confetti.visible)
  const count = confetti.count
  gates.update(11, camera, me)
  assert.ok(!confetti.visible)
  gates.pass(route.id, 2, true)
  gates.update(12, camera, me)
  assert.ok(confetti.visible && confetti.count > count)
  assert.equal(visible().length, 0)
  const before = confetti.instanceMatrix.array.slice()
  gates.update(13, camera, me)
  assert.ok(confetti.visible && confetti.instanceMatrix.array.every(Number.isFinite))
  assert.notDeepEqual(before, confetti.instanceMatrix.array)
  gates.update(15, camera, me)
  assert.ok(!confetti.visible)
  assert.equal(visible().length, 1)
  gates.pass(route.id, 2, true)
  gates.clear()
  gates.update(16, camera, me)
  assert.ok(!confetti.visible)
})

test('the three successive finish fans remain in view of a fast chase camera', () => {
  const { gates, camera, me, scene, route } = fixture()
  const confetti = scene.children.find((node) => node.isInstancedMesh)
  const gate = route.gates.at(-1)
  const matrix = new Matrix4(),
    point = new Vector3()
  camera.aspect = 16 / 9
  camera.fov = 70
  camera.updateProjectionMatrix()
  camera.rotation.set(-0.205, -gate.yaw, 0, 'YXZ')
  gates.pass(route.id, route.gates.length - 1, true)
  for (const t of [0, 0.22, 0.49, 0.77, 1.1]) {
    camera.position.set(gate.x + 25 * t - 5.1, gate.y + 3.2, gate.z)
    camera.updateMatrixWorld()
    gates.update(t, camera, me)
    confetti.updateMatrixWorld()
    let visible = 0
    for (let i = 0; i < confetti.count; i++) {
      confetti.getMatrixAt(i, matrix)
      if (matrix.determinant() <= 0.0005) continue
      point.setFromMatrixPosition(matrix).applyMatrix4(confetti.matrixWorld).project(camera)
      if (Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1) visible++
    }
    assert.ok(visible > 10, 'finish fan at ' + t)
  }
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { Matrix4, PerspectiveCamera, Quaternion, Triangle, Vector3 } from 'three'
import { createRunner, createViewModel } from '../public/avatars.js'
import { CAPACITY } from '../public/motion.js'

const model = createViewModel()
const { root } = model
const meshes = []
root.traverse((node) => {
  if (node.isMesh) meshes.push(node)
})
const arm = root.getObjectByName('左手 · 感应腕带')
const thumb = arm.getObjectByName('左拇指 · 触点')
const dial = meshes.find((node) => node.material.name === '极光 · 余量')

test('the dial, wrist monitor and light strips retain the HUD count during the refill sweep', () => {
  const displays = meshes.filter((node) => node.material.uniforms?.energy)
  assert.equal(displays.length, 3)
  const state = dial.material.uniforms
  for (const node of displays) assert.equal(node.material.uniforms, state)
  for (let units = 0; units <= CAPACITY; units++) {
    model.update(1 / 60, 0, 0, 0, 0, 1, units / CAPACITY)
    assert.equal(Math.round(state.energy.value * CAPACITY), units)
  }
  model.update(1 / 60, 0, 0, 0, 0.5, 2, 0)
  assert.equal(state.energy.value, 0)
  assert.equal(state.recharge.value, 0.5)
  assert.ok(arm.position.length() > 0)
  assert.ok(thumb.quaternion.angleTo(new Quaternion()) > 0.1)
  // Interrupt the animation using the original six-argument call.
  model.update(1 / 60, 0, 0, 0, 0, 3)
  assert.equal(state.energy.value, 1)
  assert.equal(state.recharge.value, 0)
  assert.equal(arm.position.length(), 0)
  assert.equal(arm.quaternion.angleTo(new Quaternion()), 0)
  assert.equal(thumb.quaternion.angleTo(new Quaternion()), 0)
})

test('the camera-space light matches the current animated pose before the render pass', () => {
  const camera = new PerspectiveCamera(54, 1, 0.01, 6)
  camera.position.set(11, 5, 2)
  camera.rotation.set(0.41, -1.3, 0.38)
  camera.add(root)
  const flash = root.children.find((node) => node.isMesh)
  const point = new Vector3()
  const matrix = new Matrix4()
  const origin = new Vector3()
  for (const aspect of [320 / 720, 410 / 870, 320 / 568, 0.75, 1, 4 / 3, 16 / 9, 2560 / 1080]) {
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    for (const [speed, fire, focus, refill] of [
      [0, 0, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 0.5],
      [3, 1, 1, 0],
      [8, 1, 0, 0],
    ]) {
      for (let i = 0; i < 60; i++) model.update(1 / 60, speed, fire, focus, refill, 1 + i / 60)
      assert.equal(model.getOrigin(origin), origin)
      camera.updateMatrixWorld(true)
      point.setFromMatrixPosition(flash.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
      assert.ok(point.distanceTo(origin) < 1e-10)
      origin.applyMatrix4(camera.projectionMatrix)
      assert.ok(Math.abs(origin.x) < 1 && origin.y < 0 && origin.y > -1)
      point.setFromMatrixPosition(dial.matrixWorld).project(camera)
      assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1, 'readout centre stays in frame')
      let top = -Infinity
      let handVisible = false
      for (const mesh of meshes) {
        if (mesh.material.transparent) continue
        matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld)
        const p = mesh.geometry.attributes.position
        for (let i = 0; i < p.count; i++) {
          point.fromBufferAttribute(p, i).applyMatrix4(matrix)
          if (mesh === dial && !speed)
            assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1, 'full dial at rest')
          if (Math.abs(point.x) > 1) continue
          top = Math.max(top, point.y)
          if (mesh.parent === arm && point.y >= -1) handVisible = true
        }
      }
      assert.ok(handVisible)
      assert.ok(top < -0.05, 'solid geometry stays clear of the centre')
    }
  }
  camera.remove(root)
})

test('packed close-up meshes preserve unit normals and non-collapsed bevels', () => {
  const normal = new Vector3()
  const triangle = new Triangle()
  let bytes = 0
  for (const mesh of meshes) {
    const { index, attributes } = mesh.geometry
    bytes += index.array.byteLength
    for (const attr of Object.values(attributes)) bytes += attr.array.byteLength
    for (let i = 0; i < attributes.normal.count; i++) {
      normal.fromBufferAttribute(attributes.normal, i)
      assert.ok(Math.abs(normal.length() - 1) < 0.0001)
    }
    for (let i = 0; i < index.count; i += 3) {
      triangle.a.fromBufferAttribute(attributes.position, index.getX(i))
      triangle.b.fromBufferAttribute(attributes.position, index.getX(i + 1))
      triangle.c.fromBufferAttribute(attributes.position, index.getX(i + 2))
      assert.ok(triangle.getArea() > 0)
    }
  }
  assert.ok(bytes < 1.5 * 1024 * 1024, 'avoid expanding the indexed mesh on upload')
})

function visibleParts(projector) {
  const parts = []
  projector.traverseVisible((node) => {
    if (node.isMesh) parts.push(node)
  })
  return parts
}

test('the whole roster shares the close casing and lens but has independent state and no first-person arms', () => {
  const runners = Array.from({ length: 16 }, (_, i) => createRunner(i))
  const displays = []
  const reference = visibleParts(runners[0].projector)
  const shared = new Set(reference.map((node) => node.geometry))
  assert.ok(shared.has(dial.geometry))
  assert.ok(reference.some((node) => node.name === '极光 · 光晶'))
  assert.ok(reference.every((node) => meshes.some((first) => first.geometry === node.geometry)))
  for (const [i, runner] of runners.entries()) {
    const charge = i / CAPACITY
    runner.update(1 / 60, 0, 0, false, 0, i, { distance: 3.9, charge, recharge: i / 16 })
    const parts = visibleParts(runner.projector)
    assert.equal(parts.length, shared.size)
    assert.ok(parts.every((node) => shared.has(node.geometry)))
    assert.equal(runner.projector.getObjectByName(arm.name), undefined)
    const screen = parts.find((node) => node.geometry === dial.geometry)
    const cells = parts.find((node) => node.geometry.attributes.threshold)
    assert.equal(screen.material.uniforms, cells.material.uniforms)
    assert.notEqual(screen.material.uniforms, dial.material.uniforms)
    displays.push(screen.material.uniforms)
  }
  for (const [i, state] of displays.entries()) {
    assert.equal(state.energy.value, i / CAPACITY)
    assert.equal(state.recharge.value, i / 16)
  }
})

test('swapping distance levels leaves the hands and luminous tip attached to the same frame', () => {
  const runner = createRunner(2)
  const { root, projector, emitter, hand } = runner
  root.position.set(4, 1, 8)
  root.rotation.set(0.09, -0.56, 0.14)
  const sample = (distance, mode = 'ground') => {
    runner.update(1 / 60, 0, 0, false, 0.25, 2, { mode, distance })
    root.updateMatrixWorld(true)
    return visibleParts(projector)
  }
  const near = sample(4)
  const first = near.find((node) => node.geometry === dial.geometry)
  assert.equal(first.material.uniforms.energy.value, 1)
  assert.equal(first.material.uniforms.recharge.value, 0)
  const points = [emitter, ...hand]
  const baseline = points.map((node) => node.getWorldPosition(new Vector3()))
  const light = near.find((node) => node.material.isMeshBasicMaterial)
  const tip = new Vector3()
  const vertices = light.geometry.attributes.position
  let error = Infinity
  for (let i = 0; i < vertices.count; i++) {
    tip.fromBufferAttribute(vertices, i).applyMatrix4(light.matrixWorld)
    error = Math.min(error, tip.distanceTo(baseline[0]))
  }
  assert.ok(error < 1e-6)
  for (const [distance, detail] of [
    [8, true],
    [10, false],
    [8, false],
    [7, true],
    [50, false],
    [3, true],
  ]) {
    const parts = sample(distance)
    assert.equal(parts.includes(first), detail)
    assert.equal(parts.length, detail ? near.length : 2)
    for (const [i, node] of points.entries()) {
      assert.ok(node.getWorldPosition(tip).distanceTo(baseline[i]) < 1e-7)
    }
  }
  for (const mode of ['bike', 'plane', 'dive', 'glide']) assert.equal(sample(3, mode).length, 0)
  assert.equal(sample(90).length, 0)
  assert.ok(sample(3).includes(first))
})

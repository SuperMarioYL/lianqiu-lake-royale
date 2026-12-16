import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { createEffects } from '../public/effects.js'
import { PULSE_RANGE, pulseReach } from '../public/pulse-path.js'

const shot = { type: 'shot', id: 1, n: 1, at: 0, x: 0, y: 2, z: 0, tx: PULSE_RANGE, ty: 2, tz: 0 }
const contact = { ...shot, type: 'impact', n: 2, pulse: 1, tx: 3, surface: 'shield', hit: 5 }

function setup() {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const fx = createEffects(scene)
  const [travel, response] = scene.children.filter((m) => m.geometry.isInstancedBufferGeometry)
  let clock = 0
  return {
    scene,
    fx,
    travel,
    response,
    paths: travel.geometry.attributes,
    sparks: response.geometry.attributes,
    send: (e) => fx.event(e, { id: 1 }),
    tick(dt = 0.016, socket = null, items = []) {
      clock += dt
      fx.update(dt, clock, items, camera, socket)
    },
  }
}

test('a released strand keeps its original light source and follows the shared animation', () => {
  const { send, tick, paths, travel, response } = setup()
  const origin = new Vector3(0.42, 1.87, -0.12)
  send(shot)
  send(shot)
  send({ ...shot, n: 2, id: 7 })
  tick(0.016, origin)
  assert.equal(travel.geometry.instanceCount, 2)
  const at = () => new Vector3().fromBufferAttribute(paths.startPoint, 0)
  const expected = origin.clone()
  assert.ok(at().distanceTo(expected) < 1e-6)
  assert.equal(paths.style.getY(0), 1)
  assert.equal(paths.style.getY(1), 0)
  assert.equal(paths.startPoint.getX(1), shot.x)
  assert.ok(paths.startPoint.getY(1) < shot.y)
  origin.set(4, 7, 2)
  for (let frame = 2; frame <= 34; frame++) {
    tick(0.016, origin)
    assert.equal(response.visible, false)
    if (frame <= 28) {
      assert.ok(at().distanceTo(expected) < 1e-6)
      const a = paths.startPoint.getW(0),
        b = paths.endPoint.getW(0)
      assert.ok(a >= 0 && a < b && b <= 1)
      assert.ok(Math.abs(b * PULSE_RANGE - pulseReach(frame * 0.016)) < 1e-5)
    }
  }
  assert.equal(travel.visible, false)
})

test('a close contact in the same packet gets a visible first frame even after a slow frame', () => {
  const { send, tick, travel, response, paths, sparks } = setup()
  send(shot)
  send(contact)
  send(contact)
  tick(0.15)
  assert.equal(travel.geometry.instanceCount, 1)
  assert.equal(response.visible, false)
  assert.equal(paths.endPoint.getX(0), contact.tx)
  assert.ok(paths.endPoint.getW(0) > 0 && paths.endPoint.getW(0) < 1)
  tick(0.12)
  assert.equal(response.geometry.instanceCount, 1)
  assert.equal(sparks.startPoint.getW(0), 0)
  assert.ok(sparks.startPoint.getX(0) <= contact.tx)
})

test('a shorter late contact clips the visible path, with a fresh flash and no replay on rejoin', () => {
  const { send, tick, travel, response, paths, sparks } = setup()
  send(shot)
  for (let n = 0; n < 5; n++) tick()
  send(contact)
  tick()
  assert.equal(paths.endPoint.getX(0), contact.tx)
  assert.equal(paths.endPoint.getW(0), 1)
  assert.equal(sparks.startPoint.getW(0), 0)
  for (let n = 0; n < 35; n++) tick()
  assert.equal(travel.visible, false)
  assert.equal(response.visible, false)
  send({ ...contact, pulse: 200 })
  send({ ...shot, n: 200 })
  tick()
  assert.equal(travel.visible, false)
  assert.equal(response.geometry.instanceCount, 1)
  assert.equal(sparks.startPoint.getW(0), 0)
})

test('concurrent effects use their own surface and final highlight', () => {
  const { send, tick, sparks, response } = setup()
  for (const [i, surface] of ['stone', 'water', 'field', 'shield'].entries()) {
    send({ ...contact, pulse: i + 1, tx: i + 3, surface, ty: surface === 'water' ? -0.75 : 2 })
  }
  send({ type: 'kill', id: 1, pulse: 3, victim: 5 })
  send({ type: 'kill', id: 1, pulse: 4, victim: 9 })
  tick()
  assert.equal(response.geometry.instanceCount, 4)
  for (let i = 0; i < 4; i++) {
    assert.equal(sparks.style.getX(i), i)
    assert.equal(sparks.style.getW(i), i === 2 ? 1 : 0)
  }
  assert.equal(sparks.endPoint.getY(1), 1)
  assert.ok(sparks.startPoint.getY(1) > -0.75)
  for (let i = 0; i < 32; i++) tick()
  assert.equal(response.geometry.instanceCount, 1)
  assert.equal(sparks.style.getX(0), 1)
  for (let i = 0; i < 24; i++) tick()
  assert.equal(response.visible, false)
})

test('preview, pool reuse and clearing leave the pickup layers intact', () => {
  const { scene, fx, send, tick, travel, response, paths, sparks } = setup()
  for (const m of [travel, response]) {
    assert.equal(m.material.depthTest, true)
    assert.equal(m.material.depthWrite, false)
    assert.equal(m.material.forceSinglePass, true)
  }
  const capacity = paths.startPoint.count
  const array = paths.startPoint.data.array
  for (let n = 1; n <= capacity * 2 + 1; n++) send({ ...shot, n })
  tick()
  assert.equal(travel.geometry.instanceCount, capacity)
  assert.equal(paths.startPoint.data.array, array)
  fx.clear()
  assert.equal(travel.visible, false)
  const from = new Vector3(1, 2, 3)
  assert.ok(fx.demo(from, new Vector3(7, 1, 3)) < 0)
  from.set(0, 0, 0)
  tick(0.015, from)
  assert.equal(paths.startPoint.getX(0), 1)
  tick(0.045, null, [
    { x: 2, z: 0, id: 1, kind: 'med' },
    { x: 200, z: 0, id: 2, kind: 'boost' },
  ])
  assert.equal(sparks.style.getX(0), 3)
  fx.clear()
  assert.equal(response.visible, false)
  const pickups = scene.children.filter((m) => m.isInstancedMesh)
  assert.equal(pickups.length, 4)
  for (const item of pickups) assert.equal(item.count, 1)
  assert.equal(pickups.find((m) => m.geometry.attributes.symbol).geometry.attributes.symbol.getX(0), 1)
})

test('a visible third-person source follows its animated attachment only on release', () => {
  const scene = new Scene()
  const remote = new Vector3(0.35, 1.55, -0.6)
  const fx = createEffects(scene, (id) => (id === shot.id ? remote : null))
  const travel = scene.children.find((m) => m.geometry.isInstancedBufferGeometry)
  const start = () => new Vector3().fromBufferAttribute(travel.geometry.attributes.startPoint, 0)
  const original = remote.clone()
  fx.event(shot, { id: 78 })
  fx.update(0.016, 0.016, [], new PerspectiveCamera())
  assert.ok(start().distanceTo(original) < 0.0001)
  remote.set(55, 18, 31)
  fx.update(0.016, 0.032, [], new PerspectiveCamera())
  assert.ok(start().distanceTo(original) < 0.0001)
})

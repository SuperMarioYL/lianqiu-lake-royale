import { riderCamera, withRiderView } from '../public/rider-view.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { skyFerry, placePassenger, flightCamera } from '../public/air-view.js'
import { board, carrierAt, stepFlight, FERRY_PERIOD } from '../public/airborne.js'
import { createActor, animateActor } from '../public/players.js'
import { createMotorcycle } from '../public/motorcycle.js'
import { jumpPass, bikeAt } from '../public/exhibits.js'
import { ringRoad } from '../public/paths.js'
import { groundY } from '../public/world.js'
import { shots } from '../public/viewpoints.js'

const unblocked = (_start, _dir, d) => d
const dt = 1 / 30

test('the course may reverse during exit without putting the lens in the cabin', () => {
  const camera = new T.PerspectiveCamera()
  for (const heading of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
    for (const start of [0, 0.38 * FERRY_PERIOD]) {
      const p = { index: 0 }
      board(p, start)
      p.yaw += heading
      for (let i = 0; i < 34; i++) {
        const time = start + (i + 1) * dt
        const plane = carrierAt(time)
        stepFlight(p, { jump: i === 0 }, time, dt)
        flightCamera(camera, p, plane, false, unblocked)
        if (p.flight === 'plane') continue
        const rear =
          (camera.position.z - plane.z) * Math.cos(plane.yaw) -
          (camera.position.x - plane.x) * Math.sin(plane.yaw)
        assert.ok(rear > 10.5 || camera.position.y < plane.y - 1)
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        const body = new T.Vector3(p.x, p.y + 1, p.z).project(camera)
        assert.ok(Math.abs(body.x) < 0.1 && Math.abs(body.y) < 0.6 && body.z < 1)
      }
    }
  }
})

test('animated rider is reparented between the banked plane, open wing, motorcycle and street', () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera()
  const actor = createActor(0, scene),
    bike = createMotorcycle(8)
  scene.add(bike.root)
  const p = { index: 0, id: 'player', pitch: 0 }
  const time = FERRY_PERIOD * 0.38
  const plane = carrierAt(time)
  board(p, time)
  placePassenger(actor.root, plane, p)
  assert.ok(actor.root.position.distanceTo(p) < 1e-8)
  const show = (ride = null) =>
    animateActor(actor, scene, camera, dt, time, p, 1, plane, ride, { speed: 9, steer: 1 })
  show()
  assert.equal(actor.wing.root.visible, false)
  assert.equal(actor.projector.visible, false)
  p.flight = 'glide'
  p.open = 1
  show()
  assert.equal(actor.wing.root.visible, true)
  Object.assign(p, { flight: null, air: false, y: 0 })
  bike.root.position.set(p.x, p.y, p.z)
  bike.update(1, 9, 1, true)
  show(bike)
  assert.equal(actor.root.parent, bike.mount)
  assert.equal(actor.wing.root.visible, false)
  assert.equal(actor.root.position.lengthSq(), 0)
  assert.notEqual(bike.mount.rotation.z, 0)
  camera.position.copy(p)
  show()
  assert.equal(actor.root.parent, scene)
  assert.ok(actor.root.position.distanceTo(p) < 1e-8)
  assert.equal(actor.projector.visible, true)
})

test('the automatic tour replays an actual exit and deployment, and resets after landing', () => {
  const pass = jumpPass()
  const start = pass.at(0).z
  for (const [t, stage] of [
    [0, 'plane'],
    [2.7, 'dive'],
    [7.5, 'glide'],
    [21, null],
  ]) {
    const p = pass.at(t)
    assert.equal(p.flight, stage)
    if (!stage) assert.equal(p.y, groundY(p.x, p.z))
  }
  const again = pass.at(0)
  assert.equal(again.flight, 'plane')
  assert.equal(again.z, start)
  for (let d = 0; d < ringRoad.length; d += 4) {
    const bike = bikeAt(d)
    assert.ok(Math.abs(bike.steer) <= 1)
    assert.ok(Object.values(bike).every(Number.isFinite))
  }
})

test('both ferry wing tips fit the gallery on phones and desktops', () => {
  const scene = new T.Scene()
  const ferry = skyFerry(scene)
  const pose = shots.find((s) => s.show === 'ferry').pose
  const camera = new T.PerspectiveCamera()
  for (const aspect of [0.424, 0.46, 0.7, 1, 1.3, 16 / 9]) {
    camera.aspect = aspect
    for (const time of [1, 32, 38, 62, 84]) {
      ferry.position(time)
      ferry.cabin(camera, pose)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      for (const sign of [-1, 1]) {
        const tip = ferry.root.localToWorld(new T.Vector3(14.54 * sign, 3, -0.6)).project(camera)
        assert.ok(
          Math.abs(tip.x) < 0.98 && Math.abs(tip.y) < 0.98,
          'wing outside view at ' + aspect + ': ' + tip.x,
        )
      }
    }
  }
})

test('rider view includes both grips and the meter and restores the full body on exit', () => {
  const scene = new T.Scene()
  const a = createActor(0, scene)
  const bike = createMotorcycle(10)
  scene.add(bike.root)
  bike.mount.add(a.root)
  const full = a.suit.geometry
  const camera = new T.PerspectiveCamera()
  for (const speed of [0, 16, 25]) {
    for (const steer of [-1, 0, 1]) {
      bike.update(1, speed, steer, true)
      a.update(dt, speed, 0, false, 0, 1, { mode: 'bike', steer })
      camera.aspect = 16 / 9
      riderCamera(camera, bike, speed)
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      const viewed = (x, y, z) => bike.mount.localToWorld(new T.Vector3(x, y, z)).project(camera)
      const dash = viewed(0, 1.05, -0.585)
      assert.ok(Math.abs(dash.x) < 0.3 && dash.y < 0 && dash.y > -0.85)
      if (steer === 0)
        for (const s of [-1, 1]) {
          const grip = viewed(s * 0.335, 1.047, -0.356)
          assert.ok(Math.abs(grip.x) < 1 && grip.y > -0.98)
        }
    }
  }
  withRiderView(a, () => {
    const hands = a.suit.geometry
    assert.equal(hands.attributes.position, full.attributes.position)
    assert.ok(hands.index.count > 0 && hands.index.count < full.index.count)
  })
  assert.equal(a.suit.geometry, full)
  assert.throws(
    () =>
      withRiderView(a, () => {
        throw new Error('render interrupted')
      }),
    /render interrupted/,
  )
  assert.equal(a.suit.geometry, full)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import {
  BOARD_TIME,
  OPEN_HEIGHT,
  SEATS,
  board,
  landingClear,
  predictFlight,
  stepFlight,
} from '../public/airborne.js'
import { createCanopy } from '../public/canopy.js'
import { createCars, stepCars } from '../public/driving.js'
import { vehicleSpec } from '../public/fleet.js'
import { stepPlayer } from '../public/motion.js'
import { moonZ } from '../public/viaduct.js'
import { BODY_RADIUS, groundY, propHeight } from '../public/world.js'

const dt = 1 / 30

function passenger(index = 0, time = 0) {
  const p = { index, alive: true }
  board(p, time)
  return p
}

function lowApproach(x, z, height = 4) {
  return { ...passenger(), flight: 'glide', x, z, y: groundY(x, z) + height, vy: -9.3, stageTime: 4, open: 1 }
}

function assertLanded(p, cars = []) {
  assert.equal(p.flight, null, 'seat ' + p.index + ' still in flight')
  assert.equal(p.air, false)
  assert.equal(p.drop, 0)
  assert.equal(p.open, 0)
  assert.equal(p.y, groundY(p.x, p.z))
  assert.ok(landingClear(p.x, p.z, cars))
}

function assertSeparate(points) {
  for (const [i, p] of points.entries()) {
    for (const q of points.slice(i + 1)) {
      const distance = Math.hypot(p.x - q.x, p.z - q.z)
      assert.ok(distance >= 2 * BODY_RADIUS, 'overlap at seats ' + p.index + ', ' + q.index)
    }
  }
}

for (const manual of [true, false]) {
  const reason = manual ? 'press F together' : 'time out together'
  test('all 16 passengers leave separately, auto-deploy and land when they ' + reason, () => {
    const cars = createCars()
    const exits = []
    const inflated = new Set()
    assert.equal(SEATS, 16)
    const players = Array.from({ length: SEATS }, (_, index) => passenger(index))
    for (let tick = 1; tick < 30 * (BOARD_TIME + 25); tick++) {
      const time = tick * dt
      for (const p of players) {
        if (!p.flight) continue
        const before = p.flight
        stepFlight(p, { interact: manual && tick === 1 }, time, dt, cars, players)
        if (before === 'plane' && p.flight === 'dive') {
          assert.ok(manual ? time < 1 : Math.abs(time - BOARD_TIME) < 1)
          exits.push({ index: p.index, x: p.x, z: p.z })
        }
        if (before === 'dive' && p.flight === 'glide') assert.ok(Math.abs(p.y - OPEN_HEIGHT) < 3)
        if (p.open === 1) inflated.add(p.index)
      }
      if (players.every((p) => !p.flight)) break
    }
    assert.equal(exits.length, SEATS)
    assert.equal(inflated.size, SEATS)
    assertSeparate(exits)
    for (const p of players) assertLanded(p, cars)
    assertSeparate(players)
  })
}

test('a single long frame consumes jump once and the pilot can reverse course after early deployment', () => {
  for (const dir of [-1, 1]) {
    const p = passenger()
    const start = p.x
    stepFlight(p, { jump: true, yaw: (dir * Math.PI) / 2, forward: 1 }, 1, 1)
    assert.equal(p.flight, 'dive')
    assert.ok((p.x - start) * dir > 5)
    const turn = p.x
    stepFlight(p, { jump: true, yaw: 0, strafe: -dir }, 2, 1)
    assert.equal(p.flight, 'glide')
    assert.ok(p.y > OPEN_HEIGHT + 100 && p.open === 1)
    assert.ok((turn - p.x) * dir > 5 && p.bank * dir < 0)
    for (let i = 1; p.flight && i < 30 * 60; i++) stepFlight(p, {}, 2 + i / 60, 1 / 60)
    assertLanded(p)
  }
})

test('a pedestrian under the bridge does not divert a pilot landing on the upper deck', () => {
  const p = lowApproach(-48, moonZ(-48))
  const solo = { ...p }
  const below = { index: 1, alive: true, x: p.x, z: p.z, y: 0 }
  for (let tick = 1; p.flight && tick < 90; tick++) {
    stepFlight(p, { yaw: Math.PI / 2 }, tick * dt, dt, [], [p, below])
    stepFlight(solo, { yaw: Math.PI / 2 }, tick * dt, dt)
    assert.deepEqual(p, solo)
    assert.ok(p.y >= groundY(p.x, p.z))
  }
  assertLanded(p)
  assert.ok(p.y > groundY(p.x, p.z, 0) + 4)
})

test('a pilot diverts above an occupied touchdown point without displacing the pedestrian', () => {
  const p = lowApproach(0, 0)
  const pedestrian = Object.freeze({ index: 1, alive: true, x: 0, z: 0, y: groundY(0, 0) })
  const players = [p, pedestrian]
  for (let tick = 1; p.flight && tick < 90; tick++) {
    const { x, z } = p
    stepFlight(p, {}, tick * dt, dt, [], players)
    assert.ok(Math.hypot(p.x - x, p.z - z) < 1)
    if (p.y - pedestrian.y < 1.91) assertSeparate(players)
  }
  assertLanded(p)
})

test('a runner crossing the final approach does not trap the pilot in a chase', () => {
  const p = lowApproach(0, 0, 5.8)
  const runner = { index: 1, alive: true, x: -5, z: 0, y: groundY(-5, 0), air: false, vy: 0 }
  const players = [p, runner]
  const run = { yaw: Math.PI / 2, forward: 1, strafe: 0, sprint: true }
  for (let tick = 1; p.flight && tick < 90; tick++) {
    stepPlayer(runner, run, 'play', tick * dt, dt)
    stepPlayer(p, { yaw: run.yaw }, 'drop', tick * dt, dt, [], players)
    if (p.y - runner.y < 1.91) assertSeparate(players)
  }
  assert.ok(runner.x > 0)
  assertLanded(p)
})

test('a landing pilot avoids a passing car or motorcycle before touching down', () => {
  for (const [id, x, speed] of [
    [0, -11, 15],
    [8, -11.5, 18],
  ]) {
    const p = lowApproach(0, 0)
    const car = { id, x, z: 0, speed, yaw: Math.PI / 2, steer: 0, driver: 'rider' }
    const players = new Map([['rider', { id: 'rider', alive: true, car: id }]])
    const inputs = new Map([['rider', { forward: 1 }]])
    const { width, length, height } = vehicleSpec(id)
    for (let tick = 1; p.flight && tick < 150; tick++) {
      stepCars([car], players, inputs, dt)
      stepFlight(p, { yaw: Math.PI / 2 }, tick * dt, dt, [car])
      if (p.y >= groundY(car.x, car.z) + height) continue
      // Both vehicles travel along +X, so the long side lies on the X axis.
      const dx = Math.max(0, Math.abs(p.x - car.x) - length / 2)
      const dz = Math.max(0, Math.abs(p.z - car.z) - width / 2)
      assert.ok(Math.hypot(dx, dz) >= BODY_RADIUS, 'contact with vehicle ' + id)
    }
    assert.ok(car.x > 0)
    assertLanded(p, [car])
  }
})

test('braking alongside a tall facade keeps the deployed wing tips clear of the wall', () => {
  const start = 18.613727593191413
  const p = passenger(0, start)
  const canopy = createCanopy()
  const wing = canopy.root.children[0]
  const pattern = wing.geometry.attributes.pattern
  const tips = []
  for (let i = 0; i < pattern.count; i++) if (Math.abs(pattern.getX(i)) === 1) tips.push(i)
  const point = new Vector3()
  let checked = 0
  for (let tick = 1; p.flight && tick < 30 * 40; tick++) {
    const time = start + tick * dt
    stepFlight(p, { jump: tick === 1, forward: -1, yaw: 0 }, time, dt)
    if (p.open < 1) continue
    canopy.update(time, p.open, p.bank, p.brake)
    canopy.root.position.set(p.x, p.y, p.z)
    canopy.root.updateMatrixWorld()
    for (const i of tips) {
      wing.getVertexPosition(i, point).applyMatrix4(wing.matrixWorld)
      assert.ok(point.y >= propHeight(point.x, point.z, Infinity, 0.01, 0), 'wing hit at t=' + time)
      checked++
    }
  }
  assert.ok(checked > 0)
  assertLanded(p)
})

test('irregular display times interpolate whole server ticks without replaying input or changing shore', () => {
  const cars = createCars()
  const start = 11.366782983575558
  const pilot = passenger(5, start)
  const controls = { yaw: 0, pitch: 0, forward: 1 }
  let samples = 0
  for (let frame = 0; pilot.flight && frame < 30 * 40; frame++) {
    const time = start + frame / 30
    if (pilot.flight === 'glide' && pilot.open === 1 && frame % 2 === 0) {
      const current = structuredClone(pilot)
      const state = { cars, time, players: [current] }
      const future = { ...current }
      for (let i = 1; i <= 5; i++) {
        const previous = { ...future }
        stepFlight(future, controls, time + i / 30, dt, cars)
        if (!future.flight) break
        for (const fraction of [0.16, 0.54, 1]) {
          const pose = predictFlight(current, controls, state, time + (i - 1 + fraction) / 30)
          for (const k of ['x', 'y', 'z', 'open', 'stageTime']) {
            assert.ok(Math.abs(pose[k] - previous[k] - (future[k] - previous[k]) * fraction) < 1e-7)
          }
          samples++
        }
      }
      assert.deepEqual(pilot, current)
    }
    stepFlight(pilot, { ...controls, jump: frame === 0 || frame === 21 }, time + dt, dt, cars)
  }
  assert.ok(samples > 3000)
  assertLanded(pilot, cars)
  const seated = passenger(0, start)
  const state = { time: start, players: [seated], cars }
  assert.equal(
    predictFlight(seated, { ...controls, jump: true, interact: true }, state, start + 0.19).flight,
    'plane',
  )
})

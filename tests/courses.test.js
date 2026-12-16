import assert from 'node:assert/strict'
import test from 'node:test'
import { board, FERRY_PERIOD, SEATS, stepFlight } from '../public/airborne.js'
import { courses, nearestCourse } from '../public/courses.js'
import { avoidCars, createCars, stepCars, toggleCar } from '../public/driving.js'
import { isMotorcycle, vehicleSpec } from '../public/fleet.js'
import { stepPlayer } from '../public/motion.js'
import { trackGap } from '../public/paths.js'
import { moonOpening, tramOpening } from '../public/viaduct.js'
import { carPoints, free, groundY, isWater, places, spawnPoints } from '../public/world.js'
import { Activities } from '../server/activities.js'

const dt = 1 / 30
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

test('starts are distinct, spread across A–H and close to spawn and parking points', () => {
  assert.equal(new Set(courses.map((c) => c.name)).size, courses.length)
  for (const [id, course] of courses.entries()) {
    assert.equal(course.id, id)
    const start = course.gates[0]
    assert.equal(nearestCourse(start.x, start.z), course)
    for (const other of courses.slice(0, id)) assert.ok(distance(start, other.gates[0]) >= 120)
  }
  const districts = places.slice(0, 8).map(([x, z]) => ({ x, z }))
  assert.equal(new Set(districts.map((p) => nearestCourse(p.x, p.z))).size, 8)
  for (const p of [...districts, ...carPoints, ...spawnPoints]) {
    const d = distance(p, nearestCourse(p.x, p.z).gates[0])
    assert.equal(d, Math.min(...courses.map((c) => distance(p, c.gates[0]))))
    assert.ok(d <= 200)
  }
})

test('most unaided landings around a flight circuit have a start within 200 m', () => {
  const cars = createCars()
  const samples = 48
  let near = 0
  for (let i = 0; i < samples; i++) {
    const p = { index: i % SEATS }
    const time = (FERRY_PERIOD * i) / samples
    board(p, time)
    for (let tick = 1; p.flight && tick <= 30 / dt; tick++)
      stepFlight(p, { jump: tick === 1 }, time + tick * dt, dt, cars)
    assert.ok(!p.flight)
    if (distance(p, nearestCourse(p.x, p.z).gates[0]) <= 200) near++
  }
  assert.ok(near >= samples * 0.9)
})

test('the full gate opening is dry, unobstructed and faces the course', () => {
  for (const { name, gates, length, radius } of courses) {
    assert.ok(gates.length >= 3 && gates.length <= 6)
    assert.equal(radius, 4.6)
    let total = 0
    for (const [i, p] of gates.entries()) {
      const label = name + ' #' + i
      assert.equal(p.y, groundY(p.x, p.z), label)
      assert.ok(free(p.x, p.z, radius) && trackGap(p.x, p.z) > radius + 2, label)
      for (let n = 0; n < 32; n++) {
        const angle = (n * Math.PI) / 16
        const x = p.x + Math.cos(angle) * radius,
          z = p.z + Math.sin(angle) * radius
        assert.ok(!isWater(x, z) && Math.abs(groundY(x, z) - p.y) < 1.6, label)
      }
      for (const [id, car] of carPoints.entries()) {
        const spec = vehicleSpec(id)
        assert.ok(distance(car, p) > radius + Math.hypot(spec.width, spec.length) / 2, label)
      }
      if (!i) continue
      const a = gates[i - 1],
        d = distance(a, p)
      assert.ok(d > 2 * radius, label)
      total += d
      for (const yaw of [a.yaw, p.yaw]) {
        const forward = Math.sin(yaw) * (p.x - a.x) - Math.cos(yaw) * (p.z - a.z)
        assert.ok(forward > 0.7 * d, label)
      }
    }
    assert.equal(length, Math.round(total))
    assert.ok(length >= 100 && length <= 330)
  }
})

// Use the real gate and timer checks, including the height check above an underpass.
function startTrial(course, cars, player) {
  const game = { time: 0, cars, emit() {} }
  const activities = new Activities(game, courses)
  activities.reset(player)
  if (player.car != null) activities.select(player, course.id)
  activities.step(player)
  assert.equal(player.race?.course, course.id)
  return () => {
    game.time += dt
    activities.step(player)
  }
}

test('a runner can sprint straight from gate to gate without leaving the surface or entering tram traffic', () => {
  const cars = createCars()
  for (const course of courses) {
    const { name, gates } = course
    const p = { ...gates[0], id: 'runner', alive: true, air: false, vy: 0 }
    const advance = startTrial(course, cars, p)
    let tick = 0
    for (const target of gates.slice(1)) {
      const yaw = Math.atan2(target.x - p.x, p.z - target.z)
      while (distance(p, target) > 0.001) {
        const { x, z } = p
        const forward = Math.min(1, distance(p, target) / (8.4 * dt))
        stepPlayer(p, { yaw, strafe: 0, forward, sprint: true }, 'play', ++tick * dt, dt)
        avoidCars(p, cars, x, z)
        advance()
        assert.ok(tick < 45 / dt && !p.air && p.y >= 0 && p.y === groundY(p.x, p.z), name)
        assert.ok(free(p.x, p.z, 1.4), name)
        if (trackGap(p.x, p.z) < 4)
          assert.ok(p.y > 4.9 && (moonOpening(p.x, p.z) || tramOpening(p.x, p.z)), name)
      }
    }
    assert.equal(p.finishes, 1, name)
  }
})

test('every vehicle model can take all gates at full throttle with the rest of the fleet parked', () => {
  for (const course of courses) {
    const { name, gates, length } = course
    for (const id of [0, 1, 2, 3, 8]) {
      const cars = createCars()
      // Approach from outside the start, leaving room for a long wheelbase.
      const start = gates[0]
      const yaw = start.yaw
      const x = start.x - 10 * Math.sin(yaw)
      const z = start.z + 10 * Math.cos(yaw)
      const car = Object.assign(cars[id], { x, z, yaw })
      const player = { id: 'driver', alive: true, x, y: groundY(x, z), z }
      assert.ok(toggleCar(player, cars))
      assert.equal(player.car, id)
      const players = new Map([[player.id, player]])
      const input = { forward: 1, sprint: true }
      const inputs = new Map([[player.id, input]])
      const advance = startTrial(course, cars, player)
      for (let tick = 0; tick * dt < length / 12 && player.race; tick++) {
        // Steer towards the visible next gate using only ordinary drive inputs.
        const next = player.race.next
        const goal = gates[next]
        const lateral = Math.cos(car.yaw) * (goal.x - car.x) + Math.sin(car.yaw) * (goal.z - car.z)
        input.strafe = Math.max(-1, Math.min(1, lateral * (isMotorcycle(id) ? 0.91 : 0.4)))
        stepCars(cars, players, inputs, dt)
        assert.ok(car.speed > 0 && player.y >= 0, name + ' #' + next + ' ' + vehicleSpec(id).name)
        advance()
      }
      assert.equal(player.finishes, 1, name)
      // A legal finish also needs room to brake without hitting scenery.
      input.forward = -1
      input.strafe = 0
      const finish = { x: car.x, z: car.z }
      for (let i = 0; i < 30 && car.speed > 0; i++) stepCars(cars, players, inputs, dt)
      // Release the brake after crossing zero so reverse doesn't stay engaged.
      input.forward = 0
      stepCars(cars, players, inputs, 0.1)
      assert.equal(car.speed, 0, name)
      assert.ok(distance(finish, car) > 8, name)
    }
  }
})

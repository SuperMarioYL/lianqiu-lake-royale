import assert from 'node:assert/strict'
import test from 'node:test'
import { avoidCars, carPose, createCars, nearCar, stepCars, toggleCar } from '../public/driving.js'
import { isMotorcycle, motorcycleSteeringTangent, vehicleSpec } from '../public/fleet.js'
import { bridges, bridgeZ, deckBounds } from '../public/lake.js'
import { avenueZ, onRoad, pointAt, ringRoad, streets, trackGap } from '../public/paths.js'
import { BODY_RADIUS, free, groundY, isWater } from '../public/world.js'

const parked = (id = 8, x = 0, z = 0, yaw = Math.PI / 2) => ({
  id,
  x,
  z,
  yaw,
  speed: 0,
  steer: 0,
  driver: null,
})
const person = ({ x, z }, id = 'rider') => ({
  x,
  z,
  y: groundY(x, z),
  id,
  alive: true,
  air: false,
  drop: 0,
  car: null,
})

function mount(bike, fleet = [bike]) {
  const rider = person(bike)
  assert.ok(toggleCar(rider, fleet))
  assert.equal(rider.car, bike.id)
  const players = new Map([[rider.id, rider]])
  const input = new Map()
  const ride = (command, dt = 1 / 30) => {
    input.set(rider.id, command)
    stepCars(fleet, players, input, dt)
  }
  return { rider, ride }
}

test('the eight original parking IDs stay on their old models, followed by four R1s', () => {
  const cars = createCars()
  assert.deepEqual(
    cars.filter((c) => isMotorcycle(c.id)).map((c) => c.id),
    [8, 9, 10, 11],
  )
  for (let i = 0; i < 8; i++) {
    assert.ok(!isMotorcycle(i))
    assert.equal(vehicleSpec(i).speedLimit, 21)
    assert.equal(vehicleSpec(i), vehicleSpec(i % 4))
  }
  for (const { id, x, z } of cars.slice(8)) {
    assert.ok(onRoad(x, z) && trackGap(x, z) > 3)
    assert.equal(vehicleSpec(id).speedLimit, 25)
    const { name, kind, length, width, height, wheelbase } = vehicleSpec(id)
    assert.deepEqual(
      [name, kind, length, width, height, wheelbase],
      ['澜影 R1', 'bike', 2.15, 0.83, 1.28, 1.46],
    )
  }
})

test('a claimed R1 cannot be shared, releases on disconnect and can be taken by another rider', () => {
  const cars = createCars()
  const bike = cars[9]
  const { rider, ride } = mount(bike, cars)
  const second = person(bike, 'second')
  assert.equal(toggleCar(second, cars), false)
  assert.equal(bike.driver, rider.id)
  ride({ forward: 1 }, 0.2)
  stepCars(cars, new Map([[second.id, second]]), new Map(), 1 / 30)
  assert.equal(bike.speed, 0)
  assert.equal(bike.driver, null)
  assert.ok(toggleCar(second, cars))
  assert.equal(second.car, bike.id)
  second.alive = false
  stepCars(cars, new Map([[second.id, second]]), new Map(), 1 / 30)
  assert.equal(second.car, null)
  assert.equal(bike.driver, null)
})

test('R1 acceleration, coast, braking and slow reverse agree across long and short ticks', () => {
  const run = (hz) => {
    const bike = parked(8, -31),
      { ride } = mount(bike)
    const advance = (input, time) => {
      for (let i = 0; i < Math.round(hz * time); i++) ride(input, 1 / hz)
    }
    advance({ forward: 1 }, 1.2)
    assert.equal(bike.speed, 18)
    advance({ forward: 4, sprint: true }, 0.6)
    assert.equal(bike.speed, 25)
    advance(undefined, 0.2)
    assert.ok(bike.speed > 20 && bike.speed < 25)
    advance({ forward: -1 }, 0.8)
    assert.ok(bike.speed <= 0 && bike.speed > -0.4)
    advance({ forward: -3 }, 0.6)
    assert.equal(bike.speed, -3)
    return bike
  }
  assert.deepEqual(run(5), run(30))
  assert.deepEqual(run(5), run(60))
})

test('the R1 has tighter low-speed turns, speed-sensitive steering and a stable neutral position', () => {
  function turn(id, speed) {
    const car = parked(id),
      { ride } = mount(car)
    car.speed = speed
    ride({ forward: 1, strafe: 1, sprint: true }, 0.2)
    const gain = (car.yaw - Math.PI / 2) / Math.hypot(car.x, car.z)
    assert.ok(gain > 0)
    ride({ forward: 1 }, 0.2)
    assert.equal(car.steer, 0)
    return gain
  }
  const slow = turn(8, 3)
  assert.ok(slow > turn(0, 3))
  assert.ok(slow > turn(8, 25))
})

test('the visible steering tangent matches the arc travelled in either direction', () => {
  for (const speed of [0, -3, 18, 25]) {
    for (const strafe of [-1, 1]) {
      const bike = parked()
      const { ride } = mount(bike)
      bike.speed = speed
      bike.steer = strafe
      const before = bike.yaw
      ride({ forward: Math.sign(speed), sprint: speed === 25, strafe }, 1 / 60)
      const angle = (speed * motorcycleSteeringTangent(speed, strafe)) / vehicleSpec(8).wheelbase / 60
      assert.ok(Math.abs(bike.yaw - before - angle) < 1e-9)
    }
  }
})

test('a motorcycle can fit through a narrow gap between cars without ignoring their edges', () => {
  const large = vehicleSpec(0)
  function crossing(gap) {
    const bike = parked(8, -12)
    const z = (large.width + gap) / 2
    const fleet = [bike, parked(0, 0, z), parked(4, 0, -z)]
    const { ride } = mount(bike, fleet)
    ride({ forward: 1, sprint: true }, 1.6)
    return bike
  }
  const width = vehicleSpec(8).width
  assert.ok(crossing(width + 0.08).x > 4)
  const blocked = crossing(width - 0.08)
  assert.equal(blocked.speed, 0)
  assert.ok(blocked.x <= -(large.length + vehicleSpec(8).length) / 2)
})

test('a bike stops a pedestrian at its own width but not below the bridge', () => {
  const x = 127,
    z = avenueZ(x)
  const bike = parked(10, x, z)
  const clearance = vehicleSpec(bike.id).width / 2 + BODY_RADIUS
  const p = person({ x, z: z + 0.6 })
  const under = { ...p, y: 0 }
  avoidCars(p, [bike], x, z + 1.1)
  assert.ok(Math.abs(p.z - z - clearance) < 0.001)
  assert.equal(nearCar(p, [bike]), bike)
  avoidCars(under, [bike], x, z + 1.1)
  assert.equal(under.y, 0)
  assert.equal(under.z, z + 0.6)
  assert.equal(nearCar(under, [bike]), null)
})

function crossingRoute(bridge) {
  const { from, to } = deckBounds(bridge)
  const segments = []
  let length = 0
  for (let x = from; x < to; x += 0.5) {
    const z = bridgeZ(bridge, x),
      dz = bridgeZ(bridge, x + 0.5) - z
    const span = Math.hypot(0.5, dz)
    segments.push({ along: length, length: span, x, z, dx: 0.5 / span, dz: dz / span })
    length += span
  }
  return { kind: bridge.name, segments, length }
}

for (const route of [ringRoad, streets.find((r) => r.kind === 'boulevard'), ...bridges.map(crossingRoute)]) {
  test('an R1 can ride the full ' + route.kind + ' in both directions and dismount', () => {
    for (const dir of [-1, 1]) {
      const cars = createCars()
      let s = dir > 0 ? 0 : route.length
      const origin = pointAt(route, s)
      const bike = parked(8, origin.x, origin.z, Math.atan2(dir * origin.dx, -dir * origin.dz))
      cars[bike.id] = bike
      const { rider, ride } = mount(bike, cars)
      const ticks = Math.ceil((route.length / 25 + 2) * 30)
      for (let step = 0; step < ticks; step++) {
        const p = pointAt(route, s),
          q = pointAt(route, s + dir * 4.6)
        const lateral = (q.x - bike.x) * Math.cos(bike.yaw) + (q.z - bike.z) * Math.sin(bike.yaw)
        ride({ forward: 1, sprint: true, strafe: lateral * 0.91 })
        const advance = (bike.x - p.x) * p.dx + (bike.z - p.z) * p.dz
        assert.ok(advance * dir > 0)
        s += advance
        const next = pointAt(route, s)
        assert.ok(Math.hypot(next.x - bike.x, next.z - bike.z) < 0.6)
        assert.ok(free(bike.x, bike.z) && !isWater(bike.x, bike.z))
        const pose = carPose(bike)
        assert.ok(Math.max(Math.abs(pose.pitch), Math.abs(pose.roll)) < 0.24)
        assert.equal(pose.y, rider.y)
        if (step >= 50) assert.equal(bike.speed, 25)
        if (dir > 0 ? s >= route.length : s <= 0) break
      }
      assert.ok(dir > 0 ? s >= route.length : s <= 0)
      assert.ok(toggleCar(rider, cars))
      assert.equal(nearCar(rider, cars), bike)
    }
  })
}

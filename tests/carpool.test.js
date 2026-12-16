import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceRides, dropRider, nearRide, useRide } from '../public/carpool.js'
import { nearCar, stepCars, toggleCar, validVehiclePose } from '../public/driving.js'
import { bankCrossings, bridgeZ, bridges } from '../public/lake.js'
import { avenueZ } from '../public/paths.js'
import { free, groundY, isWater, obstacles } from '../public/world.js'

const parked = (id = 0, x = 0, z = 0, yaw = Math.PI / 2) => ({
  id,
  x,
  z,
  yaw,
  driver: null,
  speed: 0,
  steer: 0,
})

function party(count, car = parked()) {
  const cars = [car]
  const players = ['a', 'b', 'c', 'd', 'e'].map((id) => ({
    id,
    squad: 'blue',
    alive: true,
    car: null,
    x: car.x,
    z: car.z,
    y: groundY(car.x, car.z),
  }))
  const byId = new Map(players.map((p) => [p.id, p]))
  for (const p of players.slice(0, count)) assert.ok(useRide(p, cars, byId))
  return { car, cars, players, byId }
}

test('the HUD and server agree on the nearest reachable seat without changing the snapshot', () => {
  const { car, cars, players, byId } = party(1)
  const [driver, p] = players
  const other = parked(1, 0, 4.8)
  cars.push(other)
  p.z = 1.9
  p.y = groundY(p.x, p.z)
  const before = structuredClone({ players, cars })
  assert.equal(nearRide(p, cars, players), car)
  assert.equal(nearRide(p, cars, byId), car)
  assert.equal(nearCar(p, cars), other)
  assert.deepEqual({ players, cars }, before)
  p.squad = 'orange'
  assert.equal(nearRide(p, cars, players), other)
  assert.ok(useRide(p, cars, byId))
  assert.equal(other.driver, p.id)
  assert.equal(car.driver, driver.id)
})

test('only a nonempty matching squad can share a car, and motorcycles stay single-seat', () => {
  for (const id of [0, 8]) {
    const { car, cars, players, byId } = party(1, parked(id))
    const [driver, p] = players
    for (const squad of ['', null, undefined, 7]) {
      p.squad = driver.squad = squad
      assert.equal(nearRide(p, cars, players), null)
      assert.equal(useRide(p, cars, byId), false)
    }
    p.squad = driver.squad = 'blue'
    for (const state of [{ flight: 'plane' }, { air: true }, { drop: 1 }, { away: true }, { alive: false }]) {
      assert.equal(useRide({ ...p, ...state }, cars, byId), false)
    }
    assert.equal(toggleCar(p, cars), false)
    assert.equal(useRide(p, cars, byId), id === 0)
    assert.deepEqual(car.passengers, id === 0 ? [p.id] : [])
    assert.equal(car.driver, driver.id)
  }
})

test('four seats include the driver, and a departing passenger frees one without stopping the car', () => {
  const { car, cars, players, byId } = party(4)
  const [driver, b, c, d, e] = players
  assert.equal(car.id, 0)
  assert.deepEqual(car.passengers, [b.id, c.id, d.id])
  assert.equal(nearRide(e, cars, players), null)
  assert.equal(useRide(e, cars, byId), false)
  car.speed = 7
  car.steer = 0.4
  assert.ok(useRide(c, cars, byId))
  assert.ok(free(c.x, c.z) && !isWater(c.x, c.z))
  assert.equal(c.car, null)
  assert.equal(car.speed, 7)
  assert.equal(car.steer, 0.4)
  assert.ok(useRide(e, cars, byId))
  assert.equal(car.driver, driver.id)
  assert.deepEqual(car.passengers, [b.id, d.id, e.id])
})

test('only the driver controls motion while every passenger follows the deck and keeps their view', () => {
  const x = -64
  const { car, cars, players, byId } = party(4, parked(0, x, bridgeZ(bridges[0], x)))
  const [driver, b, c, d] = players
  const solo = { ...car, passengers: [] }
  const soloPlayers = new Map([[driver.id, { ...driver }]])
  const inputs = new Map(players.map((p) => [p.id, { forward: -1, strafe: 1 }]))
  inputs.set(driver.id, { forward: 1 })
  b.yaw = 2.1
  c.away = true
  d.sprint = d.focus = true
  const previousY = b.y
  for (let i = 0; i < 30; i++) {
    stepCars([solo], soloPlayers, inputs, 1 / 30)
    advanceRides(cars, byId, inputs, 1 / 30)
    for (const p of [driver, b, c, d]) {
      assert.equal(p.x, solo.x)
      assert.equal(p.z, solo.z)
      assert.equal(p.y, groundY(solo.x, solo.z))
      assert.equal(p.vy, 0)
      assert.equal(p.air, false)
    }
  }
  assert.ok(b.y > previousY && car.speed > 0)
  assert.equal(b.yaw, 2.1)
  assert.equal(d.sprint, false)
  assert.equal(d.focus, false)
})

test('temporary disconnection holds the wheel at rest, permits exits and resumes with the same driver', () => {
  const { car, cars, players, byId } = party(3)
  const [driver, b, c] = players
  const inputs = new Map([
    [driver.id, { forward: 1, strafe: 1 }],
    [c.id, { forward: 1 }],
  ])
  driver.away = true
  car.speed = 15
  car.steer = 1
  advanceRides(cars, byId, inputs, 14.9)
  assert.deepEqual([car.x, car.z, car.speed, car.steer], [0, 0, 0, 0])
  assert.equal(car.driver, driver.id)
  assert.equal(driver.car, car.id)
  assert.equal(useRide(driver, cars, byId), false)
  assert.ok(useRide(b, cars, byId))
  assert.deepEqual(car.passengers, [c.id])
  driver.away = false
  advanceRides(cars, byId, inputs, 0.25)
  assert.equal(car.driver, driver.id)
  assert.ok(car.speed > 0 && c.x === driver.x && c.x > 0)
})

test('a remaining offline passenger keeps a reserved seat when the last online rider leaves', () => {
  const { car, cars, players, byId } = party(0)
  const [driver, b, stranger] = players
  assert.ok(toggleCar(driver, cars))
  assert.ok(useRide(b, cars, byId))
  b.away = true
  stranger.squad = 'orange'
  assert.ok(dropRider(driver, cars, byId))
  assert.equal(car.driver, b.id)
  assert.deepEqual(car.passengers, [])
  assert.equal(nearRide(stranger, cars, players), null)
  b.away = false
  advanceRides(cars, byId, new Map([[b.id, { forward: 1 }]]), 0.2)
  assert.ok(b.x > 0 && b.x === car.x)
  assert.ok(useRide(b, cars, byId))
  assert.equal(nearRide(stranger, cars, players), car)
})

for (const reason of ['exit', 'expired session', 'elimination', 'missing driver']) {
  test(`an online passenger takes over after ${reason} and stale seats are removed`, () => {
    const { car, cars, players, byId } = party(4)
    const [driver, b, c, d] = players
    car.speed = 10
    b.away = true
    d.alive = false
    if (reason === 'exit') assert.ok(useRide(driver, cars, byId))
    if (reason === 'expired session') {
      driver.away = true
      assert.ok(dropRider(driver, cars, byId))
      assert.equal(dropRider(driver, cars, byId), false)
    }
    if (reason === 'elimination') driver.alive = false
    if (reason === 'missing driver') byId.delete(driver.id)
    advanceRides(cars, byId, new Map(), 1 / 30)
    if (byId.has(driver.id)) assert.equal(driver.car, null)
    assert.equal(d.car, null)
    assert.equal(car.speed, 0)
    assert.equal(car.driver, c.id)
    assert.deepEqual(car.passengers, [b.id])
    assert.ok(dropRider(b, cars, byId))
    assert.equal(car.driver, c.id)
    assert.deepEqual(car.passengers, [])
    assert.ok(dropRider(c, cars, byId))
    assert.equal(car.driver, null)
  })
}

test('a blocked door never releases a rider, and a safe exit triggers takeover only for the driver', () => {
  const { car, cars, players, byId } = party(2)
  const [driver, rider] = players
  cars.push(parked(1, 5.5), parked(2, -5.5), parked(3, 0, -2.2), parked(4, 0, 2.2))
  for (const p of [driver, rider]) {
    assert.equal(useRide(p, cars, byId), false)
    assert.equal(p.car, car.id)
    assert.equal(car.driver, driver.id)
    assert.deepEqual(car.passengers, [rider.id])
  }
  cars.pop()
  assert.ok(useRide(driver, cars, byId))
  assert.ok(driver.z > 0 && free(driver.x, driver.z) && !isWater(driver.x, driver.z))
  assert.equal(car.driver, rider.id)
  assert.deepEqual(car.passengers, [])
})

test('a passenger exits on dry land when the first door faces the lake', () => {
  const z = -20
  const x = bankCrossings(z).at(-1) + 1.3
  const { car, cars, players, byId } = party(2, parked(0, x, z, 0))
  assert.ok(validVehiclePose(car, cars) && isWater(x - 1.8, z))
  const p = players[1]
  assert.ok(useRide(p, cars, byId))
  assert.ok(p.x > x && free(p.x, p.z) && !isWater(p.x, p.z))
  assert.equal(p.y, groundY(p.x, p.z))
})

test('passengers cannot board through a pillar or from underneath the avenue', () => {
  const { x, z, d } = obstacles.find((o) => o.kind === 'pillar')
  const station = party(1, parked(0, x, z + d / 2 + 1.1))
  const below = party(1, parked(0, 127, avenueZ(127)))
  const p = station.players[1]
  p.z = z - d / 2 - 0.6
  p.y = groundY(p.x, p.z)
  assert.ok(free(p.x, p.z) && !isWater(p.x, p.z))
  assert.equal(nearRide(p, station.cars, station.players), null)
  const q = below.players[1]
  assert.ok(q.y > 0)
  q.y = 0
  assert.equal(useRide(q, below.cars, below.byId), false)
})

test('simultaneous exits leave four distinct places on either side, including after driver handoff', () => {
  for (const id of [0, 1, 2, 3]) {
    for (const order of [
      [0, 1, 2, 3],
      [3, 1, 0, 2],
    ]) {
      const { cars, players, byId, car } = party(4, parked(id, 377, 80, 0))
      const standing = []
      for (const i of order) {
        assert.ok(useRide(players[i], cars, byId))
        const { x, z, y } = players[i]
        assert.equal(players[i].car, null)
        assert.equal(y, groundY(x, z))
        assert.ok(free(x, z) && !isWater(x, z))
        for (const q of standing) assert.ok(Math.hypot(q.x - x, q.z - z) >= 1)
        standing.push(players[i])
      }
      assert.equal(car.driver, null)
      assert.deepEqual(car.passengers, [])
    }
  }
})

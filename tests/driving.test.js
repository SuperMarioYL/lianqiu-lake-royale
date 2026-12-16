import { deckBounds, moonBridge } from '../public/viaduct.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { avoidCars, carPose, createCars, nearCar, stepCars, toggleCar } from '../public/driving.js'
import { BODY_RADIUS, carPoints, free, groundY, inside, isWater, obstacles } from '../public/world.js'
import { vehicleSpec } from '../public/fleet.js'
import { campusEdge } from '../public/districts.js'
import { bridges, bridgeZ as deckCenter, isLake, roadBridges, shores } from '../public/lake.js'
import { avenueZ, keyAt, pointAt, ringRoad, streets } from '../public/paths.js'
import { stepPlayer } from '../public/motion.js'

const bridgeZ = bridges[0].z

function player(x = 0, z = bridgeZ, id = 'me') {
  return { id, x, y: groundY(x, z), z, alive: true, car: null, drop: 0, yaw: 0, air: false, vy: 0 }
}

function parked(id = 0, x = 0, z = bridgeZ, yaw = Math.PI / 2) {
  return { id, x, z, yaw, speed: 0, steer: 0, driver: null }
}

function simulate(cars, p, input, dt) {
  stepCars(cars, new Map([[p.id, p]]), new Map([[p.id, input]]), dt)
}

// Aim a few metres ahead using only the same steering input as a player.
function steerToward(car, x, z) {
  const lateral = Math.cos(car.yaw) * (x - car.x) + Math.sin(car.yaw) * (z - car.z)
  return Math.max(-1, Math.min(1, lateral / 2.5))
}

// Use a constant world-space lookahead on the tight south turn. A fixed
// delta in X would nearly double the steering chord on the diagonal.
function followMoon(car, direction) {
  const look = 3.5
  let lead = look * direction
  for (let n = 0; n < 5; n++) {
    const slope = (deckCenter(moonBridge, car.x + lead) - deckCenter(moonBridge, car.x)) / lead
    lead = (direction * look) / Math.hypot(1, slope)
  }
  const lateral =
    Math.cos(car.yaw) * lead + Math.sin(car.yaw) * (deckCenter(moonBridge, car.x + lead) - car.z)
  const radius = vehicleSpec(car.id).wheelbase * (1.15 + 0.086 * Math.abs(car.speed))
  return (2 * radius * lateral) / (look * look)
}

function corners(car) {
  const { width, length } = vehicleSpec(car.id)
  const c = Math.cos(car.yaw),
    s = Math.sin(car.yaw)
  const points = []
  for (const u of [-width / 2, width / 2]) {
    for (const v of [-length / 2, length / 2]) {
      points.push({ x: car.x + u * c + v * s, z: car.z + u * s - v * c })
    }
  }
  return points
}

test('all twelve independent spawns are reachable, enterable and have an exit', () => {
  const cars = createCars()
  assert.equal(cars.length, 12)
  for (const [id, car] of cars.entries()) {
    assert.deepEqual(car, { ...carPoints[id], id, driver: null, speed: 0, steer: 0 })
    const door = vehicleSpec(id).width / 2 + 0.8
    const p = player(car.x - door * Math.cos(car.yaw), car.z - door * Math.sin(car.yaw))
    assert.ok(free(p.x, p.z) && !isWater(p.x, p.z))
    assert.equal(nearCar(p, cars), car)
    assert.equal(toggleCar(p, cars), true)
    assert.equal(p.car, id)
    simulate(cars, p, { forward: 1 }, 0.5)
    assert.ok(car.speed > 0, `blocked spawn ${id}`)
    assert.equal(toggleCar(p, cars), true)
    assert.ok(free(p.x, p.z) && !isWater(p.x, p.z))
    assert.ok(Math.abs(Math.hypot(p.x - car.x, p.z - car.z) - door) < 1e-6)
    assert.equal(nearCar(p, cars), car)
  }
  cars[0].speed = 12
  assert.equal(createCars()[0].speed, 0)
})

test('the nearest free vehicle admits one grounded live player, including car 0', () => {
  const cars = [parked(), parked(1, 9)]
  const p = player(2)
  for (const state of [{ air: true }, { alive: false }, { drop: 2 }, { y: p.y + 1 }, { x: -5 }]) {
    assert.equal(toggleCar({ ...p, ...state }, cars), false)
  }
  assert.equal(nearCar(p, cars), cars[0])
  assert.ok(toggleCar(p, cars))
  assert.equal(p.car, 0)
  assert.equal(cars[0].driver, p.id)
  assert.equal(toggleCar(player(0, bridgeZ, 'other'), cars), false)
  assert.equal(toggleCar({ ...p, id: 'other' }, cars), false)
  assert.equal(cars[0].driver, p.id)
})

test('entry from the same position accounts for the different bumper distances', () => {
  const p = player(3.78)
  const short = parked(5),
    long = parked(6)
  assert.equal(nearCar(p, [short]), null)
  assert.equal(nearCar(p, [long]), long)
  assert.ok(toggleCar(p, [long]))
  assert.equal(p.car, long.id)
})

test('movement follows the local axes, coasts, brakes, reverses and synchronizes the driver', () => {
  const cars = [parked()],
    p = player()
  assert.ok(toggleCar(p, cars))
  simulate(cars, p, { forward: 1 }, 0.5)
  assert.ok(cars[0].speed > 0 && p.x > 0 && Math.abs(p.z - bridgeZ) < 1e-6)
  const oldX = p.x,
    oldSpeed = cars[0].speed
  simulate(cars, p, undefined, 0.1)
  assert.ok(p.x > oldX && cars[0].speed < oldSpeed)
  simulate(cars, p, { forward: -1 }, 0.5)
  assert.ok(cars[0].speed < 0)
  simulate(cars, p, { forward: -1, strafe: 1 }, 0.2)
  assert.ok(cars[0].yaw < Math.PI / 2)
  assert.equal(p.x, cars[0].x)
  assert.equal(p.z, cars[0].z)
  assert.equal(p.yaw, 0)
  assert.ok(toggleCar(p, cars))
  assert.equal(cars[0].speed, 0)
  assert.equal(cars[0].driver, null)
  assert.equal(p.car, null)
})

for (const id of [0, 1, 2, 3]) {
  const model = vehicleSpec(id),
    other = (id + 1) % 4
  test(`${model.name} stops at a perpendicular ${vehicleSpec(other).name} even during a long tick`, () => {
    const cars = [parked(id), parked(other, 15, bridgeZ, 0)],
      p = player()
    assert.ok(toggleCar(p, cars))
    simulate(cars, p, { forward: 1, sprint: true }, 2)
    const gap = 15 - p.x - (model.length + vehicleSpec(other).width) / 2
    assert.ok(gap >= 0 && gap < 0.005)
    assert.equal(cars[0].speed, 0)
    assert.equal(cars[1].x, 15)
  })

  test(`${model.name} pedestrian clearance follows its width, length and roof height`, () => {
    const car = parked(id),
      side = model.width / 2 + BODY_RADIUS,
      end = model.length / 2 + BODY_RADIUS
    const p = player(0, bridgeZ + 1.3)
    avoidCars(p, [car], 0, bridgeZ + 1.6)
    assert.ok(p.z - bridgeZ >= side && p.z - bridgeZ < side + 0.001)
    const q = player(2.8)
    avoidCars(q, [car], 3.4, bridgeZ)
    assert.ok(q.x >= end && q.x < end + 0.001)
    const high = player(0, bridgeZ + 1.3)
    high.air = true
    high.y += 1.6
    avoidCars(high, [car], 0, bridgeZ + 1.6)
    assert.equal(high.z > bridgeZ + 1.3, model.height >= 1.6)
  })
}

test('shorter wheelbases turn tighter and pitch follows the grade between axles', () => {
  const turns = [0, 1, 2, 3]
    .map((id) => {
      const { wheelbase } = vehicleSpec(id)
      const x = -62,
        z = deckCenter(moonBridge, x),
        car = parked(id, x, z),
        p = player(x, z)
      const rise = groundY(x + wheelbase / 2, z) - groundY(x - wheelbase / 2, z)
      assert.ok(rise > 0.5)
      assert.ok(Math.abs(Math.tan(carPose(car).pitch) * wheelbase - rise) < 1e-8)
      assert.ok(toggleCar(p, [car]))
      simulate([car], p, { forward: 1, strafe: 1 }, 0.4)
      return { wheelbase, turn: car.yaw - Math.PI / 2 }
    })
    .sort((a, b) => a.wheelbase - b.wheelbase)
  for (let i = 1; i < turns.length; i++) {
    assert.ok(turns[i].turn > 0 && turns[i].turn < turns[i - 1].turn)
  }
})

test('the speed cap and braking hold with continuous and out-of-range inputs', () => {
  const cars = [parked(0, -40)],
    p = player(-40)
  assert.ok(toggleCar(p, cars))
  simulate(cars, p, { forward: 100 }, 1.5)
  assert.equal(cars[0].speed, 15)
  simulate(cars, p, { forward: 1, sprint: true }, 1)
  assert.equal(cars[0].speed, 21)
  simulate(cars, p, { forward: -1 }, 0.8)
  assert.ok(Math.abs(cars[0].speed) < 1)
})

test('oncoming drivers meet in the middle without overlapping, including during a long tick', () => {
  function run(ticks, reversed) {
    const a = parked(0, -15),
      b = parked(1, 15, bridgeZ, -Math.PI / 2)
    const cars = reversed ? [b, a] : [a, b]
    const players = new Map(),
      inputs = new Map()
    for (const car of cars) {
      const p = player(car.x, car.z, `driver-${car.id}`)
      assert.ok(toggleCar(p, cars))
      players.set(p.id, p)
      inputs.set(p.id, { forward: 1, sprint: true })
    }
    for (let i = 0; i < ticks; i++) stepCars(cars, players, inputs, 3 / ticks)
    const gap = b.x - a.x - (vehicleSpec(a.id).length + vehicleSpec(b.id).length) / 2
    assert.ok(gap >= 0 && gap < 0.005)
    assert.ok(Math.abs(a.x + b.x) <= 21 / 60)
    for (const car of cars) {
      assert.equal(car.speed, 0)
      assert.equal(players.get(car.driver).x, car.x)
    }
    return cars
  }
  for (const reversed of [false, true]) {
    const server = run(90, reversed)
    assert.deepEqual(run(1, reversed), server)
    assert.deepEqual(run(180, reversed), server)
  }
})

test('the entire car stops at each edge of the slanted campus and the driver can get out', () => {
  for (const [i, [a, b]] of campusEdge.entries()) {
    const [u, v] = campusEdge[(i + 1) % campusEdge.length]
    const length = Math.hypot(u - a, v - b)
    const dx = (b - v) / length,
      dz = (u - a) / length
    // Pick a dry approach clear of trees, keeping every boundary in the test.
    const target = [0.5, 0.25, 0.75, 0.2, 0.8]
      .map((t) => ({ x: a + (u - a) * t, z: b + (v - b) * t }))
      .find(({ x, z }) =>
        [3, 6, 9].every((d) => free(x - d * dx, z - d * dz, 2.9) && !isWater(x - d * dx, z - d * dz)),
      )
    assert.ok(target, `no approach to campus edge ${i}`)
    const car = parked(2, target.x - 8 * dx, target.z - 8 * dz, Math.atan2(dx, -dz))
    const p = player(car.x, car.z)
    assert.ok(toggleCar(p, [car]))
    simulate([car], p, { forward: 1 }, 2)
    const gap = (target.x - car.x) * dx + (target.z - car.z) * dz - vehicleSpec(car.id).length / 2
    assert.ok(gap >= 0 && gap < 0.02, `stopped ${gap}m from edge ${i}`)
    for (const { x, z } of corners(car)) assert.ok(inside(x, z))
    assert.equal(car.speed, 0)
    assert.ok(toggleCar(p, [car]))
    assert.ok(free(p.x, p.z) && !isWater(p.x, p.z))
    assert.equal(nearCar(p, [car]), car)
  }
})

test('a station pillar in the next grid cell blocks both entry and vehicle movement', () => {
  const { length } = vehicleSpec(0)
  const { x, z, d } = obstacles.find(
    (o) => o.kind === 'pillar' && keyAt(o.x, o.z + o.d / 2) !== keyAt(o.x, o.z + (o.d + length) / 2),
  )
  const across = parked(0, x, z + d / 2 + 1.1)
  const outside = player(x, z - d / 2 - 0.6)
  assert.ok(free(outside.x, outside.z) && !isWater(outside.x, outside.z))
  assert.ok(nearCar(player(x, across.z + 1.8), [across]))
  assert.equal(nearCar(outside, [across]), null)
  const cars = [parked(0, x, z + 7, 0)],
    p = player(x, z + 7)
  assert.ok(toggleCar(p, cars))
  simulate(cars, p, { forward: 1 }, 2)
  assert.equal(cars[0].speed, 0)
  assert.notEqual(keyAt(p.x, p.z), keyAt(x, z))
  const gap = p.z - z - (d + length) / 2
  assert.ok(gap >= 0 && gap < 0.02)
})

test('a car on the central avenue cannot lift a pedestrian out of the lower arch', () => {
  const x = 127,
    z = avenueZ(x)
  const cars = [parked(0, x, z)]
  for (const dir of [-1, 1]) {
    for (const under of [true, false]) {
      const p = player(x, z - dir * 4)
      if (under) p.y = 0
      const y = p.y
      for (let frame = 0; frame < 42; frame++) {
        const { x: oldX, z: oldZ } = p
        stepPlayer(p, { forward: 1, strafe: 0, yaw: dir > 0 ? Math.PI : 0 }, 'play', frame / 30, 1 / 30)
        avoidCars(p, cars, oldX, oldZ)
        assert.equal(p.y, y)
        if (under) assert.equal(nearCar(p, cars), null)
      }
      if (under) assert.ok(dir * (p.z - z) > 2)
      else assert.ok(dir * (p.z - z) < -1 && nearCar(p, cars))
    }
  }
})

test('pedestrians slide along an angled parked car but cannot walk through it', () => {
  const car = parked(0, 0, bridgeZ, Math.PI / 4)
  const p = player(1, bridgeZ + 0.8)
  avoidCars(p, [car], 1.1, bridgeZ + 1.1)
  assert.ok((p.x + (p.z - bridgeZ)) / Math.SQRT2 >= vehicleSpec(car.id).width / 2 + BODY_RADIUS)
  assert.ok(Math.abs(p.x - (p.z - bridgeZ) - 0.2) < 1e-5)
  assert.equal(p.y, groundY(p.x, p.z))
  const q = player(2, bridgeZ - 2)
  avoidCars(q, [car], 2.2, bridgeZ - 2.2)
  assert.ok((q.x - (q.z - bridgeZ)) / Math.SQRT2 >= vehicleSpec(car.id).length / 2 + BODY_RADIUS)
})

test('avoidCars ignores drivers, passing cars, and players already inside a stopped car', () => {
  const car = parked()
  const p = player(0, bridgeZ + 1.4)
  p.car = 0
  avoidCars(p, [car], 0, bridgeZ + 1.6)
  assert.equal(p.z, bridgeZ + 1.4)
  p.car = null
  car.speed = -5
  avoidCars(p, [car], 0, bridgeZ + 1.6)
  assert.equal(p.z, bridgeZ + 1.4)
  car.speed = 0
  avoidCars(p, [car], 0, bridgeZ + 1.2)
  assert.equal(p.z, bridgeZ + 1.4)
})

test('a pedestrian under a newly parked car can walk out on a raised bridge and board', () => {
  const car = parked(),
    p = player()
  for (let tick = 0; tick < 10; tick++) {
    const { x, z } = p
    stepPlayer(p, { forward: 1, strafe: 0, yaw: 0 }, 'play', tick / 30, 1 / 30)
    avoidCars(p, [car], x, z)
    assert.equal(p.y, groundY(p.x, p.z))
  }
  assert.ok(car.z - p.z > vehicleSpec(car.id).width / 2 + BODY_RADIUS)
  assert.ok(toggleCar(p, [car]))
  assert.equal(p.y, carPose(car).y)
})

test('sliding into another parked car is blocked regardless of vehicle order', () => {
  const a = parked(0, 4.19, bridgeZ, 0),
    b = parked(1, 0, bridgeZ, Math.PI / 4)
  for (const cars of [
    [a, b],
    [b, a],
  ]) {
    const p = player(2.71, bridgeZ - 0.78)
    avoidCars(p, cars, 2.71, bridgeZ - 0.56)
    assert.equal(p.x, 2.71)
    assert.equal(p.z, bridgeZ - 0.56)
  }
})

test('a blocked door uses the other side and entry cannot cross another vehicle', () => {
  const cars = [parked(), parked(1, 0, bridgeZ - 2.2)],
    p = player()
  assert.ok(toggleCar(p, cars))
  assert.ok(toggleCar(p, cars))
  assert.ok(p.z > bridgeZ)
  cars[1].driver = 'other'
  assert.equal(nearCar(player(0, bridgeZ - 3.6), cars), null)
})

test('a boxed-in driver keeps their seat until there is a clear exit', () => {
  const car = parked()
  const cars = [
    car,
    parked(1, 5.5),
    parked(2, -5.5),
    parked(3, 0, bridgeZ - 2.2),
    parked(4, 0, bridgeZ + 2.2),
  ]
  const p = player()
  assert.ok(toggleCar(p, cars))
  assert.equal(toggleCar(p, cars), false)
  assert.equal(car.driver, p.id)
  assert.equal(p.car, car.id)
  cars.pop()
  assert.ok(toggleCar(p, cars))
  assert.ok(p.z > bridgeZ && free(p.x, p.z) && !isWater(p.x, p.z))
  assert.equal(car.driver, null)
  assert.equal(p.car, null)
})

for (const bridge of bridges) {
  const { x, z, w, d, name, rise } = bridge
  const { from, to } = deckBounds(bridge)
  const center = (at) => deckCenter(bridge, at)
  const moon = bridge === moonBridge
  test(`${name} connects both banks at full speed with the correct crest and grade`, () => {
    const start = from
    const cars = [parked(0, start, center(start), Math.atan2(1, center(start) - center(start + 1)))],
      p = player(start, center(start))
    assert.ok(toggleCar(p, cars))
    let crest = 0,
      ascent = 0,
      descent = 0
    // Travel time includes the approach curves. Integrate the path instead
    // of timing a straight line between the two bridge landings.
    let roadLength = 0
    for (let k = from; k < to; k++) roadLength += Math.hypot(1, center(k + 1) - center(k))
    const maxTicks = Math.ceil(30 * (roadLength / 21 + 1.2))
    for (let tick = 0; tick < maxTicks && p.x < to; tick++) {
      const strafe = moon ? followMoon(cars[0], 1) : steerToward(cars[0], p.x + 7, center(p.x + 7))
      simulate(cars, p, { forward: 1, sprint: true, strafe }, 1 / 30)
      const curved = bridge.bend || moon
      assert.ok(Math.abs(p.z - center(p.x)) < (curved ? 0.25 : 1e-6))
      const pose = carPose(cars[0])
      assert.equal(pose.y, groundY(p.x, p.z))
      assert.equal(p.y, pose.y)
      assert.ok(Math.abs(pose.pitch) < 0.24)
      crest = Math.max(crest, pose.y)
      ascent = Math.max(ascent, pose.pitch)
      descent = Math.min(descent, pose.pitch)
    }
    const quarter = bridge.bend ? from + 13 : moon ? -73 : x - w / 4
    const before = center(quarter - 1),
      after = center(quarter + 1)
    const grade = Math.atan2(
      groundY(quarter + 1, after) - groundY(quarter - 1, before),
      Math.hypot(2, after - before),
    )
    assert.ok(Math.abs(crest - rise) < 0.01)
    assert.ok(grade > (bridge.bend ? 0.1 : 0.16) && ascent > grade && descent < -grade)
    assert.ok(p.x >= to)
    assert.equal(p.y, 0)
    assert.equal(cars[0].speed, 21)
    assert.ok(toggleCar(p, cars))
    assert.ok(free(p.x, p.z) && !isWater(p.x, p.z))
  })

  test(`drivers board and exit at the correct height on the slope of ${name}`, () => {
    const slope = bridge.bend ? from + 21 : moon ? -64 : x - w / 4
    const z = center(slope)
    const car = parked(0, slope, z, 0)
    const p = player(slope - 1.8, z)
    assert.ok(p.y > 1.5 && groundY(slope, z) > p.y + 0.25)
    assert.ok(toggleCar(p, [car]))
    assert.equal(p.y, groundY(slope, z))
    assert.equal(carPose(car).pitch, 0)
    assert.ok(toggleCar(p, [car]))
    assert.equal(p.y, groundY(p.x, p.z))
    assert.ok(p.x < slope - vehicleSpec(car.id).width / 2 - BODY_RADIUS && p.y < groundY(slope, z) - 0.25)
    assert.equal(p.air, false)
    assert.equal(p.vy, 0)
    assert.equal(nearCar(p, [car]), car)
    const east = carPose({ ...car, yaw: Math.PI / 2 })
    const west = carPose({ ...car, yaw: -Math.PI / 2 })
    assert.ok(east.pitch > 0 && west.pitch === -east.pitch)
  })

  test(`cars stop at the railing of ${name}, then can reverse and exit`, () => {
    const cars = [parked(0, x, z, 0)],
      p = player(x, z)
    assert.ok(toggleCar(p, cars))
    simulate(cars, p, { forward: 1 }, 2)
    const { width, length } = vehicleSpec(cars[0].id)
    const front = p.z - length / 2
    // On the S bend the right corner touches the angled rail before the centre.
    const corner = x + width / 2
    const rail = obstacles.find(
      (o) => o.kind === 'railing' && Math.abs(o.x - corner) < o.w / 2 && o.z < z && o.z > z - d,
    )
    assert.ok(rail)
    const padding = rail.ring ? 0.035 : 0
    assert.ok(free(corner, front, padding))
    assert.ok(!free(corner, front - 0.02, padding))
    assert.ok(!isWater(x, front) && isWater(x, z - d / 2 - 0.1))
    assert.equal(cars[0].speed, 0)
    const stop = p.z
    simulate(cars, p, { forward: -1 }, 0.3)
    assert.ok(p.z > stop)
    assert.ok(toggleCar(p, cars))
    assert.ok(free(p.x, p.z) && !isWater(p.x, p.z))
  })
}

test('an inlet cannot slip past the centre or between bumper samples when both corners are dry', () => {
  const [x, z] = shores
    .flat()
    .find(
      ([x, z]) =>
        isWater(x + 0.02, z) &&
        !isWater(x - 0.02, z) &&
        !isWater(x + 0.02, z - 0.5) &&
        !isWater(x + 0.02, z + 0.5) &&
        [2, 5, 8].every((d) => free(x - d, z, 2) && !isWater(x - d, z)),
    )
  for (const offset of [0, 0.5]) {
    const car = parked(0, x - 7, z + offset)
    const p = player(car.x, car.z)
    assert.ok(toggleCar(p, [car]))
    simulate([car], p, { forward: 1 }, 2)
    const { width, length } = vehicleSpec(car.id)
    const front = p.x + length / 2
    assert.equal(car.speed, 0)
    assert.ok(!isWater(front, p.z - width / 2) && !isWater(front, p.z + width / 2))
    assert.ok(!isWater(front, z) && isWater(front + 0.02, z))
    assert.equal(isWater(front + 0.02, p.z), offset === 0)
    assert.ok(toggleCar(p, [car]))
    assert.ok(free(p.x, p.z) && !isWater(p.x, p.z))
  }
})

for (const route of [ringRoad, streets.find((road) => road.kind === 'boulevard')]) {
  const name = route === ringRoad ? 'ring road' : 'central boulevard'
  for (const dir of [1, -1]) {
    test(`a car follows the entire ${name} at speed in the ${dir > 0 ? 'forward' : 'opposite'} direction`, () => {
      let s = dir > 0 ? 0 : route.length
      const start = pointAt(route, s)
      const car = parked(2, start.x, start.z, Math.atan2(dir * start.dx, -dir * start.dz))
      const cars = createCars()
      cars[car.id] = car
      const p = player(car.x, car.z)
      assert.ok(toggleCar(p, cars))
      const crossed = new Set()
      const maxTicks = Math.ceil((route.length / 21 + 2) * 30)
      for (let tick = 0; tick < maxTicks; tick++) {
        const current = pointAt(route, s)
        const ahead = pointAt(route, s + dir * 7)
        const strafe = steerToward(car, ahead.x, ahead.z)
        simulate(cars, p, { forward: 1, sprint: true, strafe }, 1 / 30)
        // Update route progress from actual movement, never from elapsed time.
        const advance = (car.x - current.x) * current.dx + (car.z - current.z) * current.dz
        assert.ok(dir * advance > 0, `blocked at ${s} m (${car.x}, ${car.z})`)
        s += advance
        if (tick >= 60) assert.equal(car.speed, 21)
        const center = pointAt(route, s)
        assert.ok(Math.hypot(car.x - center.x, car.z - center.z) < 0.75)
        assert.ok(!isWater(car.x, car.z))
        assert.equal(p.y, carPose(car).y)
        for (const { x, z } of corners(car)) {
          const offset = (x - center.x) * center.dz - (z - center.z) * center.dx
          assert.ok(Math.abs(offset) < route.width / 2 && inside(x, z) && !isWater(x, z))
        }
        if (route === ringRoad && isLake(car.x, car.z)) {
          const span = roadBridges.find(({ from, to }) => s >= from && s <= to)
          assert.ok(span, `unbridged canal at ${s} m`)
          crossed.add(span)
        }
        if (dir > 0 ? s >= route.length : s <= 0) break
      }
      assert.ok(dir > 0 ? s >= route.length : s <= 0)
      if (route === ringRoad) {
        assert.equal(roadBridges.length, 5)
        assert.equal(crossed.size, roadBridges.length)
      }
      assert.ok(toggleCar(p, cars))
      assert.ok(free(p.x, p.z) && !isWater(p.x, p.z))
      assert.equal(nearCar(p, cars), car)
    })
  }
}

test('offline and eliminated players release their seats and stop their cars', () => {
  const cars = [parked(), parked(1, 9)],
    p = player(),
    q = player(9, bridgeZ, 'q')
  assert.ok(toggleCar(p, cars))
  assert.ok(toggleCar(q, cars))
  p.alive = false
  for (const car of cars) car.speed = 4
  simulate(cars, p, { forward: 1 }, 1 / 30)
  assert.equal(p.car, null)
  assert.ok(cars.every((c) => c.driver == null && c.speed === 0))
})

test('a car parked against the rail cannot push a walker through the lip of the tram arch', () => {
  const span = bridges.find((b) => b.bend)
  const center = (x) => deckCenter(span, x)
  const car = parked(1, 127, center(127), 0.1)
  const driver = player(car.x, car.z)
  const dt = 1 / 30
  assert.ok(toggleCar(driver, [car]))
  for (let i = 0; i < 120; i++) {
    simulate([car], driver, { forward: 1 }, dt)
    if (!car.speed) break
  }
  assert.ok(car.z < center(car.x) - 8 && toggleCar(driver, [car]))
  const x = car.x + 1.7
  for (const dir of [-1, 1]) {
    const p = player(x, center(x) + 14 * dir)
    assert.equal(p.y, 0)
    for (let i = 0; i < 156; i++) {
      const prev = { ...p }
      stepPlayer(p, { forward: 1, strafe: 0, yaw: dir < 0 ? Math.PI : 0 }, 'play', i * dt, dt)
      avoidCars(p, [car], prev.x, prev.z)
      assert.equal(p.y, 0)
      assert.ok(Math.abs(p.z - prev.z + dir * 5.4 * dt) < 1e-7)
      assert.equal(nearCar(p, [car]), null)
    }
  }
})

test('all four cars hold the straight lunar span and pass both reverse curves in either direction', () => {
  const { from, to } = deckBounds(moonBridge)
  for (const id of [0, 1, 2, 3]) {
    for (const direction of [-1, 1]) {
      const straight = parked(id, -31 * direction, 0, (direction * Math.PI) / 2)
      const driver = player(straight.x, straight.z)
      assert.ok(toggleCar(driver, [straight]))
      for (let tick = 0; tick < 130 && direction * straight.x < 31; tick++) {
        simulate([straight], driver, { forward: 1, sprint: true }, 1 / 30)
        assert.ok(Math.abs(straight.z) < 1e-6)
        assert.equal(driver.y, moonBridge.rise)
        assert.ok(Math.abs(carPose(straight).pitch) < 1e-8)
      }
      assert.ok(direction * straight.x >= 31)
      assert.equal(straight.speed, 21)
      for (const sprint of [false, true]) {
        const start = direction > 0 ? from : to
        const end = direction > 0 ? to : from
        const car = parked(id, start, deckCenter(moonBridge, start), (direction * Math.PI) / 2)
        const p = player(start, car.z)
        assert.ok(toggleCar(p, [car]))
        const speed = sprint ? 21 : 15
        const budget = Math.ceil(30 * (193 / speed + 1.3))
        for (let tick = 0; tick < budget && (end - car.x) * direction > 0; tick++) {
          simulate([car], p, { forward: 1, sprint, strafe: followMoon(car, direction) }, 1 / 30)
          assert.ok(Math.abs(car.z - deckCenter(moonBridge, car.x)) < 0.25)
          const pose = carPose(car)
          assert.ok(Math.abs(pose.pitch) < 0.24 && Math.abs(pose.roll) < 0.2)
          assert.equal(p.y, pose.y)
          for (const corner of corners(car)) {
            assert.ok(free(corner.x, corner.z, 0.1))
            assert.ok(!isWater(corner.x, corner.z))
          }
        }
        assert.ok(direction * (car.x - end) >= 0)
        assert.equal(p.y, 0)
        assert.equal(car.speed, speed)
        assert.ok(toggleCar(p, [car]))
      }
    }
  }
})

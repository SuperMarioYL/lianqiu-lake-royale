import {
  BODY_RADIUS as BODY,
  carPoints,
  free,
  groundY,
  pavementY,
  inside,
  isWater,
  obstacles,
} from './world.js'
import { shores } from './lake.js'
import { blockSize, cellKey, insert } from './paths.js'
import { motorcycleSteeringTangent, vehicleSpec } from './fleet.js'

export function createCars() {
  return carPoints.map(({ x, z, yaw }, id) => ({ id, x, z, yaw, speed: 0, steer: 0, driver: null }))
}

// Sample the deck under both axles. Local -Z points forward, positive pitch
// lifts the nose. Keep the centre on the same ground surface as the driver.
export function carPose({ id, x, z, yaw }) {
  const { wheelbase, width } = vehicleSpec(id)
  const dx = (Math.sin(yaw) * wheelbase) / 2,
    dz = (Math.cos(yaw) * wheelbase) / 2
  const rise = pavementY(x + dx, z - dz) - pavementY(x - dx, z + dz)
  const a = (dz * width) / wheelbase,
    b = (dx * width) / wheelbase
  const cross = pavementY(x + a, z + b) - pavementY(x - a, z - b)
  return { y: pavementY(x, z), pitch: Math.atan2(rise, wheelbase), roll: Math.atan2(cross, width) }
}

// Local right is (cos, sin), local forward is (sin, -cos).
function footprint(x, z, yaw, w, d) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const extentX = Math.abs(c) * w + Math.abs(s) * d
  const extentZ = Math.abs(s) * w + Math.abs(c) * d
  return { x, z, c, s, w, d, extentX, extentZ }
}

const scenery = new Map()
function indexBox(box) {
  const { x, z, extentX, extentZ } = box
  insert(scenery, box, x - extentX, z - extentZ, x + extentX, z + extentZ)
}

// Index each wall separately so the walkable court of a concave building stays open.
for (const o of obstacles) {
  if (!o.ring) {
    indexBox(footprint(o.x, o.z, 0, o.w / 2, o.d / 2))
    continue
  }
  for (const [i, [x, z]] of o.ring.entries()) {
    const [u, v] = o.ring[(i + 1) % o.ring.length]
    const yaw = Math.atan2(v - z, u - x)
    const length = Math.hypot(u - x, v - z)
    indexBox(footprint((x + u) / 2, (z + v) / 2, yaw, length / 2, 0.035))
  }
}

// A narrow inlet can slip between two bumper samples. Test its vertex against
// the whole body. Probe just inside the wedge to leave covered crossings dry.
for (const ring of shores) {
  for (const [i, [x, z]] of ring.entries()) {
    const [a, b] = ring.at(i - 1),
      [u, v] = ring[(i + 1) % ring.length]
    if (isWater(x + (a + u - 2 * x) * 1e-6, z + (b + v - 2 * z) * 1e-6)) {
      indexBox(footprint(x, z, 0, 0, 0))
    }
  }
}

function overlaps(a, b) {
  const x = b.x - a.x,
    z = b.z - a.z
  if (Math.abs(x) >= a.extentX + b.extentX || Math.abs(z) >= a.extentZ + b.extentZ) return false
  // Separating axes of both rectangles, including cars at arbitrary angles.
  const c = Math.abs(a.c * b.c + a.s * b.s)
  const s = Math.abs(a.s * b.c - a.c * b.s)
  return (
    Math.abs(x * a.c + z * a.s) < a.w + c * b.w + s * b.d &&
    Math.abs(x * a.s - z * a.c) < a.d + s * b.w + c * b.d &&
    Math.abs(x * b.c + z * b.s) < b.w + c * a.w + s * a.d &&
    Math.abs(x * b.s - z * b.c) < b.d + s * a.w + c * a.d
  )
}

function canDrive(box, fleet, own) {
  const left = Math.floor((box.x - box.extentX) / blockSize),
    right = Math.floor((box.x + box.extentX) / blockSize),
    top = Math.floor((box.z - box.extentZ) / blockSize),
    bottom = Math.floor((box.z + box.extentZ) / blockSize)
  for (let i = left; i <= right; i++) {
    for (let j = top; j <= bottom; j++) {
      const nearby = scenery.get(cellKey(i, j))
      if (!nearby) continue
      for (const o of nearby) if (overlaps(box, o)) return false
    }
  }
  for (const other of fleet) if (other !== own && overlaps(box, other)) return false

  // All four corners must stay inside the slanted campus perimeter.
  const dx = box.s * box.d,
    dz = box.c * box.d,
    wx = box.c * box.w,
    wz = box.s * box.w
  for (const sign of [-1, 1]) {
    const x = box.x + sign * dx,
      z = box.z - sign * dz
    if (!inside(x + wx, z + wz) || !inside(x - wx, z - wz) || isWater(x, z)) return false
  }
  if (isWater(box.x, box.z)) return false
  for (let i = -3; i <= 3; i++) {
    const x = box.x + (dx * i) / 3,
      z = box.z - (dz * i) / 3
    if (isWater(x + wx, z + wz) || isWater(x - wx, z - wz)) return false
  }
  return true
}

function carBox(car) {
  const { width, length } = vehicleSpec(car.id)
  return footprint(car.x, car.z, car.yaw, width / 2, length / 2)
}

function otherCars(car, cars) {
  return cars.filter((o) => o !== car).map(carBox)
}

// A display correction uses a copy of the local vehicle. Exclude only
// that ID, retaining every other vehicle as a collision obstacle.
export function validVehiclePose(car, cars) {
  const body = carBox(car)
  return canDrive(
    body,
    cars.map((o) => (o.id === car.id ? body : carBox(o))),
    body,
  )
}

function parkedContact(car, x, z) {
  const { width, length, height } = vehicleSpec(car.id)
  const side = width / 2 + BODY,
    end = length / 2 + BODY
  const dx = x - car.x,
    dz = z - car.z
  if (Math.abs(car.speed) > 0.1 || dx * dx + dz * dz > side * side + end * end) return null
  const c = Math.cos(car.yaw),
    s = Math.sin(car.yaw)
  const u = dx * c + dz * s,
    v = dx * s - dz * c
  return Math.abs(u) < side && Math.abs(v) < end ? { c, s, u, v, side, end, height } : null
}

// Apply after world movement. Slide along a parked car in its local frame;
// the driver and moving vehicles never push other players.
export function avoidCars(p, cars, prevX, prevZ) {
  if (p.car != null || p.drop > 0) return
  for (const car of cars) {
    const contact = parkedContact(car, p.x, p.z)
    if (!contact) continue
    // A parked bumper can overhang the lip of the tunnel. Use the car's
    // own pavement to reject pedestrians underneath, even outside the lip.
    const height = p.y - groundY(p.x, p.z)
    if (height > contact.height || p.y < groundY(car.x, car.z) - 0.8) continue
    const { c, s, side, end } = contact
    let { u, v } = contact
    const oldU = (prevX - car.x) * c + (prevZ - car.z) * s
    const oldV = (prevX - car.x) * s - (prevZ - car.z) * c
    if (Math.abs(oldU) >= side) u = Math.sign(oldU) * (side + 1e-5)
    else if (Math.abs(oldV) >= end) v = Math.sign(oldV) * (end + 1e-5)
    else continue // A car stopped over this player. Let them walk out.
    const x = car.x + c * u + s * v,
      z = car.z + s * u - c * v
    const clear = free(x, z, BODY) && !cars.some((o) => o !== car && parkedContact(o, x, z))
    p.x = clear ? x : prevX
    p.z = clear ? z : prevZ
    if (!p.air && Math.abs(height) < 0.1) p.y = groundY(p.x, p.z)
    return
  }
}

// Check the entire walking path. A free destination beyond a low wall is not a usable door.
function clearPath(car, x, z, others) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x - car.x, z - car.z) / 0.3))
  for (let i = steps; i >= 0; i--) {
    const px = car.x + ((x - car.x) * i) / steps,
      pz = car.z + ((z - car.z) * i) / steps
    if (!free(px, pz, BODY) || isWater(px, pz)) return false
    const body = footprint(px, pz, 0, BODY, BODY)
    for (const other of others) if (overlaps(body, other)) return false
  }
  return true
}

export function nearCar(player, cars, available = (car) => car.driver == null) {
  if (
    player.car != null ||
    !player.alive ||
    player.air ||
    player.drop > 0 ||
    Math.abs(player.y - groundY(player.x, player.z)) > 0.1
  )
    return null
  let nearest = null,
    best = Infinity
  for (const car of cars) {
    if (!available(car)) continue
    const { width, length } = vehicleSpec(car.id)
    const reach = Math.hypot(width, length) / 2 + 1
    const distance = Math.hypot(car.x - player.x, car.z - player.z)
    if (distance > reach || distance > best || !clearPath(car, player.x, player.z, otherCars(car, cars)))
      continue
    nearest = car
    best = distance
  }
  return nearest
}

function release(car) {
  car.driver = null
  car.speed = car.steer = 0
}

export function seat(player, car) {
  player.x = car.x
  player.z = car.z
  player.y = groundY(car.x, car.z)
  player.vy = 0
  player.air = player.focus = player.sprint = false
}

export function toggleCar(player, cars) {
  if (!player.alive) return false
  if (player.car == null) {
    const car = nearCar(player, cars)
    if (!car) return false
    car.driver = player.id
    player.car = car.id
    seat(player, car)
    return true
  }

  const car = cars.find((c) => c.id === player.car)
  if (!car || car.driver !== player.id) return false
  if (!leaveSeat(player, car, cars)) return false
  release(car)
  return true
}

// Locate a safe door before changing occupancy. A passenger can leave without
// stopping the car or releasing its driver.
export function leaveSeat(player, car, cars, players = []) {
  const c = Math.cos(car.yaw),
    s = Math.sin(car.yaw),
    others = otherCars(car, cars)
  const { width, length, wheelbase } = vehicleSpec(car.id)
  const door = width / 2 + 0.8,
    end = length / 2 + 0.8,
    axle = wheelbase / 2
  const exits = [
    [-door, 0],
    [door, 0],
    [-door, -axle],
    [door, -axle],
    [-door, axle],
    [door, axle],
    [0, -end],
    [0, end],
  ]
  for (const [side, forward] of exits) {
    const x = car.x + side * c + forward * s,
      z = car.z + side * s - forward * c
    if (!clearPath(car, x, z, others)) continue
    // Simultaneous exits are resolved in order. A doorway occupied by a
    // walker or by the last person out cannot be used a second time.
    const y = groundY(x, z)
    let occupied = false
    for (const q of players.values()) {
      if (
        q !== player &&
        q.alive &&
        q.car == null &&
        !q.flight &&
        Math.abs(q.y - y) < 1.9 &&
        Math.hypot(q.x - x, q.z - z) < 2 * BODY + 0.08
      ) {
        occupied = true
        break
      }
    }
    if (occupied) continue
    player.car = null
    player.x = x
    player.z = z
    player.y = y
    player.vy = 0
    player.air = false
    return true
  }
  return false
}

const axis = (n) => (Number.isFinite(n) ? Math.min(1, Math.max(-1, n)) : 0)
const approach = (from, to, step) => from + Math.min(step, Math.max(-step, to - from))

function drive(car, input, fleet, index, dt) {
  const throttle = axis(input?.forward)
  const { kind, wheelbase, speedLimit } = vehicleSpec(car.id)
  const bike = kind === 'bike'
  const brake = throttle * car.speed < 0
  const steering = axis(input?.strafe)
  if (bike) {
    // Strong electric launch, gentle parking reverse and a distinct braking
    // phase when changing direction, even if the key stays held.
    const target = throttle * (throttle < 0 ? 3 : input?.sprint ? speedLimit : 18)
    const acceleration = brake ? 31 : throttle < 0 ? 6 : throttle ? 15 : 6.5
    car.speed = approach(car.speed, brake ? 0 : target, acceleration * dt)
    car.steer = approach(car.steer, steering, (steering ? 8 : 10) * dt)
  } else {
    const target = throttle * (throttle < 0 ? 7 : input?.sprint ? speedLimit : 15)
    car.speed = approach(car.speed, target, (brake ? 26 : throttle ? 11 : 7) * dt)
    car.steer = approach(car.steer, steering, 6 * dt)
  }
  if (!car.speed) return

  const distance = car.speed * dt
  const own = fleet[index]
  const turn = bike
    ? (distance * motorcycleSteeringTangent(car.speed, car.steer)) / wheelbase
    : (distance * car.steer) / (wheelbase * (1.15 + 0.086 * Math.abs(car.speed)))
  // Try rolling straight if the swing of a turn would catch a corner.
  for (let i = 0; i < (turn ? 2 : 1); i++) {
    const yaw = car.yaw + (i === 0 ? turn : 0)
    const x = car.x + Math.sin(yaw) * distance,
      z = car.z - Math.cos(yaw) * distance
    const next = footprint(x, z, yaw, own.w, own.d)
    if (canDrive(next, fleet, own)) {
      car.x = x
      car.z = z
      car.yaw = yaw
      fleet[index] = next
      return
    }
  }
  car.speed = 0
}

// Inputs are the same server-validated, timeout-filtered axes used on foot.
export function stepCars(cars, players, inputs, dt) {
  if (!Number.isFinite(dt) || dt <= 0) return
  const drivers = []
  for (const [index, car] of cars.entries()) {
    if (car.driver == null) continue
    const player = players.get(car.driver)
    if (!player?.alive || player.car !== car.id) {
      if (player?.car === car.id) player.car = null
      release(car)
      continue
    }
    drivers.push({ index, car, player, input: inputs.get(car.driver) })
  }
  if (!drivers.length) return
  // Advance all cars in the same substep. Otherwise a long tick lets the first
  // driver cover the entire gap while oncoming traffic is effectively parked.
  const fleet = cars.map(carBox)
  const steps = Math.ceil(dt * 60)
  const step = dt / steps
  for (let i = 0; i < steps; i++) {
    for (const { index, car, input } of drivers) drive(car, input, fleet, index, step)
  }
  for (const { car, player } of drivers) seat(player, car)
}

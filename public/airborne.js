// The world owns one continuous flight. Boarding deadlines belong to individual
// seats, so a late arrival never rewinds the aircraft for an earlier passenger.
import { BODY_RADIUS, free, groundY, inside, isWater, overlaps, propHeight } from './world.js'
import { trackGap } from './paths.js'
import { bankDistance, isLake } from './lake.js'
import { arcadeRoof } from './arcade-site.js'
import { vehicleSpec } from './fleet.js'

const startZ = 566,
  endZ = -870,
  centreX = 48,
  radius = 167
const leg = startZ - endZ,
  turn = Math.PI * radius,
  speed = 39.5
const circuit = 2 * (leg + turn)
export const FERRY_PERIOD = circuit / speed
export const SEATS = 16
export const BOARD_TIME = 18
export const OPEN_HEIGHT = 58
export const CRUISE_HEIGHT = 226
const smooth = (t) => t * t * (3 - 2 * t)
const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt))

export function carrierAt(time) {
  let s = (((time * speed + 234) % circuit) + circuit) % circuit
  const eastbound = s < leg + turn
  if (!eastbound) s -= leg + turn
  const angle = Math.max(0, s - leg) / radius
  const yaw = (eastbound ? 0 : Math.PI) + angle
  const bank = angle ? Math.min(1, angle * 3, (Math.PI - angle) * 3) : 0
  const z =
    s < leg ? (eastbound ? startZ - s : endZ + s) : (eastbound ? endZ : startZ) - radius * Math.sin(yaw)
  return {
    x: centreX - radius * Math.cos(yaw),
    y: CRUISE_HEIGHT,
    z,
    yaw,
    roll: -0.16 * smooth(Math.max(0, bank)),
  }
}

export function altitude(p) {
  return Math.max(0, p.y - groundY(p.x, p.z))
}

// Seat offsets are also used by the renderer when it draws a group boarding.
export const exitTime = (index = 0) => 0.17 + 0.039 * Math.floor(index / 2)
export function rampPosition(plane, index = 0, remaining = BOARD_TIME) {
  const side = index % 2 ? 0.46 : -0.46
  const run = smooth(Math.min(1, Math.max(0, remaining / exitTime(index))))
  const back = 9.62 - (0.79 + Math.floor(index / 2) * 0.89) * run
  const c = Math.cos(plane.yaw),
    s = Math.sin(plane.yaw),
    across = side * Math.cos(plane.roll)
  return {
    x: plane.x + c * across - s * back,
    z: plane.z + s * across + c * back,
    y: plane.y + side * Math.sin(plane.roll),
  }
}

export function board(p, time) {
  const plane = carrierAt(time)
  Object.assign(p, rampPosition(plane, p.index), {
    yaw: plane.yaw,
    pitch: 0,
    vy: 0,
    air: true,
    flight: 'plane',
    stageTime: 0,
    // Automatic exits follow the same row order as a simultaneous manual jump.
    drop: BOARD_TIME - (exitTime(SEATS - 1) - exitTime(p.index)),
    airVX: 0,
    airVZ: 0,
    open: 0,
    bank: 0,
    brake: 0,
    landing: null,
    focus: false,
    sprint: false,
  })
}

// Keep the inflated tips clear of structures alongside the pilot. The
// lowest part of a banked wing is still above the pilot's head.
const wingRadius = 4.3
function wingFloor(x, z) {
  const top = propHeight(x, z, Infinity, wingRadius, 0)
  return Math.max(top, overlaps(arcadeRoof, x, z, wingRadius) ? arcadeRoof.h : 0) - 2
}
function headroom(x, z, r = BODY_RADIUS) {
  // The ring around a tree or a facade has no effect on a high flyover.
  // Leave space for roof trim and for a fully deployed canopy near tall lots.
  const floor = groundY(x, z)
  const top = propHeight(x, z, Infinity, r, floor)
  return Math.max(
    wingFloor(x, z),
    floor,
    top > floor ? top + (top > 9 ? 9 : 3) : floor,
    overlaps(arcadeRoof, x, z, r) ? arcadeRoof.h + 2 : 0,
  )
}

// Hold a touchdown point for the last few metres of a crowded descent.
// A passenger below the deck is not an obstacle to someone above it.
const landingGap = 2
function landingSpots(p, players) {
  if (!players || players.length < 2 || altitude(p) > 6) return
  const spots = []
  let close = false
  for (const q of players) {
    if (q.index === p.index || q.alive === false || q.car != null) continue
    const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2
    if (d > 20 ** 2) continue
    if (q.flight) {
      if (q.flight !== 'glide' || altitude(q) > 9) continue
      if (q.landing?.hold) spots.push(q.landing)
    } else {
      if (q.y + 2 < groundY(q.x, q.z)) continue
      spots.push(q)
    }
    if (d < 3.5 ** 2) close = true
  }
  return close || p.landing?.hold ? spots : undefined
}

// At 15 Hz a client can still be holding flight controls when the first
// on-foot snapshot arrives. Leave a short runout on dry ground. Check
// actual water at the rim so a bridge or island can still accept a pilot.
const runout = 1.45
const rim = Array.from({ length: 8 }, (_, i) => [
  runout * Math.cos((i * Math.PI) / 4),
  runout * Math.sin((i * Math.PI) / 4),
])
function dryLanding(x, z) {
  if (!isLake(x, z) && bankDistance(x, z) > runout) return true
  return !isWater(x, z) && !rim.some(([dx, dz]) => isWater(x + dx, z + dz))
}

export function landingClear(x, z, cars = [], spots) {
  if (spots) for (const q of spots) if ((x - q.x) ** 2 + (z - q.z) ** 2 < landingGap ** 2) return false
  if (!free(x, z, 0.9) || !dryLanding(x, z) || trackGap(x, z) < 3 || overlaps(arcadeRoof, x, z, 1.4))
    return false
  if (wingFloor(x, z) > groundY(x, z)) return false
  for (const car of cars) {
    const spec = vehicleSpec(car.id)
    // A moving vehicle can enter the last metres of a clear descent.
    // Reserve a short strip along its current motion, including reverse.
    const r = spec.length * 0.5 + 1.12
    const ax = x - car.x,
      az = z - car.z
    if (ax * ax + az * az < r * r) return false
    const run = (car.speed || 0) * 0.5
    if (Math.abs(run) < 0.12 || Math.abs(ax) > Math.abs(run) + r || Math.abs(az) > Math.abs(run) + r) continue
    const dx = Math.sin(car.yaw) * run,
      dz = -Math.cos(car.yaw) * run
    const u = Math.min(1, Math.max(0, (ax * dx + az * dz) / (run * run)))
    if ((ax - dx * u) ** 2 + (az - dz * u) ** 2 < r * r) return false
  }
  return true
}

// A blocked or wet patch never pins the glider above a roof. Pick a nearby
// open landing once, with an unobstructed route at the current altitude.
function findClearing(p, cars, spots) {
  // Step across a pedestrian's path instead of following them along it.
  // Keep the route feasible even if they enter during the last 12 cm.
  const nearby = spots && spots.find((q) => !q.hold && (p.x - q.x) ** 2 + (p.z - q.z) ** 2 < landingGap ** 2)
  const heading = nearby ? Math.atan2(nearby.x - p.x, p.z - nearby.z) : Math.atan2(p.airVZ, p.airVX)
  for (let rad = 1.5; rad < 300; rad += rad < 25 ? 1.6 : 3) {
    const slices = Math.min(72, Math.ceil(rad * 2) + 9)
    for (let i = 0; i < slices; i++) {
      const a = heading + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2 * Math.PI) / slices
      const dx = Math.cos(a),
        dz = Math.sin(a)
      const x = p.x + rad * dx,
        z = p.z + rad * dz
      if (!landingClear(x, z, cars, spots) || groundY(x, z) > p.y) continue
      let blocked = false
      for (let s = 1; s < rad; s += 1.3) {
        if (headroom(p.x + dx * s, p.z + dz * s) > p.y - (nearby ? 0 : 0.12)) {
          blocked = true
          break
        }
      }
      if (!blocked) return { x, z }
    }
  }
  return null
}

export function finishFlight(p) {
  Object.assign(p, {
    y: groundY(p.x, p.z),
    air: false,
    flight: null,
    drop: 0,
    open: 0,
    bank: 0,
    brake: 0,
    stageTime: 0,
    vy: 0,
    airVX: 0,
    airVZ: 0,
    landing: null,
  })
}

function descend(p, input, dt, cars, players) {
  const yaw = input.yaw ?? p.yaw
  const forward = input.forward || 0,
    side = input.strafe || 0
  const glide = p.flight === 'glide'
  p.stageTime += dt
  if (glide) p.open = smooth(Math.min(1, p.stageTime / 0.68))
  const boost = input.sprint ? 1 : 0
  const brake = glide ? Math.max(0, -forward) : 0
  p.brake = ease(p.brake, brake, 7, dt)
  p.bank = ease(p.bank, side, 5, dt)
  const travel = glide ? 19 + boost * 4 : 18 + boost * 6
  let along = forward >= 0 ? 6 + (travel - 6) * forward : 6 + forward * (glide ? 11 : 17)
  let across = travel * side * 0.89
  const norm = Math.max(1, Math.hypot(along, across) / travel)
  along /= norm
  across /= norm
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw)
  p.airVX = ease(p.airVX, sin * along + cos * across, glide ? 3.8 : 2.2, dt)
  p.airVZ = ease(p.airVZ, -cos * along + sin * across, glide ? 3.8 : 2.2, dt)
  const high = headroom(p.x, p.z, 0.95)
  const clearance = p.y - high
  const sink = glide ? 9.3 + boost * 3.6 - brake * 3.7 : 37 + boost * 12
  p.vy = ease(p.vy, -sink, glide ? 5.4 : 1.6, dt)
  const spots = glide && clearance < 6 && landingSpots(p, players)
  const assist = glide && clearance < 30 && !landingClear(p.x, p.z, cars, spots)
  if (assist && !p.landing) p.landing = findClearing(p, cars, spots)
  if (p.landing && !landingClear(p.landing.x, p.landing.z, cars, spots)) p.landing = null
  if (spots && !p.landing?.hold && (p.landing || !assist)) {
    const { x, z } = p.landing || p
    p.landing = { x, z, hold: true }
  }
  let dx = p.airVX * dt,
    dz = p.airVZ * dt
  if (p.landing) {
    const tx = p.landing.x - p.x,
      tz = p.landing.z - p.z
    const d = Math.hypot(tx, tz)
    const minSpeed = p.landing.hold && clearance < 2.3 ? 14 : 6
    const step = Math.min(d, Math.max(minSpeed, Math.min(20, d * 2.6)) * dt)
    dx = d > 0 ? (tx * step) / d : 0
    dz = d > 0 ? (tz * step) / d : 0
    p.airVX = dx / dt
    p.airVZ = dz / dt
    // Wait above head height while crossing a busy patch. Resume descent
    // once the target is reached instead of re-applying horizontal input.
    if (!p.landing.hold || d > step) {
      const room = Math.max(0, clearance - (p.landing.hold ? 2.3 : 0.35))
      p.vy = Math.max(p.vy, (-room * step) / Math.max(d, 0.01))
    }
    if (d <= step + 0.001 && !p.landing.hold) p.landing = null
  }
  const canPass = (x, z) => {
    if (!inside(x, z, BODY_RADIUS)) return false
    const top = headroom(x, z)
    if (top > p.y) return false
    if (p.landing || assist || !glide) return true
    return p.y - headroom(x, z, 0.95) >= 30 || landingClear(x, z, cars, spots)
  }
  if (canPass(p.x + dx, p.z + dz)) {
    p.x += dx
    p.z += dz
  } else {
    if (canPass(p.x + dx, p.z)) p.x += dx
    else p.airVX = 0
    if (canPass(p.x, p.z + dz)) p.z += dz
    else p.airVZ = 0
    p.landing = null
  }
  const floor = groundY(p.x, p.z)
  const top = headroom(p.x, p.z)
  const settle = glide && landingClear(p.x, p.z, cars, spots)
  const bottom = settle ? floor : Math.min(p.y, top + 0.26)
  if (settle && p.y - floor < 4.2) p.vy = Math.max(p.vy, -3.3 - Math.max(0, p.y - floor) * 1.57)
  p.y = Math.max(bottom, p.y + p.vy * dt)
  if (settle && p.y <= floor + 0.008) finishFlight(p)
  else p.drop = Math.max(0.01, altitude(p) / Math.max(6, -p.vy))
}

// time is the world time at the end of dt. Commands are edge-triggered,
// so the same key press cannot both leave the aircraft and open the canopy.
export function stepFlight(p, input, time, dt, cars = [], players) {
  if (!p.flight || !(dt > 0) || !Number.isFinite(dt)) return
  const count = Math.ceil(dt * 30),
    step = dt / count
  for (let i = 0; i < count && p.flight; i++) {
    const now = time - (count - 1 - i) * step
    const action = (input.jump || input.interact) && i === 0
    if (p.flight === 'plane') {
      const plane = carrierAt(now)
      if (action) p.drop = Math.min(p.drop, exitTime(p.index))
      p.drop = Math.max(0, p.drop - step)
      p.stageTime += step
      if (p.drop > 1e-6) {
        Object.assign(p, rampPosition(plane, p.index, p.drop))
        continue
      }
      const lane = p.index % 2 ? 1 : -1
      // Two exit lanes start on different sides of the deck. Preserve
      // their separation when two players jump on the same network tick.
      Object.assign(p, rampPosition(plane, p.index, 0), {
        flight: 'dive',
        stageTime: 0,
        drop: 6,
        vy: -5,
        airVX: Math.sin(plane.yaw) * 19 + lane * 5 * Math.cos(plane.yaw),
        airVZ: -Math.cos(plane.yaw) * 19 + lane * 5 * Math.sin(plane.yaw),
      })
    } else if (p.flight === 'dive' && (action || p.y - headroom(p.x, p.z, 1.4) <= OPEN_HEIGHT)) {
      p.flight = 'glide'
      p.stageTime = 0
    }
    descend(p, input, step, cars, players)
  }
}

// Rebuild the short visual prediction from each 15 Hz snapshot. Advancing
// whole server ticks and interpolating the remainder avoids changing the
// diversion decision each time a 60/120 Hz display crosses a tick boundary.
// A stage transition is shown only when the server has confirmed it.
const animated = ['x', 'y', 'z', 'airVX', 'airVZ', 'vy', 'drop', 'open', 'stageTime', 'bank', 'brake']
export function predictFlight(me, input, snapshot, time) {
  const intent = { ...input, jump: false, interact: false }
  let pose = { ...me, yaw: input.yaw, pitch: input.pitch }
  const ticks = Math.min(6, Math.max(0, (time - snapshot.time) * 30))
  for (let i = 0; i < ticks; i++) {
    const next = { ...pose }
    stepFlight(next, intent, snapshot.time + (i + 1) / 30, 1 / 30, snapshot.cars, snapshot.players)
    if (next.flight !== me.flight) break
    const weight = ticks - i
    if (weight < 1 - 1e-8) {
      for (const key of animated) pose[key] += (next[key] - pose[key]) * weight
      break
    }
    pose = next
  }
  return pose
}

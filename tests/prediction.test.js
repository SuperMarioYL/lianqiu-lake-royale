import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Match } from '../server/match.js'
import { board, predictFlight } from '../public/airborne.js'
import { stepCars, validVehiclePose } from '../public/driving.js'
import { vehicleSpec } from '../public/fleet.js'
import { stepPlayer } from '../public/motion.js'
import { LocalPrediction } from '../public/prediction.js'
import { BODY_RADIUS, free, groundY } from '../public/world.js'

const dt = 1 / 30
const tickMs = 1000 / 30
const control = (changes = {}) => ({ forward: 0, strafe: 0, yaw: 0, pitch: 0, ...changes })
const runner = (x = 0, z = 0) => ({
  id: 'rider',
  seq: -1,
  alive: true,
  index: 0,
  car: null,
  flight: null,
  drop: 0,
  boost: 0,
  air: false,
  vy: 0,
  x,
  z,
  y: groundY(x, z),
  yaw: 0,
  pitch: 0,
  jumpGrace: 0,
  jumpBuffer: 0,
})
const bike = (player, changes = {}) => ({
  id: 8,
  driver: player.id,
  speed: 0,
  steer: 0,
  x: player.x,
  z: player.z,
  yaw: Math.PI / 2,
  ...changes,
})
const state = (p, time = 0, cars = []) => ({ time, players: [p], cars })
function close(a, b, epsilon = 0.00001) {
  assert.ok(Math.abs(a - b) < epsilon, a + ' differs from ' + b)
}

test('only unacknowledged commands replay and a consumed jump starts on its first visible frame', () => {
  const p = runner(),
    sim = new LocalPrediction()
  const jump = control({ strafe: 1, jump: true }),
    next = control({ strafe: -1 })
  sim.accept(state(p), p, 0)
  sim.sent(0, jump, 0)
  const first = sim.sample(dt, next, 0, 0).player
  assert.ok(first.air && first.y > p.y && first.x > p.x)
  const ack = { ...p, seq: 0, shield: 22 }
  stepPlayer(ack, jump, 'play', dt, dt)
  sim.sent(1, next, tickMs)
  sim.accept(state(ack, dt), ack, tickMs)
  const second = sim.sample(dt, next, dt, tickMs).player
  const expected = { ...ack }
  stepPlayer(expected, next, 'play', dt * 2, dt)
  for (const key of ['x', 'y', 'z', 'vy', 'shield', 'jumpBuffer', 'jumpGrace'])
    close(second[key], expected[key])
  assert.equal(first.x, ack.x)
  assert.equal(p.air, false)
  assert.equal(ack.x, first.x)
  sim.sent(1, jump, tickMs)
  sim.accept(state(p), p, tickMs)
  assert.equal(sim.sample(0, next, dt, tickMs).player.shield, 22)
})

test('a held input does not keep renewing the landing buffer and a new tap survives the next snapshot', () => {
  const sim = new LocalPrediction()
  const p = { ...runner(), air: true, vy: -2 }
  p.y += 0.82
  const held = control({ jump: true })
  sim.accept(state(p), p, 0)
  for (let i = 0; i < 10; i++) sim.sent(i, held, i * tickMs)
  const settled = sim.sample(dt, held, 10 * dt, 10 * tickMs).player
  assert.equal(settled.air, false)
  assert.equal(settled.jumpBuffer, 0)
  const last = { ...p, seq: 9, vy: -2, y: groundY(p.x, p.z) + 0.12 }
  sim.accept(state(last, 10 * dt), last, 10 * tickMs)
  sim.sent(10, control(), 10 * tickMs)
  sim.sent(11, held, 11 * tickMs)
  const rebound = sim.sample(0, control(), 12 * dt, 12 * tickMs).player
  assert.ok(rebound.air && rebound.vy > 0)
  assert.equal(rebound.jumpBuffer, 0)
})

test('vehicle replay isolates the driver, accounts for parked traffic, and preserves remote occupants', () => {
  const sim = new LocalPrediction()
  const p = { ...runner(-17), car: 8 }
  const mine = bike(p, { speed: 24, passengers: ['friend'] })
  const distant = bike(p, { id: 0, driver: 'other', x: 0, passengers: ['visitor'] })
  const cars = [distant, mine]
  const packet = state(p, 0, cars)
  const original = structuredClone(packet)
  sim.accept(packet, p, 0)
  const throttle = control({ forward: 1, sprint: true })
  for (let i = 0; i < 10; i++) sim.sent(i, throttle, i * tickMs)
  const { car, player } = sim.sample(dt, throttle, 10 * dt, 10 * tickMs)
  assert.ok(car.x > mine.x + 8 && validVehiclePose(car, cars))
  assert.equal(player.x, car.x)
  assert.equal(player.z, car.z)
  assert.equal(player.yaw, car.yaw)
  assert.equal(player.y, groundY(car.x, car.z))
  assert.deepEqual(packet, original)
  assert.equal(validVehiclePose({ ...car, x: 0 }, cars), false)
  assert.equal(validVehiclePose({ ...car, x: mine.x }, cars), true)
})

test('passengers, driver swaps, flight, respawns and reconnects never inherit prediction', () => {
  const sim = new LocalPrediction()
  const p = { ...runner(), car: 8 }
  const car = bike(p),
    advance = control({ forward: 1 })
  sim.accept(state(p, 0, [car]), p, 0)
  sim.sent(0, advance, 0)
  assert.ok(sim.sample(dt, advance, dt, tickMs).car.x > 0)
  const ride = { ...car, driver: 'friend', passengers: [p.id] }
  sim.accept(state(p, dt, [ride]), p, tickMs)
  sim.sent(1, advance, tickMs)
  assert.deepEqual(sim.sample(dt, advance, dt, tickMs), { player: p, car: null })
  sim.accept(state(p, 2 * dt, [car]), p, 2 * tickMs)
  close(sim.sample(dt, control(), 2 * dt, 2 * tickMs).car.x, 0)
  const onFoot = runner()
  sim.accept(state(onFoot, 3 * dt), onFoot, 3 * tickMs)
  sim.sent(2, control({ jump: true }), 3 * tickMs)
  assert.ok(sim.sample(dt, control(), 3 * dt, 3 * tickMs).player.air)
  const dead = { ...onFoot, alive: false }
  sim.accept(state(dead, 4 * dt), dead, 4 * tickMs)
  assert.deepEqual(sim.sample(dt, advance, 4 * dt, 4 * tickMs).player, dead)
  sim.accept(state(onFoot, 5 * dt), onFoot, 5 * tickMs)
  assert.equal(sim.sample(dt, control(), 5 * dt, 5 * tickMs).player.air, false)
  const pilot = { ...onFoot }
  board(pilot, 6 * dt)
  const packet = state(pilot, 6 * dt)
  sim.accept(packet, pilot, 6 * tickMs)
  sim.sent(3, control({ jump: true }), 6 * tickMs)
  assert.deepEqual(
    sim.sample(dt, advance, 8 * dt, 8 * tickMs).player,
    predictFlight(pilot, advance, packet, 8 * dt),
  )
  sim.accept(state(onFoot, 9 * dt), onFoot, 9 * tickMs)
  assert.equal(sim.sample(dt, control(), 9 * dt, 9 * tickMs).player.air, false)
  sim.reset()
  assert.equal(sim.sample(dt, advance, 0, 0), null)
  sim.accept(state(onFoot), onFoot, 0)
  close(sim.sample(dt, control(), 0, 0).player.x, 0)
})

test('a network stall freezes extrapolation and a large authoritative relocation snaps to the new street', () => {
  const sim = new LocalPrediction()
  const p = runner()
  const input = control({ strafe: 1, sprint: true })
  sim.accept(state(p), p, 0)
  let pose
  for (let i = 0; i < 11; i++) {
    sim.sent(i, input, i * tickMs)
    pose = sim.sample(dt, input, i * dt, i * tickMs)
  }
  for (let i = 11; i < 60; i++) {
    sim.sent(i, input, i * tickMs)
    assert.deepEqual(sim.sample(dt, input, i * dt, i * tickMs), pose)
  }
  const resume = { ...runner(16), seq: 59 }
  sim.accept(state(resume, 2), resume, 2000)
  close(sim.sample(dt, control(), 2, 2000).player.x, resume.x)
  const relocated = runner(-12)
  sim.accept(state(relocated, 2.1), relocated, 2100)
  close(sim.sample(dt, control(), 2.1, 2100).player.x, relocated.x)
})

test('low-rate steps cannot slip through a parked car or a bridge rail', () => {
  for (const parked of [false, true]) {
    const p = runner(parked ? -3 : 0, parked ? 0 : 3)
    const cars = parked ? [bike(p, { id: 0, driver: null, x: 0, yaw: 0 })] : []
    const sim = new LocalPrediction()
    const input = control({ forward: 1, yaw: parked ? Math.PI / 2 : Math.PI, sprint: true })
    sim.accept(state(p, 0, cars), p, 0)
    for (let i = 0; i < 10; i++) {
      sim.sent(i, input, i * tickMs)
      if (i % 3 !== 0) continue
      const { player } = sim.sample(0.1, input, i * dt, i * tickMs)
      assert.ok(free(player.x, player.z, BODY_RADIUS, player.y))
      if (parked) assert.ok(player.x < -vehicleSpec(0).width / 2 - BODY_RADIUS)
      else assert.ok(player.z < 5.5)
    }
  }
})

// A virtual clock feeds an ordered, jittery uplink into the actual match.
// Independent downlink delays may bunch several snapshots into one render.
function simulate(fps, latency, jitter, riding) {
  const hz = 720
  const start = runner(377, 50)
  const cars = riding ? [bike(start, { yaw: 0 })] : []
  const game = new Match([{ id: start.id }], {
    fill: false,
    seed: 42,
    cars,
    updateCars(game, dt) {
      stepCars(cars, game.byId, game.inputs, dt)
    },
  })
  const me = game.players[0]
  game.spawn(me, false)
  Object.assign(me, start, { car: riding ? 8 : null })
  const packet = () => ({ ...game.snapshot(), cars: cars.map((c) => ({ ...c })) })
  const simulation = new LocalPrediction()
  const first = packet()
  simulation.accept(first, first.players[0], 0)
  const up = [],
    down = []
  function enqueue(queue, i, msg, phase) {
    const delay = latency + jitter * Math.sin(i * 0.07 + phase)
    const at = Math.max(queue.at(-1)?.at ?? 0, i + Math.round((delay * hz) / 1000))
    queue.push({ at, msg })
  }
  let seq = 0,
    jumps = 0,
    landings = 0,
    peak = 0,
    descending = false,
    previous
  for (let i = 0; i < hz * 6; i++) {
    const t = i / hz,
      ms = 1000 * t
    const strafe = riding
      ? t >= 0.45 && t < 0.68
        ? 0.25
        : t >= 0.68 && t < 0.92
          ? -0.24
          : 0
      : t < 1.6
        ? 0
        : t < 1.9
          ? 0.4
          : t < 2.2
            ? -0.4
            : 0
    const input = control({
      forward: +(t >= 0.2 && t < 2.5),
      sprint: t > 0.5 && t < 1.8,
      strafe,
      jump: i === hz && !riding,
    })
    if (i % (hz / 30) === 0) {
      simulation.sent(seq, input, ms)
      enqueue(up, i, { ...input, seq: seq++ }, 0)
      input.jump = false // the network timer consumed a quick tap before render
    }
    while (up.length && up[0].at <= i) game.input(me.id, up.shift().msg)
    if (i % (hz / 30) === 0) game.tick(dt)
    if (i % (hz / 15) === 0) enqueue(down, i, packet(), 0.95)
    while (down.length && down[0].at <= i) {
      const snap = down.shift().msg
      simulation.accept(snap, snap.players[0], ms)
    }
    if (i % (hz / fps) !== 0) continue
    const { player: p, car } = simulation.sample(1 / fps, input, t + 0.05, ms)
    assert.ok(free(p.x, p.z))
    if (riding) assert.ok(validVehiclePose(car, cars))
    if (previous) {
      const horizontalSpeed = Math.hypot(p.x - previous.x, p.z - previous.z) * fps
      // Travel plus a small visual correction budget, without position snaps.
      assert.ok(horizontalSpeed < (riding ? 30.1 : 11))
      assert.ok(Math.abs(p.y - previous.y) * fps < 9)
      if (p.air && !previous.air) jumps++
      if (!p.air && previous.air) landings++
      if (p.y < previous.y - 0.001) descending = true
      if (descending) assert.ok(p.y - previous.y < 0.005)
    }
    peak = Math.max(peak, p.y)
    if (i === hz && !riding) assert.ok(p.air && p.y > 0)
    previous = p
  }
  assert.ok(Math.hypot(previous.x - me.x, previous.z - me.z) < 0.002)
  assert.ok(start.z - me.z > 10)
  if (!riding) {
    assert.deepEqual([jumps, landings], [1, 1])
    assert.ok(peak > 1.1 && peak < 1.3)
  }
}

test('input, jump arcs and driving converge across render rates and simulated round trips', () => {
  for (const [fps, latency, jitter] of [
    [15, 150, 35],
    [60, 70, 30],
    [120, 110, 40],
    [144, 1, 0],
  ]) {
    simulate(fps, latency, jitter, false)
    simulate(fps, latency, jitter, true)
  }
})

test('a blocked uplink cannot keep replaying an unsent tap as fresh snapshots arrive', () => {
  const sim = new LocalPrediction()
  const me = runner()
  sim.accept(state(me), me, 0)
  sim.sent(0, control(), 0)
  const ack = { ...me, seq: 0 }
  for (let i = 1; i <= 90; i++) {
    const now = (i * 1000) / 60
    if (i % 4 === 0) sim.accept(state(ack, i / 60), ack, now)
    const { player } = sim.sample(1 / 60, control({ strafe: 1, jump: i > 40 }), i / 60, now)
    assert.ok(Math.abs(player.x - me.x) < 0.56)
    assert.equal(player.air, false)
    if (i > 50) close(player.x, me.x, 0.005)
  }
  sim.sent(1, control({ jump: true }), 1501)
  const { player } = sim.sample(1 / 60, control(), 1.52, 1520)
  assert.ok(player.air && player.vy > 0)
})

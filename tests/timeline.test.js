import test from 'node:test'
import assert from 'node:assert/strict'
import { RemoteTimeline } from '../public/timeline.js'

const tick = 1 / 15
const ms = (seconds) => seconds * 1000
const equal = (v, expected) => assert.ok(Math.abs(v - expected) < 1e-8, v + ' vs ' + expected)

function player(id, x, extra) {
  return Object.freeze({ id, x, y: 0, z: 0, yaw: 0, pitch: 0, alive: true, hp: 100, car: null, ...extra })
}

function snapshot(time, players, cars = [], events = []) {
  return Object.freeze({
    type: 'state',
    time,
    clock: 1700000000000 + ms(time),
    players: Object.freeze(players),
    cars: Object.freeze(cars.map(Object.freeze)),
    events: Object.freeze(events),
  })
}

test('the display samples remote motion only, keeping the current score, events and local state', () => {
  const line = new RemoteTimeline()
  assert.equal(line.sample('me', 0), null)
  const first = snapshot(26, [player('me', 1), player('friend', 8, { yaw: Math.PI - 0.1 })], [], [{ n: 1 }])
  const last = snapshot(
    26 + tick,
    [player('friend', 8.6, { yaw: -Math.PI + 0.1, hp: 40, score: 17 }), player('me', 2)],
    [],
    [{ n: 2 }],
  )
  line.push(first, 100)
  line.push(last, 100 + ms(tick))
  const view = line.sample('me', 200)
  equal(view.viewTime, 26 + tick / 2)
  equal(view.players[0].x, 8.3)
  equal(Math.abs(view.players[0].yaw), Math.PI)
  assert.equal(view.players[0].hp, 40)
  assert.equal(view.players[0].score, 17)
  assert.equal(view.players[1], last.players[1])
  assert.equal(view.clock, last.clock)
  assert.equal(view.time, last.time)
  assert.equal(view.events, last.events)
  assert.equal(line.sample('me', 208).events, last.events)
  assert.equal(line.push(first, 210), false)
  assert.equal(line.push(last, 211), false)
  const next = line.sample('me', 212)
  assert.equal(next.events, last.events)
  assert.ok(next.players[0].x > view.players[0].x)
  equal(view.players[0].x, 8.3)
  equal(first.players[1].x, 8)
  equal(last.players[0].x, 8.6)
})

test('a local driver sees the latest vehicle while a passenger follows the remote vehicle clock', () => {
  const line = new RemoteTimeline()
  const cars = (x, yaw) => [
    { id: 0, driver: 'a', passengers: ['b'], x, z: 3, speed: 15, yaw, steer: 0 },
    { id: 8, driver: 'c', x: x + 60, z: -4, speed: 15, yaw, steer: x },
  ]
  const people = (x) => [
    player('a', x, { car: 0 }),
    player('b', x, { car: 0 }),
    player('c', x + 60, { car: 8 }),
  ]
  line.push(snapshot(0, people(0), cars(0, -Math.PI + 0.1)), 0)
  const latest = snapshot(tick, people(1), cars(1, Math.PI - 0.1))
  line.push(latest, ms(tick))
  const owner = line.sample('a', 100)
  assert.equal(owner.cars[0], latest.cars[0])
  assert.equal(owner.players[0], latest.players[0])
  assert.equal(owner.players[1].x, owner.cars[0].x)
  equal(owner.cars[1].x, 60.5)
  equal(owner.cars[1].steer, 0.5)
  equal(owner.players[2].x, owner.cars[1].x)
  equal(owner.players[2].yaw, owner.cars[1].yaw)
  const passenger = line.sample('b', 100)
  assert.equal(passenger.players[1], latest.players[1])
  equal(passenger.cars[0].x, 0.5)
  equal(passenger.cars[0].x, passenger.players[0].x)
  equal(Math.abs(passenger.cars[0].yaw), Math.PI)
  const observer = line.sample('outside', 100)
  for (const p of observer.players.slice(0, 2)) {
    equal(p.x, observer.cars[0].x)
    equal(p.z, observer.cars[0].z)
    equal(p.yaw, observer.cars[0].yaw)
  }
  const parked = snapshot(
    2 * tick,
    [player('a', 3), player('b', -1)],
    [{ id: 0, driver: null, passengers: [], x: 1.8, z: 3, speed: 0, yaw: 3, steer: 0 }],
  )
  line.push(parked, ms(2 * tick))
  const exited = line.sample('outside', ms(2 * tick))
  assert.equal(exited.cars[0], parked.cars[0])
  assert.deepEqual(exited.players, parked.players)
  assert.equal(
    exited.players.some((p) => p.id === 'c'),
    false,
  )
})

test('death, respawn, teleports, occupant replacement and air transitions never blend across the switch', () => {
  const line = new RemoteTimeline()
  const changes = [
    player('a', 0),
    player('a', 0.1, { alive: false }),
    player('a', 1),
    player('a', -50),
    player('b', -49.5),
    player('b', -49.25, { flight: 'plane', y: 226 }),
    player('b', -49.2, { flight: 'dive', y: 225 }),
    player('b', -49.15, { flight: 'glide', y: 224, open: 0 }),
  ]
  for (const [i, p] of changes.entries()) {
    const time = i * tick
    line.push(snapshot(time, [p]), ms(time))
    assert.deepEqual(line.sample('me', ms(time)).players[0], p)
  }
  const start = changes.length * tick
  line.push(snapshot(start, [player('b', -48.85, { flight: 'glide', y: 223, open: 0.5 })]), ms(start))
  const glider = line.sample('me', ms(start + tick / 2)).players[0]
  equal(glider.x, -49)
  equal(glider.y, 223.5)
  equal(glider.open, 0.25)
})

test('a passenger promoted to driver immediately owns the current vehicle after a handoff', () => {
  const line = new RemoteTimeline()
  const frame = (x, driver) =>
    snapshot(
      x * tick,
      [player('b', x, { car: 0 })],
      [{ id: 0, driver, passengers: driver === 'a' ? ['b'] : [], x, z: 0, yaw: 0, speed: 15 }],
    )
  line.push(frame(0, 'a'), 0)
  line.push(frame(1, 'a'), ms(tick))
  equal(line.sample('b', 100).cars[0].x, 0.5)
  const promoted = frame(2, 'b')
  line.push(promoted, ms(2 * tick))
  assert.equal(line.sample('b', ms(2 * tick)).cars[0], promoted.cars[0])
  assert.equal(line.sample('spectator', ms(2 * tick)).cars[0], promoted.cars[0])
  const parked = frame(3, 'b')
  line.push(parked, ms(3 * tick))
  assert.equal(line.sample('b', ms(3 * tick)).cars[0], parked.cars[0])
})

test('coasting is short, holding a tab does not replay a backlog and a new world can restart at zero', () => {
  const line = new RemoteTimeline()
  const at = (s) => snapshot(s, [player('remote', s * 8)])
  for (let i = 0; i <= 150; i++) line.push(at(i * tick), ms(i * tick))
  const normal = line.sample('me', 10000)
  assert.ok(10 - normal.viewTime < 0.08)
  const coast = line.sample('me', 10100)
  const idle = line.sample('me', 10700)
  assert.ok(80 < coast.players[0].x && coast.players[0].x < idle.players[0].x)
  assert.ok(idle.players[0].x <= 80 + 8 * 0.045 + 1e-8)
  assert.equal(line.sample('me', 25500).players[0].x, idle.players[0].x)
  const resumed = at(25.6)
  line.push(resumed, 25600)
  assert.deepEqual(line.sample('me', 25600).players, resumed.players)
  assert.equal(line.push(at(25.5), 25601), false)
  line.reset()
  assert.equal(line.sample('me', 25602), null)
  line.push(at(0), 25603)
  assert.equal(line.sample('me', 25604).players[0].x, 0)
})

test('late arrivals enlarge the cushion and a stable stream releases it gradually', () => {
  const line = new RemoteTimeline()
  const lag = []
  for (let i = 0; i <= 180; i++) {
    const time = i * tick
    const now = ms(time) + (i >= 15 && i <= 60 && i % 2 ? 46 : 0)
    line.push(snapshot(time, [player('p', time * 6)]), now)
    const view = line.sample('me', now)
    lag.push(time - view.viewTime)
  }
  assert.ok(lag[60] > lag[14] + 0.025)
  assert.ok(lag.at(-1) < lag[14] + 0.003)
})

test('a permanent latency increase does not keep the remote cursor in extrapolation', () => {
  const line = new RemoteTimeline()
  let previous
  for (let i = 0; i < 90; i++) {
    const time = i * tick
    const receivedAt = ms(time) + (i >= 30 ? 250 : 0)
    line.push(snapshot(time, [player('p', 6 * time)]), receivedAt)
    for (let f = 0; f < 4; f++) {
      const state = line.sample('me', receivedAt + ms(f / 60))
      const x = state.players[0].x
      if (i >= 50) {
        assert.ok(state.viewTime < time)
        assert.ok(Math.abs(x - previous - 0.1) < 0.003)
      }
      previous = x
    }
  }
})

// Compare the previous 17/s exponential chase with identical deterministic
// input. An occasional lost snapshot, a latency spike and two consecutive
// missing updates are included. All measurements are in simulation time.
function compare(fps) {
  let seed = 98
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const line = new RemoteTimeline()
  const speed = 8.4
  const duration = 50
  const packets = []
  for (let i = 0; i < duration * 15; i++) {
    if (i % 37 === 8 || i % 341 < 2) continue
    const time = Math.round((i / 15) * 1000) / 1000
    const latency = 0.035 + 0.03 * random() + 0.01 * Math.sin(time * 2.11) + (i % 73 === 19 ? 0.06 : 0)
    const at = Math.max(time + latency, (packets.at(-1)?.at ?? 0) + 0.0001)
    packets.push({ at, state: snapshot(time, [player('p', speed * time)]) })
  }
  const metrics = [
    { squared: 0, lag: 0 },
    { squared: 0, lag: 0 },
  ]
  let index = 0,
    previous,
    oldX,
    latestX,
    samples = 0
  for (let i = 0; i < duration * fps; i++) {
    const now = i / fps
    while (index < packets.length && packets[index].at <= now) {
      const { at, state } = packets[index++]
      line.push(state, ms(at))
      latestX = state.players[0].x
    }
    if (latestX === undefined) continue
    oldX = oldX === undefined ? latestX : oldX + (latestX - oldX) * (1 - Math.exp(-17 / fps))
    const x = [oldX, line.sample('me', ms(now)).players[0].x]
    if (now > 2) {
      assert.ok(x[1] >= previous[1])
      samples++
      for (let k = 0; k < 2; k++) {
        const velocity = (x[k] - previous[k]) * fps
        metrics[k].squared += (velocity - speed) ** 2
        metrics[k].lag += ms(now - x[k] / speed)
      }
    }
    previous = x
  }
  return metrics.map((m) => ({ rms: Math.sqrt(m.squared / samples), lag: m.lag / samples }))
}

test('remote movement stays smooth on 30, 60 and 120 Hz displays with jitter and missed snapshots', (t) => {
  for (const fps of [30, 60, 120]) {
    const [original, current] = compare(fps)
    t.diagnostic(
      fps +
        ' Hz RMS error ' +
        original.rms.toFixed(2) +
        ' → ' +
        current.rms.toFixed(2) +
        ' m/s, lag ' +
        original.lag.toFixed(1) +
        ' → ' +
        current.lag.toFixed(1) +
        ' ms',
    )
    assert.ok(current.rms < original.rms * 0.33)
    assert.ok(current.lag <= original.lag + 6)
  }
})

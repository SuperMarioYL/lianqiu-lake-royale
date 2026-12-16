import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../server/match.js'
import { Deliveries } from '../server/delivery.js'
import { DROP_LAND, DROP_PERIOD, nearestDrop, raceTime, TRIAL_LIMIT } from '../public/challenges.js'
import { courses } from '../public/courses.js'
import { createCars } from '../public/driving.js'
import { finishFlight } from '../public/airborne.js'
import { free, isWater, groundY } from '../public/world.js'

const trial = courses[0]
const dt = 1 / 30
function setup() {
  const game = new Match(
    ['A', 'B', 'C'].map((id) => ({ id, name: id })),
    { courses, cars: createCars(), fill: false, seed: 23 },
  )
  const [a, b, c] = game.players
  return { game, a, b, c, events: game.activities }
}
function stand(p, { x, z }) {
  Object.assign(p, { x, z })
  finishFlight(p)
}
test('ordered gates, level check, cancellation and timeout are personal and cannot be forged by a client', () => {
  const { a, b, c, events, game } = setup()
  assert.ok(events.select(a, 99))
  assert.ok(events.select(a, '0'))
  assert.ok(events.select(a, { id: 0, next: 5 }))
  events.select(a, 0)
  const store = game.snapshot()
  stand(a, trial.gates[0])
  a.y -= 4
  events.step(a)
  assert.equal(a.race.next, 0)
  a.y += 4
  events.step(a)
  assert.equal(a.race.next, 1)
  assert.equal(store.players[0].race.next, 0)
  assert.equal(b.race, null)
  stand(a, trial.gates.at(-1))
  events.step(a)
  assert.equal(a.race.next, 1)
  events.select(a, null)
  stand(a, trial.gates[0])
  events.step(a)
  assert.equal(a.race, null)
  stand(a, trial.gates[1])
  events.step(a)
  stand(a, trial.gates[0])
  events.step(a)
  game.time += TRIAL_LIMIT
  events.step(a)
  assert.equal(game.events.at(-1).type, 'expired')
  assert.equal(a.race, null)
  assert.equal(c.score, 0)
  assert.equal(game.phase, 'play')
})
test('time trials keep separate foot and vehicle bests, reward each milestone only once and preserve a live run across reset', () => {
  const { a, game, events } = setup()
  function run(seconds, motor) {
    events.select(a, trial.id)
    for (let i = 0; i < trial.gates.length; i++) {
      stand(a, trial.gates[i])
      a.car = i === 2 && motor ? 0 : null
      game.time += seconds
      events.step(a)
    }
    return game.events.at(-1)
  }
  const result = run(2, false)
  assert.deepEqual([result.finish, result.best, result.record, result.mode], [true, true, true, 'foot'])
  assert.equal(a.score, 160)
  assert.equal(run(3, false).best, false)
  assert.equal(a.score, 235)
  assert.equal(run(1, true).mode, 'motor')
  assert.equal(game.snapshot().records.length, 2)
  assert.equal(events.view(a).personalBests['0-foot'], (trial.gates.length - 1) * 2000)
  assert.equal(game.events.filter((e) => e.type === 'task' && e.key === 'finishes').length, 1)
  assert.equal(raceTime(62456), '1:02.45')
  stand(a, trial.gates[0])
  events.select(a, 0)
  events.step(a)
  game.resetScores()
  assert.equal(a.race.next, 1)
  assert.equal(a.finishes, 0)
  assert.deepEqual(events.view(a).personalBests, {})
  assert.deepEqual(game.snapshot().records, [])
})
test('vehicle distance requires continuous travel; pickup and ride goals pay only at the threshold', () => {
  const { game, a, events } = setup()
  a.car = 0
  stand(a, { x: 377, z: 50 })
  for (let i = 0; i < 700; i++) {
    a.z -= 0.5
    events.step(a)
  }
  assert.ok(a.ride >= 300)
  const before = a.ride
  a.z = 500
  events.step(a)
  assert.equal(a.ride, before)
  assert.equal(a.score, 50)
  a.car = null
  stand(a, { x: 377, z: 50 })
  game.items = Array.from({ length: 4 }, (_, id) => ({ id, x: a.x, z: a.z, kind: id < 2 ? 'med' : 'shield' }))
  game.tick(dt)
  assert.equal(a.pickups, 4)
  assert.equal(a.score, 80)
  assert.equal(game.events.filter((e) => e.type === 'task').length, 2)
})
test('the three delivery zones rotate through clear and dry locations without clipping walls', () => {
  const service = new Deliveries(),
    sets = [new Set(), new Set(), new Set()]
  for (let i = 0; i < 240; i++) {
    service.step({ players: [] }, i * DROP_PERIOD * 1000)
    assert.equal(service.drops.length, 3)
    for (const d of service.drops) {
      assert.equal(groundY(d.x, d.z).toFixed(3), d.y.toFixed(3))
      assert.ok(free(d.x, d.z, 3) && !isWater(d.x, d.z))
      sets[d.id].add(d.x + ',' + d.z)
    }
  }
  assert.ok(sets.every((s) => s.size >= 20))
})
test('a drop is claimed exactly once on foot and rewards only nearby squadmates', () => {
  const service = new Deliveries()
  const { game, a, b, c } = setup()
  game.squads.change(a, 'create')
  game.squads.change(b, 'join', game.squads.view(a).squadCode)
  service.step(game, 0)
  const d = service.drops.find((drop) => drop.tier === 'ascend')
  stand(a, d)
  stand(b, d)
  stand(c, d)
  c.x += 1.7
  b.x += 3.7
  service.step(game, DROP_LAND * 1000 - 1)
  assert.equal(d.claimedAt, null)
  a.car = 2
  c.away = true
  service.step(game, DROP_LAND * 1000)
  assert.equal(d.claimedAt, null)
  a.car = null
  c.away = false
  service.step(game, DROP_LAND * 1000 + 140)
  assert.equal(d.claimedAt, DROP_LAND + 0.14)
  assert.deepEqual([a.score, b.score, c.score], [80, 30, 0])
  assert.deepEqual([a.shield, b.shield, c.shield], [50, 20, 0])
  assert.equal(a.meds, 2)
  service.step(game, 50000)
  assert.equal(a.score, 80)
  assert.notEqual(nearestDrop(service.drops, a), d)
  service.step(game, DROP_PERIOD * 1000)
  assert.ok(service.drops.every((p) => p.claimedAt === null))
  assert.notDeepEqual(service.drops[d.id], d)
})

test('the same finish tick gives both occupants the identical time and shared record credit', () => {
  const { a, b, game, events } = setup()
  for (const p of [a, b]) {
    p.car = 1
    events.select(p, 0)
  }
  for (const gate of trial.gates) {
    game.time += 2
    for (const p of [a, b]) {
      stand(p, gate)
      events.step(p)
    }
  }
  const results = game.events.filter((e) => e.type === 'gate' && e.finish)
  assert.equal(results.length, 2)
  assert.equal(results[0].ms, results[1].ms)
  assert.ok(results.every((e) => e.record && e.best && e.mode === 'motor'))
  const record = game.snapshot().records[0]
  assert.deepEqual(
    record.holders.map((p) => p.id),
    [a.id, b.id],
  )
  assert.equal(a.score, b.score)
  assert.equal(a.score, 160)
})

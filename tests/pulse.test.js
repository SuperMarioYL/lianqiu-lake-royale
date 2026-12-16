import assert from 'node:assert/strict'
import test from 'node:test'
import { Match } from '../server/match.js'
import { CAPACITY } from '../public/motion.js'
import { PULSE_LIFE, PULSE_RANGE, pulseDuration, pulseReach } from '../public/pulse-path.js'
import { BODY_RADIUS } from '../public/world.js'

const frame = 1 / 30

// A level, uninterrupted stretch of the ring road.
function pair() {
  const game = new Match([{ id: 'a' }, { id: 'b' }], { fill: false, seed: 231 })
  const [a, b] = game.players
  for (const p of game.players) {
    game.spawn(p, false)
    Object.assign(p, { x: 377, z: p === a ? 50 : -90, y: 0, yaw: 0, protection: 0 })
  }
  function tap(input = {}) {
    game.input(a.id, { seq: 0, fire: true, yaw: 0, ...input })
    game.input(a.id, { seq: 1, fire: false })
    game.tick(frame)
    return game.events[0]
  }
  return { game, a, b, tap }
}

test('the light-front distance and the renderer duration invert and saturate', () => {
  assert.equal(pulseReach(-1), 0)
  assert.equal(pulseReach(1.3 * PULSE_LIFE), PULSE_RANGE)
  assert.equal(pulseDuration(PULSE_RANGE + 1), PULSE_LIFE)
  let previous = -1
  for (let i = 0; i <= 80; i++) {
    const age = (PULSE_LIFE * i) / 80
    assert.ok(pulseReach(age) > previous)
    previous = pulseReach(age)
    assert.ok(Math.abs(pulseDuration(previous) - age) < 1e-8)
  }
})

test('one delayed impact is linked to its launch and accounts for remaining shield and health', () => {
  const { game, a, b, tap } = pair()
  b.shield = 7
  b.hp = 10
  const begin = tap()
  assert.equal(begin.type, 'shot')
  assert.equal(begin.hit, null)
  assert.equal(begin.z - begin.tz, PULSE_RANGE)
  assert.equal(a.ammo, CAPACITY - 1)
  assert.equal(b.hp, 10)
  const duration = pulseDuration(a.z - b.z - BODY_RADIUS)
  const ticks = Math.ceil(duration / frame)
  game.tick((ticks - 2) * frame)
  assert.equal(b.alive, true)
  game.tick(frame)
  const [, impact, kill] = game.events
  assert.equal(impact.type, 'impact')
  assert.equal(impact.pulse, begin.n)
  assert.equal(impact.hit, b.id)
  assert.equal(impact.surface, 'shield')
  assert.equal(impact.absorbed, 7)
  assert.equal(impact.amount, 10)
  assert.ok(Math.abs(impact.tz - b.z - BODY_RADIUS) < 0.001)
  assert.equal(kill.pulse, begin.n)
  game.tick(PULSE_LIFE)
  assert.deepEqual([a.kills, b.deaths, b.hp, b.shield], [1, 1, 0, 0])
  assert.equal(game.events.length, 3)
  assert.equal(game.pulses.length, 0)
})

test('an avatar that moves clear during travel does not receive a delayed contact', () => {
  const { game, b, tap } = pair()
  tap()
  game.input(b.id, { seq: 0, strafe: 1, yaw: 0, sprint: true })
  game.tick(PULSE_LIFE)
  assert.ok(b.x > 377 + BODY_RADIUS)
  assert.equal(b.hp, 100)
  assert.equal(game.pulses.length, 0)
  assert.deepEqual(
    game.events.map((e) => e.type),
    ['shot'],
  )
})

test('arriving in a light path can register, but crossing behind the passing front cannot', () => {
  for (const late of [false, true]) {
    const { game, b, tap } = pair()
    b.x += 1
    tap()
    if (late) game.tick(0.3)
    game.input(b.id, { seq: 0, strafe: -1, yaw: 0 })
    game.tick(0.18)
    game.input(b.id, { seq: 1, strafe: 0, yaw: 0 })
    game.tick(0.4)
    assert.ok(Math.abs(b.x - 377) < BODY_RADIUS)
    assert.equal(b.hp, late ? 100 : 82)
    if (!late) assert.equal(game.events.at(-1).surface, 'field')
  }
})

test('the water and pavement cues are emitted at the visible surface', () => {
  for (const z of [109, 115]) {
    const { a, game, tap } = pair()
    Object.assign(a, { x: 0, z })
    const start = tap({ pitch: -0.22 })
    game.tick(0.2)
    const end = game.events.at(-1)
    assert.equal(end.type, 'impact')
    assert.equal(end.pulse, start.n)
    assert.equal(end.surface, z === 109 ? 'water' : 'stone')
    assert.equal(end.ty, z === 109 ? -0.75 : 0)
    assert.equal(end.hit, null)
  }
})

test('reclaiming a disconnected slot cannot inherit a previous occupant’s pulse', () => {
  const { game, a, b, tap } = pair()
  tap()
  game.disconnect(a.id)
  const next = game.join({ id: 'c', index: a.index })
  game.tick(PULSE_LIFE)
  assert.equal(next.kills, 0)
  assert.equal(b.hp, 100)
  assert.equal(game.pulses.length, 0)
})

test('storage backup restores a broken shield exactly once after a surviving impact', () => {
  const { game, a, b, tap } = pair()
  Object.assign(b, { shield: 10, backup: true })
  tap()
  game.tick(0.5)
  assert.deepEqual([b.hp, b.shield, b.backup], [92, 25, false])
  const activation = game.events.find((e) => e.type === 'backup')
  assert.equal(activation.id, b.id)
  assert.equal(activation.amount, 25)
  b.shield = 10
  game.input(a.id, { seq: 2, fire: true, yaw: 0 })
  game.input(a.id, { seq: 3, fire: false })
  game.tick(0.5)
  assert.deepEqual([b.hp, b.shield, b.backup], [84, 0, false])
  assert.equal(game.events.filter((e) => e.type === 'backup').length, 1)
})

test('a partial shield loss keeps the reserve and a lethal hit never spends it as a revive', () => {
  for (const [hp, shield, expected] of [
    [100, 30, [100, 12, true, true]],
    [5, 8, [0, 0, false, false]],
    [100, 18, [100, 25, false, true]],
  ]) {
    const { game, b, tap } = pair()
    Object.assign(b, { hp, shield, backup: true })
    tap()
    game.tick(0.5)
    assert.deepEqual([b.hp, b.shield, b.backup, b.alive], expected)
    assert.equal(
      game.events.some((e) => e.type === 'backup'),
      shield === 18,
    )
  }
})

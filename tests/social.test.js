import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../server/match.js'
import { finishFlight, BOARD_TIME, landingClear } from '../public/airborne.js'
import { groundY } from '../public/world.js'
import { PING_LIFE, BOARD_WAIT, SQUAD_LIMIT } from '../public/challenges.js'
import { createCars } from '../public/driving.js'
import { courses } from '../public/courses.js'

const dt = 1 / 30
const person = (i) => ({ id: 'p' + i, name: '湖畔' + i, index: i })
function party(n = 2) {
  const game = new Match(
    Array.from({ length: n }, (_, i) => person(i)),
    { seed: 14, fill: false, cars: createCars(), courses },
  )
  const [a, b, c] = game.players
  const group = game.squads
  group.change(a, 'create')
  const code = group.view(a).squadCode
  if (b) group.change(b, 'join', code.toLowerCase())
  return { game, a, b, c, group, code }
}
function stand(p, x, z) {
  Object.assign(p, { x, z })
  finishFlight(p)
}

test('membership is bounded, codes and markers are private, and leaving removes the marker', () => {
  const { a, b, c, group, code, game } = party(5)
  assert.equal(a.squad, b.squad)
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/)
  assert.ok(group.change(c, 'join', '???'))
  group.ping(a, 0, 0)
  assert.equal(group.view(c).squadCode, null)
  assert.deepEqual(group.view(c).pings, [])
  assert.equal(group.view(b).pings[0].id, a.id)
  assert.ok(!JSON.stringify(game.snapshot()).includes(code))
  for (let i = 2; i < SQUAD_LIMIT; i++) group.change(game.players[i], 'join', code)
  assert.match(group.change(game.players[4], 'join', code), /已满/)
  assert.equal(game.players[4].squad, null)
  assert.ok(group.ping(a, Infinity, -1))
  assert.ok(group.ping(a, 0, 999999))
  assert.ok(group.ping(a, null, 1))
  assert.equal(group.view(b).pings[0].x, 0)
  game.tick(PING_LIFE + 0.1)
  assert.equal(group.view(b).pings.length, 0)
  group.ping(a, 1, 2)
  group.change(a, 'leave')
  assert.deepEqual(group.view(b).pings, [])
  for (const p of [...game.players]) game.disconnect(p.id)
  assert.equal(group.groups.size, 0)
  assert.equal(game.activities.progress.size, 0)
})
test('a team can wait on board and jump together without moving a player who did not opt in', () => {
  const { game, a, b, c, group, code } = party(3)
  group.change(c, 'join', code)
  game.tick(1)
  group.boarding(a)
  group.boarding(b)
  game.tick(BOARD_TIME)
  assert.equal(a.flight, 'plane')
  assert.equal(b.flight, 'plane')
  assert.equal(b.followJump, a.id)
  assert.equal(c.flight, 'dive')
  assert.ok(a.drop > 60 && a.stageTime + a.drop <= BOARD_WAIT)
  game.input(a.id, { seq: 1, jump: true })
  game.tick(0.5)
  assert.equal(a.flight, 'dive')
  assert.equal(b.flight, 'dive')
  assert.equal(b.followJump, null)
  assert.equal(a.waiting, false)
  assert.ok(Math.abs(a.y - b.y) < 1)
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1)
  game.input(b.id, { seq: 1, interact: true })
  game.tick(0.8)
  assert.equal(b.flight, 'glide')
  assert.equal(a.flight, 'dive')
})
test('a follower can leave first, and an absent leader does not strand waiting passengers', () => {
  for (const manual of [true, false]) {
    const { game, a, b, group } = party()
    group.boarding(a)
    group.boarding(b)
    game.tick(2)
    if (manual) game.input(b.id, { seq: 0, interact: true })
    else a.away = true
    game.tick(0.5)
    assert.equal(b.followJump, null)
    assert.equal(a.flight, 'plane')
    assert.ok(manual ? b.flight === 'dive' : b.drop <= BOARD_TIME)
  }
})
test('teammates can share one medical pack, respecting distance, proximity, availability and cooldown', () => {
  const { a, b, c, group, game } = party(3)
  stand(a, 377, 40)
  stand(b, 377, 49)
  stand(c, 377, 41)
  b.hp = c.hp = 30
  a.meds = 2
  assert.ok(group.support(a))
  b.z = 47
  b.away = true
  assert.ok(group.support(a))
  b.away = false
  assert.equal(group.support(a), undefined)
  assert.equal(b.hp, 75)
  assert.equal(c.hp, 30)
  assert.equal(a.meds, 1)
  assert.equal(a.score, 20)
  assert.ok(group.support(a))
  game.tick(2.1)
  group.support(a)
  assert.equal(b.hp, 100)
  assert.equal(a.meds, 0)
  b.hp = 50
  assert.ok(group.support(a))
  assert.equal(b.hp, 50)
})
test('a returning teammate finds a nearby clear patch; a solo arrival still uses a normal spawn', () => {
  const { a, b, game } = party()
  stand(a, 377, 40)
  stand(b, 377, 78)
  b.alive = false
  b.respawn = 5
  game.tick(5)
  assert.ok(b.alive && b.squad === a.squad)
  assert.equal(b.y, groundY(b.x, b.z))
  assert.ok(landingClear(b.x, b.z, game.cars))
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) <= 8.01)
  a.away = true
  game.spawn(b, false)
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) > 50)
})
test('a friendly pulse stays harmless even if its source leaves the squad during travel', () => {
  const { game, a, b, group } = party()
  stand(a, 377, 50)
  stand(b, 377, -90)
  a.protection = b.protection = 0
  game.input(a.id, { seq: 1, yaw: 0, fire: true })
  game.input(a.id, { seq: 2, fire: false })
  game.tick(dt)
  group.change(a, 'leave')
  game.tick(1)
  assert.equal(b.hp, 100)
})
test('assists, streaks, crew membership, records and progress respect the leaderboard boundary', () => {
  const { game, a, b, c } = party(4)
  const d = game.players[3]
  for (const [i, p] of game.players.entries()) {
    stand(p, 377, 50 - i * 15)
    p.protection = 0
  }
  c.hp = 30
  d.hp = 8
  const tap = (p, seq) => {
    game.input(p.id, { seq, yaw: 0, fire: true })
    game.input(p.id, { seq: seq + 1, fire: false })
    game.tick(0.21)
  }
  tap(b, 0)
  tap(a, 0)
  assert.equal(c.alive, false)
  assert.equal(b.assists, 1)
  assert.equal(b.score, 40)
  assert.equal(a.streak, 1)
  tap(a, 2)
  assert.equal(d.alive, false)
  assert.deepEqual([a.score, a.kills, a.streak], [210, 2, 2])
  assert.equal(game.events.filter((e) => e.type === 'assist').length, 1)
  const before = game.snapshot()
  assert.deepEqual(
    before.events.filter((e) => e.type === 'kill').map((e) => e.points),
    [100, 110],
  )
  game.resetScores()
  assert.equal(before.players[0].score, 210)
  assert.ok(a.squad && a.squad === b.squad)
  assert.equal(a.score + b.assists + a.kills + c.deaths + a.streak, 0)
})

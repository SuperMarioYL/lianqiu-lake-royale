import test from 'node:test'
import assert from 'node:assert/strict'
import { Match, SLOTS } from '../server/match.js'
import { Patrol } from '../server/bots.js'
import { avoidCars } from '../public/driving.js'
import { BOARD_TIME, CRUISE_HEIGHT, board, carrierAt, rampPosition } from '../public/airborne.js'
import { CAPACITY, RELOAD, stepPlayer } from '../public/motion.js'
import {
  BODY_RADIUS,
  LIMIT,
  MIN_Z,
  MAX_Z,
  free,
  inside,
  groundY,
  isWater,
  onRoad,
  buildings,
  lootPoints,
  obstacles,
} from '../public/world.js'
import {
  bankCrossings,
  banksAt,
  boardwalks,
  bridges,
  deckBounds,
  bridgeZ,
  isIsland,
  isLake,
  islandBridges,
} from '../public/lake.js'

const dt = 1 / 30
const human = (index) => ({ id: 'human' + index, name: '选手' + index, index })
const players = [human(0), human(1)]
const standing = (x, z) => ({ x, y: groundY(x, z), z })
const onDeck = (bridge, offset) => {
  const x = bridge.x + offset
  return standing(x, bridgeZ(bridge, x))
}
const west = standing(bridges[0].x - 10, bridges[0].z)
const east = standing(bridges[0].x + 10, bridges[0].z)

function arena(options) {
  const game = new Match(players, { seed: 18, fill: false, ...options })
  for (const p of game.players) game.spawn(p, false)
  game.tick(3)
  const [a, b] = game.players
  // Equal elevations on opposite sides of the arch.
  Object.assign(a, west, { yaw: Math.PI / 2 })
  Object.assign(b, east)
  return { game, a, b }
}

test('one continuous world replaces bots, guards capacity and refills vacated slots', () => {
  const game = new Match([], { seed: 123 })
  assert.equal(game.players.length, SLOTS)
  const first = game.join(human(0))
  assert.equal(first.flight, 'plane')
  assert.ok(first.drop <= BOARD_TIME && first.drop > BOARD_TIME - 0.5)
  const plane = carrierAt(game.time)
  assert.deepEqual({ x: first.x, y: first.y, z: first.z }, rampPosition(plane, first.index))
  assert.equal(game.join(human(0)), null)
  for (let i = 1; i < SLOTS; i++) assert.ok(game.join(human(i)))
  assert.equal(game.join(human(SLOTS)), null)
  assert.equal(new Set(game.players.map((p) => p.index)).size, SLOTS)
  assert.equal(new Set(game.players.map((p) => p.x + ',' + p.z)).size, SLOTS)
  assert.ok(game.players.every((p) => p.flight === 'plane' && p.y === CRUISE_HEIGHT && !p.bot))
  game.disconnect(first.id)
  assert.equal(game.players.length, SLOTS)
  assert.ok(game.players.some((p) => p.bot && p.index === first.index))
  assert.equal(game.byId.has(first.id), false)
  assert.equal(game.inputs.has(first.id), false)
  assert.ok(game.join(human(0)))
  assert.equal(game.phase, 'play')
})

test('glide is personal, admits steering, blocks shooting and preserves post-landing protection', () => {
  const game = new Match([human(0)], { fill: false })
  const p = game.players[0]
  const start = p.x
  game.input(p.id, { seq: 0, forward: 1, yaw: Math.PI / 2, jump: true, fire: true })
  game.tick(0.3)
  assert.equal(p.flight, 'dive')
  assert.ok(p.y < CRUISE_HEIGHT && p.air)
  const q = game.join(human(1))
  game.input(p.id, { seq: 1, forward: 1, yaw: Math.PI / 2, fire: true })
  game.tick(0.4)
  assert.ok(p.x > start + 2)
  assert.equal(p.ammo, CAPACITY)
  assert.equal(game.events.length, 0)
  for (let i = 0; p.flight && i < 30 * BOARD_TIME; i++) game.tick(dt)
  assert.equal(p.drop, 0)
  assert.equal(p.air, false)
  assert.equal(p.protection, 3)
  assert.equal(q.flight, 'plane')
  assert.ok(free(p.x, p.z) && !isWater(p.x, p.z))
  game.input(p.id, { seq: 2, fire: true })
  game.tick(dt)
  assert.equal(p.protection, 0)
  assert.equal(p.ammo, CAPACITY - 1)
})

test('sprinting and gliding stop at the sloping campus boundary inside the map rectangle', () => {
  const input = { forward: 1, strafe: 0, yaw: -Math.PI / 2, sprint: true }
  for (const phase of ['play', 'drop']) {
    const p = { ...standing(88, -1300), vy: 0, air: false }
    if (phase === 'drop') {
      board(p, 0)
      Object.assign(p, { x: 88, z: -1300, y: 42, flight: 'glide', open: 1, stageTime: 2 })
    }
    for (let i = 1; i <= 50; i++) {
      stepPlayer(p, input, phase, i * 0.1, 0.1)
      assert.ok(inside(p.x, p.z, BODY_RADIUS) && free(p.x, p.z))
    }
    assert.ok(p.x > 0 && p.x < 83)
    // A blocked final approach may divert slightly inland.
    assert.ok(!inside(p.x - (phase === 'drop' ? 4 : 0.5), p.z, BODY_RADIUS))
    assert.equal(p.air, false)
    assert.equal(p.y, groundY(p.x, p.z))
    assert.equal(p.vy, 0)
  }
})

test('walking and low frame rate sprint prediction stay grounded over all three arches', () => {
  assert.deepEqual(
    bridges.map((b) => groundY(b.x, b.z)),
    [5.6, 7.2, 5.4],
  )
  for (const bridge of bridges) {
    for (const [frame, dir] of [
      [dt, 1],
      [0.12, 1],
      [dt, -1],
      [0.12, -1],
    ]) {
      const { from, to } = deckBounds(bridge)
      const p = { ...onDeck(bridge, (dir === 1 ? from : to) - bridge.x), vy: 0, air: false }
      const end = dir === 1 ? to : from
      const sprint = frame > dt
      const stride = frame * (sprint ? 8.4 : 5.4)
      let top = 0
      // Aim one stride along the surveyed centreline, including the curved span.
      for (let i = 0; i * stride < 1.4 * (to - from) && (end - p.x) * dir > 1e-6; i++) {
        const yaw = Math.atan2(dir * stride, p.z - bridgeZ(bridge, p.x + dir * stride))
        stepPlayer(p, { forward: 1, strafe: 0, yaw, sprint }, 'play', i * frame, frame)
        assert.ok(Math.abs(p.z - bridgeZ(bridge, p.x)) < 0.3)
        assert.equal(p.air, false)
        assert.equal(p.y, groundY(p.x, p.z))
        assert.equal(p.vy, 0)
        top = Math.max(top, p.y)
      }
      assert.ok(top > bridge.rise - 0.05)
      assert.ok((end - p.x) * dir <= 1e-6)
      assert.ok(p.y < 0.01)
    }
  }
})

test('steering a glide over a rising deck does not bounce or leave the player airborne', () => {
  const game = new Match([human(0)], { fill: false })
  const p = game.players[0]
  const bridge = bridges[1]
  p.x = bridge.x - 25
  p.z = bridgeZ(bridge, p.x)
  Object.assign(p, { flight: 'glide', y: 32, open: 1, stageTime: 1 })
  for (let seq = 0; p.flight && seq < 180; seq++) {
    const before = p.y
    const dx = bridge.x - p.x,
      dz = bridge.z - p.z
    const distance = Math.hypot(dx, dz)
    game.input(p.id, { seq, forward: distance > 4 ? 0.45 : 0, yaw: Math.atan2(dx, -dz) })
    game.tick(dt)
    assert.ok(p.y < before && p.y >= groundY(p.x, p.z))
  }
  assert.equal(p.drop, 0)
  assert.ok(Math.hypot(p.x - bridge.x, p.z - bridge.z) < 1)
  assert.ok(Math.abs(p.y - bridge.rise) < 0.01)
  assert.equal(p.air, false)
  game.tick(dt)
  assert.equal(p.y, groundY(p.x, p.z))
  assert.equal(p.air, false)
})

test('the railings stop walkers, allow jumping over from the deck and block entry from water', () => {
  for (const bridge of bridges) {
    const p = { ...standing(bridge.x, bridge.z), vy: 0, air: false }
    const input = { forward: 1, strafe: 0, yaw: Math.PI }
    const approach = Math.ceil((bridge.d / 2 + 1) / (5.4 * 0.1))
    for (let i = 0; i < approach; i++) stepPlayer(p, input, 'play', i * 0.1, 0.1)
    const edge = bridge.z + bridge.d / 2
    assert.ok(p.z > edge - 1 && p.z < edge)
    assert.equal(p.y, groundY(bridge.x, bridge.z))
    for (let i = 0; i < 42; i++) {
      stepPlayer(p, { ...input, sprint: true, jump: i === 0 }, 'play', approach * 0.1 + i * dt, dt)
    }
    assert.ok(isWater(p.x, p.z))
    assert.equal(p.y, groundY(p.x, p.z))
    assert.ok(p.y < 0)
    assert.equal(p.air, false)
    const returnAt = approach * 0.1 + 42 * dt
    for (let i = 0; i < 35; i++) {
      stepPlayer(p, { ...input, yaw: 0, sprint: true, jump: i === 21 }, 'play', returnAt + i * 0.12, 0.12)
      assert.ok(p.z > edge)
    }
    assert.ok(p.z < edge + 1)
    assert.ok(isWater(p.x, p.z))
  }
})

test('jumps clear an uphill railing segment at both simulation and prediction rates', () => {
  for (const frame of [1 / 60, dt, 0.12]) {
    const bridge = bridges[0]
    const x = -62.4
    const p = { ...standing(x, bridgeZ(bridge, x)), vy: 0, air: false }
    const input = { forward: 1, strafe: 0, yaw: Math.PI, sprint: true }
    for (let t = 0; t < 1; t += frame) stepPlayer(p, input, 'play', t, frame)
    for (let t = 0; t < 1.35; t += frame) {
      stepPlayer(p, { ...input, jump: t === 0 }, 'play', 1 + t, frame)
    }
    assert.ok(p.z > bridgeZ(bridge, x) + bridge.d / 2 + 1)
    assert.ok(!p.air && p.y === groundY(p.x, p.z))
  }
})

test('walkers can leave open water on both banks of each inlet and all pickups are accessible', () => {
  // At z=300 three separate inlets meet this transect. At z=0 the arch covers both banks.
  for (const [z, count] of [
    [-40, 2],
    [300, 6],
    [760, 2],
  ]) {
    const crossings = bankCrossings(z)
    assert.equal(crossings.length, count)
    for (const [index, bank] of crossings.entries()) {
      const dir = index % 2 ? 1 : -1
      const p = { ...standing(bank - dir, z), vy: 0, air: false }
      assert.ok(isWater(p.x, p.z))
      for (let i = 0; i < 6; i++) {
        stepPlayer(p, { forward: 1, strafe: 0, yaw: (dir * Math.PI) / 2 }, 'play', i * 0.1, 0.1)
      }
      assert.ok((p.x - bank) * dir > 0)
      assert.equal(p.y, 0)
      assert.equal(p.air, false)
    }
  }
  assert.ok(lootPoints.every((item) => free(item.x, item.z) && !isWater(item.x, item.z)))
})

test('collecting respects the bank and the height of supplies on a slope', () => {
  const { game, a } = arena()
  const z = -40
  const [bank] = banksAt(z)
  const item = game.items.find((o) => o.kind === 'shield')
  Object.assign(item, { x: bank - 0.5, z })
  Object.assign(a, standing(bank + 0.5, z))
  assert.ok(isWater(a.x, a.z) && !isWater(item.x, item.z))
  game.tick(dt)
  assert.equal(a.shield, 0)
  assert.ok(game.items.includes(item))
  const bridge = bridges[0]
  const zRamp = bridgeZ(bridge, -62)
  Object.assign(item, { x: -62, z: zRamp })
  // The horizontal separation alone is below the pickup radius.
  Object.assign(a, standing(-64.28, zRamp))
  assert.ok(Math.hypot(item.x - a.x, groundY(item.x, item.z) - a.y) > 2.3)
  game.tick(dt)
  assert.equal(a.shield, 0)
  assert.ok(game.items.includes(item))
  Object.assign(a, standing(-64, zRamp))
  game.tick(dt)
  assert.equal(a.shield, 30)
  assert.ok(!game.items.includes(item))
})

test('descending on a prop taller than a standing jump lands on its top, never inside it', () => {
  const { game, a } = arena()
  // This exercise needs a clear exit, not a crate immediately against a facade.
  const crate = obstacles.find((o) => o.kind === 'crate' && free(o.x, o.z - 2, 1))
  Object.assign(a, { x: crate.x, z: crate.z, y: crate.h + 0.01, vy: -2, air: true })
  game.tick(0.2)
  assert.equal(a.y, crate.h)
  assert.equal(a.air, false)
  game.input(a.id, { seq: 1, yaw: 0, forward: 1 })
  game.tick(0.8)
  assert.equal(a.y, groundY(a.x, a.z))
  assert.ok(free(a.x, a.z))
})

test('invalid inputs cannot teleport or inject non-finite state; stale packets are rejected', () => {
  const { game, a } = arena()
  const before = a.x
  assert.equal(game.input(a.id, null), false)
  assert.equal(game.input(a.id, { seq: 1.1 }), false)
  assert.equal(game.input('unknown', { seq: 1 }), false)
  assert.equal(
    game.input(a.id, {
      seq: 3,
      x: NaN,
      forward: 500,
      strafe: Infinity,
      pitch: NaN,
      yaw: 1e29,
      ammo: 100,
      fire: 'true',
    }),
    true,
  )
  assert.equal(game.input(a.id, { seq: 2, fire: true }), false)
  game.tick(dt)
  assert.ok(Number.isFinite(a.pitch) && Math.abs(a.yaw) <= Math.PI)
  assert.ok(Math.abs(a.x - before) <= 5.4 * dt)
  assert.equal(a.seq, 3)
  assert.equal(a.ammo, CAPACITY)
  game.tick(0.4)
  const { x, z } = a
  game.tick(1)
  assert.deepEqual([a.x, a.z], [x, z])
})

test('disconnect grace immediately clears unconsumed actions without rewinding sequence', () => {
  const { game, a } = arena()
  const { x, z } = a
  game.input(a.id, { seq: 4, fire: true, forward: 1, interact: true })
  game.clearInput(a.id)
  game.tick(dt)
  assert.deepEqual([a.x, a.z, a.ammo], [x, z, CAPACITY])
  assert.equal(game.getInput(a.id).interact, false)
  assert.equal(a.seq, 4)
  assert.equal(game.input(a.id, { seq: 4, fire: true }), false)
  assert.equal(game.input(a.id, { seq: 5, interact: true }), true)
  game.tick(dt)
  assert.equal(game.getInput(a.id).interact, true)
})

test('action edges last one frame and driving handles car id zero, input timeout and dismount', () => {
  const interactions = []
  const { game, a, b } = arena({
    updateCars(sim) {
      for (const p of sim.players) {
        if (sim.getInput(p.id).interact) {
          p.car = p.car == null ? 0 : null
          interactions.push(p.car)
        }
      }
    },
  })
  a.hp = 60
  const x = a.x
  game.input(a.id, { seq: 0, interact: true })
  game.input(a.id, { seq: 1, interact: false, forward: 1, fire: true, heal: true })
  game.tick(dt)
  assert.equal(a.car, 0)
  assert.equal(a.hp, 60)
  assert.equal(a.x, x)
  assert.equal(a.ammo, CAPACITY)
  game.input(b.id, { seq: 0, yaw: -Math.PI / 2, fire: true })
  game.tick(dt)
  assert.equal(a.hp, 42)
  game.input(a.id, { seq: 2, interact: true })
  game.tick(dt)
  game.input(a.id, { seq: 3, interact: true })
  game.tick(0.15)
  assert.equal(a.car, null)
  assert.deepEqual(interactions, [0, null])
})

test('pulses respect scenery, spawn protection, body volumes and shield absorption', () => {
  const { game, a, b } = arena()
  const tower = buildings.find((b) => b.style === 'spire')
  Object.assign(a, standing(tower.x, tower.z + tower.d / 2 + 1))
  Object.assign(b, standing(tower.x, tower.z - tower.d / 2 - 1))
  game.input(a.id, { seq: 0, fire: true, yaw: 0 })
  game.input(a.id, { seq: 1, fire: false })
  game.tick(0.2)
  assert.equal(b.hp, 100)
  assert.equal(game.events.at(-1).hit, null)
  assert.ok(game.events.at(-1).tz >= tower.z + tower.d / 2)
  Object.assign(a, west)
  Object.assign(b, east, { protection: 0.2, shield: 30 })
  game.input(a.id, { seq: 2, fire: true, yaw: Math.PI / 2 })
  game.input(a.id, { seq: 3, fire: false })
  game.tick(0.2)
  assert.equal(b.shield, 30)
  game.input(a.id, { seq: 4, fire: true })
  game.tick(dt)
  assert.equal(b.shield, 12)
  assert.equal(b.hp, 100)
  assert.equal(game.events.at(-1).hit, b.id)
  game.input(b.id, { seq: 0, fire: true, pitch: -1 })
  game.tick(dt)
  const { tx, ty, tz } = game.events.at(-1)
  assert.ok(ty > 0 && Math.abs(ty - groundY(tx, tz)) < 0.01)
})

test('the crest of a bridge blocks horizontal pulses between its two approaches', () => {
  for (const bridge of bridges) {
    const { game, a, b } = arena()
    const slope = bridge === bridges[0] ? 59 : bridge.w / 4
    Object.assign(a, onDeck(bridge, -slope))
    Object.assign(b, onDeck(bridge, slope))
    // Keep the sightline inside the northern curve until it reaches the deck.
    if (bridge === bridges[0]) {
      a.z += 3.4
      b.z += 3.4
    }
    assert.equal(a.y, b.y)
    game.input(a.id, { seq: 0, yaw: Math.atan2(b.x - a.x, a.z - b.z), fire: true })
    game.tick(dt)
    const { tx, ty, tz, hit } = game.events.at(-1)
    assert.equal(hit, null)
    assert.equal(b.hp, 100)
    assert.ok(tx > a.x && tx < bridge.x)
    assert.ok(Math.abs(ty - groundY(tx, tz)) < 0.01)
  }
})

test('a defeat awards exactly one point and re-enters on foot after five seconds', () => {
  const { game, a, b } = arena()
  for (let i = 0; i < 30 && b.alive; i++) {
    game.input(a.id, { seq: i, fire: true, yaw: Math.PI / 2 })
    game.tick(dt)
  }
  assert.equal(b.respawn, 5)
  assert.equal(a.kills, 1)
  assert.equal(b.deaths, 1)
  assert.equal(b.alive, false)
  assert.equal(game.events.filter((e) => e.type === 'kill').length, 1)
  assert.equal(game.input(b.id, { seq: 1, fire: true }), false)
  game.tick(5 - dt)
  assert.equal(b.alive, false)
  game.tick(dt)
  assert.ok(b.alive && free(b.x, b.z))
  assert.equal(b.protection, 3)
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 60)
  assert.deepEqual([b.hp, b.drop, b.y, b.deaths], [100, 0, groundY(b.x, b.z), 1])
  assert.equal(game.events.length, 0)
  const snapshot = game.snapshot()
  game.resetScores()
  assert.equal(snapshot.players[0].kills, 1)
  assert.equal(snapshot.players[1].deaths, 1)
  assert.equal(a.kills, 0)
  assert.equal(b.deaths, 0)
  assert.equal(game.snapshot().time, snapshot.time)
  assert.deepEqual(game.items, snapshot.items)
  assert.equal(game.phase, 'play')
})

test('automatic energy recharge, manual partial recharge, healing and item refresh', () => {
  const { game, a } = arena()
  let seq = 0
  while (!a.reload && seq < 160) {
    game.input(a.id, { seq: seq++, fire: true, yaw: 0 })
    game.tick(dt)
  }
  assert.equal(a.ammo, 0)
  assert.equal(a.reload, RELOAD)
  game.tick(RELOAD)
  assert.equal(a.ammo, CAPACITY)
  a.ammo = 22
  a.hp = 30
  game.input(a.id, { seq: seq++, recharge: true, heal: true })
  game.tick(dt)
  assert.equal(a.reload, RELOAD)
  assert.equal(a.hp, 75)
  assert.equal(a.meds, 0)
  const before = game.items.length
  for (const item of lootPoints.slice(0, 3)) {
    Object.assign(a, item, { y: groundY(item.x, item.z) })
    game.tick(dt)
  }
  assert.equal(a.shield, 30)
  assert.equal(a.meds, 1)
  assert.equal(a.boost, 18)
  assert.equal(game.items.length, before - 3)
  Object.assign(a, west)
  game.tick(42)
  assert.equal(a.ammo, CAPACITY)
  assert.equal(game.items.length, before - 3)
  game.tick(30)
  assert.equal(game.items.length, before)
  assert.equal(new Set(game.items.map((i) => i.id)).size, before)
})

test('seeded patrols keep moving, interacting and re-entering beyond a score boundary', () => {
  const game = new Match([human(0)], { seed: 20, elapsed: 1795 })
  // Four patrols share a crossing. Distant districts no longer guarantee
  // an encounter during a short simulation started at the regular spawns.
  for (const [i, p] of game.players.slice(1, 5).entries()) Object.assign(p, onDeck(bridges[0], -6 + i * 4))
  const initial = game.snapshot().players
  game.tick(5)
  game.resetScores()
  game.tick(25)
  const { players, time, phase } = game.snapshot()
  assert.equal(time, 1825)
  assert.equal(phase, 'play')
  assert.ok(
    players.filter((p, i) => p.bot && Math.hypot(p.x - initial[i].x, p.z - initial[i].z) > 5).length > 10,
  )
  assert.ok(players.some((p) => p.kills > 0))
  assert.ok(players.some((p) => p.bot && p.deaths > 0 && p.alive))
  assert.equal(
    players.reduce((sum, p) => sum + p.kills - p.deaths, 0),
    0,
  )
  assert.ok(players.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)))
})

test('a patrol reaches the far shore pickup even with a car parked across the curved bridge', () => {
  const bridge = bridges[1]
  const p = { ...onDeck(bridge, 28), vy: 0, yaw: Math.PI / 2, hp: 100 }
  const destination = lootPoints.find(
    ({ x, z }) =>
      x > bridge.x + bridge.w / 4 &&
      x < bridge.x + bridge.w / 2 &&
      Math.abs(bridgeZ(bridge, x) - z) < bridge.d / 2,
  )
  assert.ok(destination && !isLake(destination.x, destination.z))
  const cars = [{ id: 2, x: (p.x + destination.x) / 2, z: (p.z + destination.z) / 2, yaw: 0, speed: 0 }]
  const patrol = new Patrol(() => 0, cars)
  // Pin the destination, not a random slot in a changing list of nearby
  // supplies. The route, steering and parked-car avoidance remain live.
  patrol.options = [destination]
  let closest = Infinity
  for (let time = 0; time < 18; time += dt) {
    const { x, z } = p
    const input = patrol.input(p, time, dt, [], () => false)
    p.yaw = input.yaw
    stepPlayer(p, input, 'play', time, dt)
    avoidCars(p, cars, x, z)
    assert.ok(!isWater(p.x, p.z))
    closest = Math.min(closest, Math.hypot(p.x - destination.x, p.z - destination.z))
    if (closest < 2.3) break
  }
  assert.ok(closest < 2.3)
})

function patrolFrom(x, z, seconds, visit, random = () => 0) {
  const p = { ...standing(x, z), vy: 0, yaw: 0, hp: 100 }
  const patrol = new Patrol(random, [])
  for (let time = 0; time < seconds; time += dt) {
    const input = patrol.input(p, time, dt, [], () => false)
    p.yaw = input.yaw
    stepPlayer(p, input, 'play', time, dt)
    assert.ok(Math.abs(p.x) <= LIMIT && p.z >= MIN_Z && p.z <= MAX_Z)
    assert.ok(inside(p.x, p.z, BODY_RADIUS) && free(p.x, p.z))
    visit(p)
  }
  return p
}

test('the road graph extends past the old square in both directions', () => {
  for (const [x, z] of [
    [337, -1486],
    [121, 822],
  ]) {
    assert.ok(Math.abs(z) > LIMIT)
    let onRoadFrames = 0
    const end = patrolFrom(x, z, 8, (p) => {
      if (onRoad(p.x, p.z)) onRoadFrames++
      assert.ok(!isWater(p.x, p.z))
    })
    assert.ok(Math.hypot(end.x - x, end.z - z) > 15)
    assert.ok(onRoadFrames > 4 / dt)
  }
})

test('an island patrol takes the footbridge, and a swimmer can rejoin the paths', () => {
  const bridge = islandBridges[1]
  const x = bridge.x - 25
  assert.ok(isIsland(x, bridge.z))
  let crossed = false
  const end = patrolFrom(
    x,
    bridge.z,
    22,
    (p) => {
      if (Math.abs(p.x - bridge.x) < 1 && Math.abs(p.z - bridge.z) <= bridge.d / 2) crossed = true
      assert.ok(!isWater(p.x, p.z))
    },
    () => 0.99,
  )
  assert.ok(crossed && end.x > bridge.x + bridge.w / 2)
  const start = { x: bridge.x + 1, z: bridge.z - 8 }
  assert.ok(isWater(start.x, start.z))
  const recovered = patrolFrom(start.x, start.z, 12, (p) => assert.ok(free(p.x, p.z)))
  assert.ok(!isWater(recovered.x, recovered.z))
  assert.ok(Math.hypot(recovered.x - start.x, recovered.z - start.z) > 12)
})

test('patrols leave all gangways and boardwalks without cutting into water at the bank', () => {
  for (const { x, z } of [...islandBridges, ...boardwalks]) {
    const p = patrolFrom(x, z, 22, (p) => assert.ok(!isWater(p.x, p.z)))
    assert.ok(!isLake(p.x, p.z))
    assert.ok(Math.hypot(p.x - x, p.z - z) > 15)
  }
})

test('patrols on isolated stretches of road keep moving when supplies are distant or across water', () => {
  for (const [x, z] of [
    [-186, -452],
    [-9, 460],
  ]) {
    assert.ok(onRoad(x, z))
    const end = patrolFrom(x, z, 8, (p) => assert.ok(!isWater(p.x, p.z)))
    assert.ok(Math.hypot(end.x - x, end.z - z) > 15)
  }
})

test('a failed route across a cove promptly falls back to a reachable point on the same bank', () => {
  const x = -150,
    z = 238
  const end = patrolFrom(
    x,
    z,
    2,
    (p) => assert.ok(!isWater(p.x, p.z)),
    () => 0.99,
  )
  assert.ok(Math.hypot(end.x - x, end.z - z) > 5)
})

test('shore arrivals leave space for the first step and do not turn old flight input into a walk', () => {
  const banks = [
    [-154.563, 195.884, -0.287],
    [-206.467, 242.324, -0.861],
    [-143.534, 205.714, 0.287],
    [52.068, 280.952, 0.861],
  ]
  for (const [x, z, yaw] of banks) {
    const game = new Match([human(0)], { fill: false })
    const p = game.players[0]
    Object.assign(p, { x, z, y: 6, vy: -9, flight: 'glide', open: 1, stageTime: 2 })
    let seq = 0
    while (p.flight && seq < 200) {
      game.input(p.id, { seq: ++seq, yaw, forward: 0.74, fire: true })
      game.tick(dt)
    }
    assert.ok(!p.flight && !p.air && !isWater(p.x, p.z))
    const rest = [p.x, p.y, p.z]
    game.tick(dt)
    assert.deepEqual([p.x, p.y, p.z], rest)
    assert.equal(p.ammo, CAPACITY)
    game.input(p.id, { seq: ++seq, yaw, forward: 1, sprint: true })
    game.tick(0.1)
    assert.ok(!isWater(p.x, p.z) && !p.air)
    assert.ok(Math.hypot(p.x - rest[0], p.z - rest[2]) > 0.25)
  }
})

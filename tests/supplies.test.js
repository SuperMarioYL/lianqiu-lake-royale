import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import { Match } from '../server/match.js'
import { Deliveries } from '../server/delivery.js'
import { finishFlight } from '../public/airborne.js'
import { DROP_LAND, DROP_PERIOD } from '../public/challenges.js'
import { eventTour } from '../public/event-tour.js'
import { nearestSupplies, supplySpec, supplyTiers } from '../public/supplies.js'
import { lootPoints, places, spawnPoints } from '../public/world.js'

function world() {
  const game = new Match([{ id: 'a' }, { id: 'b' }], { fill: false, seed: 381 })
  const [a, b] = game.players
  return { game, a, b }
}

function place(p, { x, z }) {
  Object.assign(p, { x, z })
  finishFlight(p)
}

test('starter loot is basic, every district has all three tiers and premium sites are separated', () => {
  const { game } = world()
  assert.deepEqual(
    game.items.map(({ x, z }) => ({ x, z })),
    lootPoints,
  )
  assert.ok(game.items.slice(0, spawnPoints.length).every((item) => item.tier === 'terminal'))
  assert.deepEqual(
    supplyTiers.map((tier) => game.items.filter((item) => item.tier === tier).length),
    [286, 102, 20],
  )
  const rare = game.items.filter((i) => i.tier === 'storage')
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  for (const site of rare) assert.ok(rare.every((q) => q === site || dist(site, q) > 200))
  for (const [x, z] of places.slice(0, 8)) {
    const nearby = game.items.filter((i) => dist({ x, z }, i) < 120)
    assert.deepEqual(new Set(nearby.map((i) => i.tier)), new Set(supplyTiers))
  }
  // One live world must not mutate another world's placements.
  game.items[0].tier = 'storage'
  assert.equal(world().game.items[0].tier, 'terminal')
})

test('one pickup earns one task credit, grants only useful amounts and respawns the original model', () => {
  const { game, a } = world()
  for (const tier of supplyTiers) {
    const item = game.items.find((i) => i.tier === tier && i.kind === 'shield')
    place(a, item)
    game.collect(a)
    const event = game.events.at(-1)
    assert.equal(event.type, 'loot')
    assert.equal(event.tier, tier)
    const expected = {
      terminal: { shield: 30 },
      ascend: { shield: 20, meds: 1, boost: 18 },
      storage: { meds: 1, boost: 30, backup: true },
    }
    assert.deepEqual(event.award, expected[tier])
    assert.equal(a.pickups, supplySpec(tier).rank)
    assert.ok(!game.items.includes(item))
    const { at } = game.cooling.at(-1)
    const [min, max] = supplySpec(tier).cooldown
    assert.ok(at >= game.time + min && at <= game.time + max)
  }
  assert.deepEqual([a.shield, a.meds, a.boost, a.backup, a.score], [50, 3, 30, true, 30])
  assert.equal(game.events.filter((e) => e.type === 'task').length, 1)
  const picked = game.cooling.map((c) => c.item)
  a.away = true
  game.time = 151
  game.tick(1 / 30)
  assert.equal(game.items.length, lootPoints.length)
  for (const item of picked) assert.ok(game.items.includes(item))
})

test('full packs leave boxes available, a weaker buff never replaces a stronger one and backup charges do not stack', () => {
  const { game, a, b } = world()
  const stores = game.items.filter((i) => i.tier === 'storage')
  place(a, stores[0])
  game.collect(a)
  place(a, stores[1])
  game.collect(a)
  assert.equal(game.cooling.length, 1)
  place(b, stores[1])
  game.collect(b)
  assert.equal(b.backup, true)
  const ascend = game.items.find((i) => i.tier === 'ascend')
  a.shield = 48
  a.boost = 27
  place(a, ascend)
  game.collect(a)
  assert.deepEqual(game.events.at(-1).award, { shield: 2 })
  assert.equal(a.boost, 27)
  a.boost = 18
  place(a, stores[2])
  game.collect(a)
  assert.deepEqual(game.events.at(-1).award, { boost: 30 })
  assert.equal(a.backup, true)
  game.resetScores()
  assert.equal(a.backup, true)
  game.spawn(a, false)
  assert.equal(a.backup, false)
})

test('ground routing filters unusable pickups, drop routing keeps points and skips claimed cases', () => {
  const player = { x: 0, z: 0, shield: 50, meds: 2, boost: 20, backup: true }
  const items = [
    { x: 1, z: 1, kind: 'shield', tier: 'terminal' },
    { x: 3, z: 4, kind: 'med', tier: 'terminal' },
    { x: 0, z: 8, kind: 'med', tier: 'terminal' },
    { x: 8, z: 0, kind: 'shield', tier: 'ascend' },
    { x: 4, z: 0, kind: 'boost', tier: 'storage' },
  ]
  const targets = nearestSupplies(items, player)
  assert.equal(targets.terminal.item, items[1])
  assert.equal(targets.terminal.distance, 5)
  assert.equal(targets.ascend.item, items[3])
  assert.equal(targets.storage.item, items[4])
  player.meds = 3
  assert.deepEqual(nearestSupplies(items, player), {})
  const drop = { id: 0, x: 15, z: 1, claimedAt: null, tier: 'storage' }
  assert.equal(nearestSupplies([drop], player).storage.item, drop)
  drop.claimedAt = 12
  assert.deepEqual(nearestSupplies([drop], player), {})
})

test('one timed case per tier and all tiers visit each zone within three epochs', () => {
  const service = new Deliveries()
  const zones = supplyTiers.map(() => new Set())
  for (let epoch = 17320; epoch < 17323; epoch++) {
    service.step({ players: [] }, epoch * DROP_PERIOD * 1000)
    assert.deepEqual(new Set(service.drops.map((d) => d.tier)), new Set(supplyTiers))
    for (const d of service.drops) zones[d.id].add(d.tier)
  }
  for (const zone of zones) assert.deepEqual(zone, new Set(supplyTiers))
})

test('timed awards are tiered for both claimant and squad, with a single backup for the storage owner', () => {
  const expected = [
    [40, 30, 1, 0, false, 15, 10],
    [80, 50, 2, 18, false, 30, 20],
    [160, 50, 3, 30, true, 60, 30],
  ]
  for (const [i, tier] of supplyTiers.entries()) {
    const { game, a, b } = world()
    const service = new Deliveries()
    game.squads.change(a, 'create')
    game.squads.change(b, 'join', game.squads.view(a).squadCode)
    service.step(game, 0)
    const d = service.drops.find((d) => d.tier === tier)
    for (const p of [a, b]) place(p, d)
    b.x += 24
    service.step(game, DROP_LAND * 1000)
    service.step(game, DROP_LAND * 1000 + 100)
    assert.deepEqual([a.score, a.shield, a.meds, a.boost, a.backup, b.score, b.shield], expected[i])
    assert.deepEqual([b.meds, b.boost, b.backup], [1, 0, false])
    const events = game.events.filter((e) => e.type === 'delivery')
    assert.equal(events.length, 2)
    assert.ok(events.every((e) => e.tier === tier && e.owner === a.id))
    assert.deepEqual(events[1].award, { shield: b.shield })
  }
})

test('the comparison camera uses one scale for each lineup, supports closeups and clears old drops', () => {
  const camera = new PerspectiveCamera()
  let drops = []
  const tour = eventTour({
    camera,
    supplies: {
      update(t, c, items) {
        drops = items
      },
      clear() {
        drops = []
      },
    },
  })
  const orbit = { groundSupply: false, yaw: 0, pitch: 0, optical: 1 }
  for (const aspect of [16 / 9, 390 / 844, 844 / 390]) {
    camera.aspect = aspect
    for (const groundSupply of [false, true]) {
      const kits = tour.supplyLineup(20, { ...orbit, groundSupply })
      assert.equal(groundSupply ? drops.length : kits.length, 0)
      const items = groundSupply ? kits : drops
      assert.deepEqual(
        items.map((i) => i.tier),
        supplyTiers,
      )
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      for (const { tier, x, z } of items) {
        const width = supplySpec(tier).scale * (groundSupply ? 0.53 : 0.83)
        for (const edge of [-width, width]) {
          const { x: u, y: v } = new Vector3(x + edge, 0, z).project(camera)
          assert.ok(Math.abs(u) < 1 && Math.abs(v) < 1)
        }
      }
      for (const tier of supplyTiers) {
        const selected = tour.supplyLineup(20, { ...orbit, groundSupply, supplyTier: tier })
        assert.deepEqual(
          (groundSupply ? selected : drops).map((i) => i.tier),
          [tier],
        )
      }
    }
  }
})

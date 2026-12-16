import assert from 'node:assert/strict'
import { on, once } from 'node:events'
import test from 'node:test'
import { WebSocket } from 'ws'
import { createWorldServer } from '../server/index.js'
import { SLOTS } from '../server/match.js'
import {
  BOARD_TIME,
  OPEN_HEIGHT,
  altitude,
  carrierAt,
  finishFlight,
  rampPosition,
} from '../public/airborne.js'
import { isMotorcycle, vehicleSpec } from '../public/fleet.js'
import { carPoints, spawnPoints, LIMIT, MIN_Z, MAX_Z } from '../public/world.js'

async function world(t, options = {}) {
  const server = createWorldServer({ fill: false, ...options })
  t.after(() => server.close())
  server.http.listen(0, '127.0.0.1')
  await once(server.http, 'listening')
  const origin = 'http://127.0.0.1:' + server.http.address().port

  async function connect(name, token, options) {
    const socket = new WebSocket(origin.replace('http:', 'ws:') + '/ws', { origin })
    await once(socket, 'open')
    const closed = once(socket, 'close')
    // Collect from the first frame, even when a test is reading the other peer.
    const frames = on(socket, 'message', { close: ['close'], signal: AbortSignal.timeout(5000) })
    const send = (msg) => socket.send(JSON.stringify(msg))
    send({ type: 'join', name, token, ...options })
    async function read(type, matches = () => true) {
      for (;;) {
        const { value, done } = await frames.next()
        assert.ok(!done, 'connection closed while waiting for ' + type)
        const msg = JSON.parse(value[0])
        if (msg.type === type && matches(msg)) return msg
      }
    }
    return { socket, closed, send, read, state: (matches) => read('state', matches) }
  }
  async function join(name, token, options) {
    const client = await connect(name, token, options)
    return { ...client, ...(await client.read('welcome')) }
  }
  return { ...server, origin, connect, join }
}

const player = (state, client) => state.players.find((p) => p.id === client.id)

function placeOnGround(match, client, { x, z }) {
  const p = match.byId.get(client.id)
  Object.assign(p, { x, z })
  finishFlight(p)
  return p
}

function beside(car) {
  const offset = vehicleSpec(car.id).width / 2 + 0.8
  return { x: car.x + offset * Math.cos(car.yaw), z: car.z + offset * Math.sin(car.yaw) }
}

test('HTTP serves the browser modules and status, keeping server code out of public files', async (t) => {
  const { origin } = await world(t, { now: () => 123 })
  const status = await fetch(origin + '/status')
  assert.deepEqual(await status.json(), { online: 0, capacity: SLOTS, clock: 123, reset: 1800000 })
  for (const path of ['/world.js?v=1', '/vendor/build/three.module.js']) {
    const res = await fetch(origin + path, { method: 'HEAD' })
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type'), /javascript/)
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.ok(Number(res.headers.get('content-length')) > 0)
  }
  for (const path of ['/server/index.js', '/package.json', '/.git/config']) {
    assert.equal((await fetch(origin + path)).status, 404)
  }
  assert.equal((await fetch(origin + '/status', { method: 'POST' })).status, 405)
})

test('static skies and surface maps can be revalidated without transferring the file twice', async (t) => {
  const { origin } = await world(t)
  for (const [path, type] of [
    ['/materials/sky.hdr', 'application/octet-stream'],
    ['/reference/03.jpg', 'image/jpeg'],
    ['/reference/materials.png', 'image/png'],
    ['/materials/asphalt_02_Diffuse.webp', 'image/webp'],
  ]) {
    const head = await fetch(origin + path, { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(head.headers.get('content-type'), type)
    assert.ok(Number(head.headers.get('content-length')) > 10000)
    const tag = head.headers.get('etag')
    assert.ok(tag)
    const cached = await fetch(origin + path, { headers: { 'If-None-Match': tag } })
    assert.equal(cached.status, 304)
    assert.equal((await cached.arrayBuffer()).byteLength, 0)
    const stale = await fetch(origin + path, { headers: { 'If-None-Match': '"old"' } })
    assert.equal(stale.status, 200)
    assert.equal((await stale.arrayBuffer()).byteLength, Number(head.headers.get('content-length')))
  }
})

test('late joiners board the same aircraft and observe independent manual exits and canopy deployment', async (t) => {
  const { join } = await world(t)
  const a = await join('乘客甲')
  const early = await a.state()
  const b = await join('乘客乙')
  const shared = await b.state()
  const first = player(shared, a)
  const second = player(shared, b)
  assert.ok(first.drop < player(early, a).drop && first.drop < second.drop)
  assert.notEqual(first.index, second.index)
  const plane = carrierAt(shared.time)
  for (const p of [first, second]) {
    assert.equal(p.flight, 'plane')
    assert.ok(p.air && p.drop > 0 && p.drop <= BOARD_TIME)
    const seat = rampPosition(plane, p.index, p.drop)
    // The 39.5 m/s carrier travels up to 2 cm within a rounded snapshot timestamp.
    assert.ok(Math.hypot(p.x - seat.x, p.y - seat.y, p.z - seat.z) < 0.03)
  }
  assert.deepEqual((await a.state((s) => s.time === shared.time)).players, shared.players)

  a.send({ type: 'input', seq: 1, jump: true })
  const diving = await b.state((s) => player(s, a).flight === 'dive')
  assert.ok(player(diving, a).vy < 0)
  assert.equal(player(diving, a).open, 0)
  assert.equal(player(diving, b).flight, 'plane')
  a.send({ type: 'input', seq: 2, jump: false })
  a.send({ type: 'input', seq: 3, jump: true })
  const deployed = await b.state((s) => player(s, a).open > 0)
  const pilot = player(deployed, a)
  assert.equal(pilot.flight, 'glide')
  assert.equal(pilot.seq, 3)
  assert.ok(altitude(pilot) > OPEN_HEIGHT && pilot.y < player(diving, a).y)
  assert.equal(player(deployed, b).flight, 'plane')
  assert.deepEqual((await a.state((s) => s.time === deployed.time)).players, deployed.players)
})

test('peers see the same players, movement and explicit departure without a room code', async (t) => {
  const { join, match } = await world(t)
  const a = await join('风铃_1')
  const b = await join('清湖')
  placeOnGround(match, a, spawnPoints[0])
  const first = await b.state((s) => player(s, a).flight === null)
  const start = player(first, a)
  assert.equal(first.online, 2)
  assert.equal(first.cars.length, carPoints.length)
  assert.ok(first.cars.some((c) => c.z < -LIMIT))
  for (const c of first.cars) {
    assert.ok(c.z >= MIN_Z && c.z <= MAX_Z)
    assert.equal(c.x, carPoints[c.id].x)
    assert.equal(c.z, carPoints[c.id].z)
  }
  assert.equal(start.name, '风铃_1')
  assert.equal(player(await a.state((s) => s.online === 2), b).name, '清湖')
  assert.ok(!JSON.stringify(first).includes(a.token))
  a.send({ type: 'input', seq: 3, yaw: 0, forward: 1 })
  const moved = await b.state((s) => player(s, a).seq === 3)
  assert.ok(player(moved, a).z < start.z)
  a.send({ type: 'leave' })
  await a.closed
  assert.equal(player(await b.state((s) => s.online === 1), a), undefined)
  const again = await join('重来', a.token)
  assert.notEqual(again.id, a.id)
})

test('a lost connection can resume its slot and input sequence only during the grace period', async (t) => {
  let clock = 0
  const { join } = await world(t, { now: () => clock, grace: 200 })
  const a = await join('旅客')
  const b = await join('旁观者')
  a.send({ type: 'input', seq: 12, yaw: 1 })
  await b.state((s) => player(s, a).seq === 12)
  a.socket.terminate()
  await b.state((s) => s.online === 1)
  const resumed = await join('未改名', a.token)
  assert.equal(resumed.id, a.id)
  assert.equal(resumed.seq, 12)
  const first = await resumed.state()
  assert.ok(first.items.length > 0)
  assert.equal(player(first, resumed).name, '旅客')
  resumed.socket.terminate()
  await b.state((s) => s.time > first.time && s.online === 1)
  clock += 201
  await b.state((s) => !player(s, a))
  const late = await join('迟到', a.token)
  assert.notEqual(late.id, a.id)
})

test('character is shared, survives a retry and can change on a fresh lobby visit with a saved token', async (t) => {
  const { join, match } = await world(t)
  const a = await join('飞行员', undefined, { character: 'mj' })
  const b = await join('潜水员', undefined, { character: 'rdj' })
  const first = await b.state()
  assert.equal(player(first, a).character, 'mj')
  assert.equal(player(first, b).character, 'rdj')
  a.send({ type: 'input', seq: 1, character: 'frog' })
  const next = await b.state((s) => player(s, a).seq === 1)
  assert.equal(player(next, a).character, 'mj')
  match.spawn(match.byId.get(a.id), false)
  a.socket.terminate()
  await b.state((s) => player(s, a).away)
  const retry = await join('飞行员', a.token, { reclaim: true, character: 'rhino' })
  assert.equal(retry.id, a.id)
  assert.equal(player(await retry.state(), retry).character, 'mj')
  retry.socket.terminate()
  await b.state((s) => s.online === 2)
  await b.state((s) => player(s, a).away)
  const lobby = await join('飞行员', a.token, { reclaim: false, character: 'dragon' })
  assert.equal(lobby.id, a.id)
  const after = await b.state((s) => !player(s, a).away)
  assert.equal(player(after, a).character, 'dragon')
  assert.equal(player(after, b).character, 'rdj')
})

test('a legacy client or invalid character cannot inject arbitrary data into player snapshots', async (t) => {
  const { join } = await world(t)
  for (const character of [undefined, 'constructor', ['mj'], { id: 'frog' }]) {
    const client = await join('访客', undefined, { character })
    assert.equal(player(await client.state(), client).character, undefined)
  }
})

test('pickup snapshots and one-shot events synchronize across peers and late arrivals', async (t) => {
  const { join, match } = await world(t)
  const a = await join('甲')
  const b = await join('乙')
  const initial = await a.state()
  const item = initial.items.find((i) => i.kind === 'shield')
  assert.deepEqual((await b.state()).items, initial.items)
  placeOnGround(match, a, item)
  const pickup = (e) => e.type === 'loot' && e.id === a.id
  for (const client of [a, b]) {
    const state = await client.state((s) => s.events.some(pickup))
    assert.ok(player(state, a).shield > 0)
    assert.ok(!state.items.some((i) => i.id === item.id))
    const next = await client.state()
    assert.ok(!next.events.some(pickup))
    assert.equal(next.items, undefined)
  }
  const later = await (await join('丙')).state()
  assert.ok(!later.events.some(pickup))
  assert.ok(!later.items.some((i) => i.id === item.id))
})

test('the half-hour leaderboard reset preserves the driver, vehicle and continuous world', async (t) => {
  let clock = 1799999
  const { join, match, cars } = await world(t, { now: () => clock })
  const a = await join('司机')
  const b = await join('旅人')
  const car = cars[0]
  const sin = Math.sin(car.yaw),
    cos = Math.cos(car.yaw)
  Object.assign(placeOnGround(match, a, beside(car)), {
    kills: 4,
    deaths: 2,
    hp: 77,
  })
  a.send({ type: 'input', seq: 1, interact: true })
  const before = await b.state((s) => s.cars[0].driver === a.id)
  assert.equal(player(before, a).kills, 4)
  assert.equal(before.reset, 1800000)
  clock = before.reset
  const after = await b.state((s) => s.reset === 3600000)
  const driver = player(after, a)
  assert.equal(driver.kills, 0)
  assert.equal(driver.deaths, 0)
  assert.equal(driver.hp, 77)
  assert.equal(driver.car, 0)
  assert.deepEqual(after.cars[0], before.cars[0])
  assert.ok(after.time > before.time)
  a.send({ type: 'input', seq: 2, forward: 1 })
  const moving = await b.state((s) => s.cars[0].speed > 0)
  assert.equal(player(moving, a).x, moving.cars[0].x)
  assert.equal(player(moving, a).z, moving.cars[0].z)
  const dx = moving.cars[0].x - before.cars[0].x
  const dz = moving.cars[0].z - before.cars[0].z
  assert.ok(dx * sin - dz * cos > 0)
  a.send({ type: 'input', seq: 3, interact: true })
  const outside = await b.state((s) => s.cars[0].driver === null)
  assert.equal(player(outside, a).car, null)
})

test('a second peer sees the F interaction mount a motorcycle, ride, dismount and walk away', async (t) => {
  const { join, match, cars } = await world(t)
  const rider = await join('骑手')
  const observer = await join('同伴')
  const bike = cars.find((c) => isMotorcycle(c.id))
  placeOnGround(match, rider, beside(bike))
  const { id, yaw } = bike
  rider.send({ type: 'input', seq: 1, interact: true })
  const seated = await observer.state((s) => player(s, rider).seq === 1)
  assert.equal(seated.cars[id].driver, rider.id)
  assert.equal(player(seated, rider).car, id)
  rider.send({ type: 'input', seq: 2, forward: 1 })
  const moving = await observer.state((s) => s.cars[id].speed > 0)
  assert.equal(player(moving, rider).x, moving.cars[id].x)
  assert.equal(player(moving, rider).z, moving.cars[id].z)
  assert.notEqual(moving.cars[id].z, seated.cars[id].z)
  rider.send({ type: 'input', seq: 3, interact: true })
  const stopped = await observer.state((s) => player(s, rider).seq === 3)
  const out = player(stopped, rider)
  assert.equal(out.car, null)
  assert.equal(stopped.cars[id].driver, null)
  assert.equal(stopped.cars[id].speed, 0)
  assert.ok(Math.hypot(out.x - stopped.cars[id].x, out.z - stopped.cars[id].z) > vehicleSpec(id).width / 2)
  rider.send({ type: 'input', seq: 4, yaw, forward: 1 })
  const walking = await observer.state((s) => player(s, rider).seq === 4)
  const onFoot = player(walking, rider)
  assert.equal(onFoot.flight, null)
  assert.ok((onFoot.x - out.x) * Math.sin(yaw) - (onFoot.z - out.z) * Math.cos(yaw) > 0)
  assert.deepEqual(walking.cars[id], stopped.cars[id])
  assert.deepEqual(player(await rider.state((s) => s.time === walking.time), rider), onFoot)
})

test('humans replace bots up to capacity, then another join succeeds after a slot opens', async (t) => {
  const { connect, join } = await world(t, { fill: true })
  const clients = await Promise.all(Array.from({ length: SLOTS }, (_, i) => join('选手' + i)))
  const full = await clients[0].state((s) => s.online === SLOTS)
  assert.equal(full.players.length, SLOTS)
  assert.ok(full.players.every((p) => !p.bot))
  assert.equal(new Set(full.players.map((p) => p.index)).size, SLOTS)
  const overflow = await connect('排队')
  assert.equal((await overflow.closed)[0], 4001)
  clients[1].send({ type: 'leave' })
  const open = await clients[0].state((s) => s.online === SLOTS - 1)
  assert.equal(open.players.filter((p) => p.bot).length, 1)
  const next = await join('补位')
  assert.equal(player(await next.state(), next).index, player(full, clients[1]).index)
})

test('two peers agree on the release, later contact, and energy transfer without replay', async (t) => {
  const { join, match } = await world(t)
  const a = await join('飞羽')
  const b = await join('星环')
  placeOnGround(match, a, { x: 377, z: 50 }).protection = 0
  Object.assign(placeOnGround(match, b, { x: 377, z: -90 }), { protection: 0, shield: 8 })
  a.send({ type: 'input', seq: 1, yaw: 0, pitch: 0, fire: true })
  a.send({ type: 'input', seq: 2, fire: false })
  const observations = await Promise.all(
    [a, b].map(async (client) => {
      const release = await client.state((s) => s.events.some((e) => e.type === 'shot' && e.id === a.id))
      const start = release.events.find((e) => e.type === 'shot')
      assert.equal(player(release, b).hp, 100)
      assert.equal(player(release, b).shield, 8)
      const contact = await client.state((s) => s.events.some((e) => e.pulse === start.n))
      const end = contact.events.find((e) => e.pulse === start.n)
      assert.ok(contact.time > release.time)
      assert.equal(end.type, 'impact')
      assert.equal(end.hit, b.id)
      assert.equal(end.surface, 'shield')
      assert.equal(end.amount, 10)
      assert.equal(end.absorbed, 8)
      assert.equal(player(contact, b).hp, 90)
      assert.equal(player(contact, b).shield, 0)
      const next = await client.state()
      assert.ok(!next.events.some((e) => e.pulse === start.n || e.n === start.n))
      return [start, end]
    }),
  )
  assert.deepEqual(observations[0], observations[1])
})

test('shared rides promote a passenger, reserve an offline driver briefly and round coordinates identically', async (t) => {
  let now = 1234000
  const { join, cars, match } = await world(t, { now: () => now, grace: 100 })
  const [host, rider, guest] = await Promise.all(['甲', '乙', '丙'].map((n) => join(n)))
  host.send({ type: 'squad', command: 'create' })
  const { squadCode } = await host.state((s) => s.squadCode)
  rider.send({ type: 'squad', command: 'join', code: squadCode })
  await rider.state((s) => s.squadCode === squadCode)
  const car = cars[0]
  Object.assign(car, { x: 377, z: 84.9875, yaw: 0 })
  for (const c of [host, rider, guest]) placeOnGround(match, c, beside(car))
  host.send({ type: 'input', seq: 1, interact: true })
  await rider.state((s) => s.cars[0].driver === host.id)
  for (const c of [rider, guest]) c.send({ type: 'input', seq: 1, interact: true })
  const shared = await guest.state((s) => player(s, guest).seq === 1 && player(s, rider).seq === 1)
  assert.equal(player(shared, guest).car, null)
  assert.equal(shared.squadCode, null)
  assert.deepEqual(shared.cars[0].passengers, [rider.id])
  for (const c of [host, rider]) {
    assert.equal(player(shared, c).z, shared.cars[0].z)
    assert.equal(player(shared, c).z, 84.988)
  }
  host.socket.terminate()
  const saved = await rider.state((s) => s.online === 2)
  assert.equal(saved.reserved, 1)
  assert.equal(saved.cars[0].driver, host.id)
  assert.equal(player(saved, host).away, true)
  assert.equal(saved.cars[0].speed, 0)
  now += 101
  const transfer = await rider.state((s) => s.cars[0].driver === rider.id)
  assert.ok(!player(transfer, host))
  assert.deepEqual(transfer.cars[0].passengers, [])
  assert.equal(transfer.squadCode, squadCode)
  rider.send({ type: 'input', seq: 2, forward: 1 })
  const motion = await guest.state((s) => s.cars[0].speed > 0)
  assert.equal(player(motion, rider).z, motion.cars[0].z)
})

test('crew-only actions stay private, sequence a shared jump, and leave unrelated passengers in flight', async (t) => {
  const { join } = await world(t)
  const [a, b, c] = await Promise.all(['南', '北', '西'].map((n) => join(n)))
  a.send({ type: 'squad', command: 'create' })
  const code = (await a.state((s) => !!s.squadCode)).squadCode
  b.send({ type: 'squad', command: 'join', code })
  await b.state((s) => s.pilotLead === a.id)
  a.send({ type: 'boarding' })
  b.send({ type: 'boarding' })
  const held = await a.state((s) => player(s, a).waiting && player(s, b).followJump === a.id)
  assert.ok(player(held, b).drop > 60)
  a.send({ type: 'pingMark', x: 0, z: 2 })
  const mark = await b.state((s) => s.pings.length > 0)
  assert.equal(mark.pings[0].id, a.id)
  const outside = await c.state((s) => s.time === mark.time)
  assert.equal(outside.squadCode, null)
  assert.deepEqual(outside.pings, [])
  assert.ok(!outside.events.some((e) => e.type === 'pingMark'))
  a.send({ type: 'input', seq: 1, jump: true })
  const dive = await c.state((s) => player(s, a).flight === 'dive' && player(s, b).flight === 'dive')
  assert.equal(player(dive, c).flight, 'plane')
  assert.equal(player(dive, b).followJump, null)
})

test('one delivery has one authoritative claimant, changes together for both clients, and rotates by clock', async (t) => {
  let clock = 8500
  const { join, match } = await world(t, { now: () => clock })
  const a = await join('同行甲'),
    b = await join('同行乙')
  const first = await a.state((s) => s.drops?.length === 3)
  const d = first.drops[1]
  placeOnGround(match, a, d)
  placeOnGround(match, b, { x: d.x + 0.25, z: d.z })
  const waiting = await b.state((s) => s.time > first.time + 0.1)
  assert.equal(waiting.drops[1].claimedAt, null)
  clock = 12100
  const views = await Promise.all([a, b].map((c) => c.state((s) => s.drops[1].claimedAt != null)))
  assert.deepEqual(views[0].drops, views[1].drops)
  for (const s of views) {
    assert.equal(s.events.filter((e) => e.type === 'delivery').length, 1)
    assert.equal(player(s, a).score, 80)
    assert.equal(player(s, b).score, 0)
  }
  clock = 120200
  const after = await b.state((s) => s.clock === clock)
  assert.equal(after.drops[1].claimedAt, null)
  assert.notEqual(after.drops[1].x + ',' + after.drops[1].z, d.x + ',' + d.z)
})

test('clients agree on premium loot, a single backup and the next tier after a timed rotation', async (t) => {
  let clock = 12100
  const { join, match } = await world(t, { now: () => clock })
  const a = await join('拾取者'),
    b = await join('同行者')
  const initial = await a.state()
  const item = initial.items.find((i) => i.tier === 'storage')
  assert.deepEqual(
    initial.drops.map((i) => i.tier),
    ['terminal', 'ascend', 'storage'],
  )
  placeOnGround(match, a, item)
  const owned = (s) => s.events.some((e) => e.type === 'loot' && e.id === a.id && e.tier === 'storage')
  for (const view of await Promise.all([a.state(owned), b.state(owned)])) {
    const e = view.events.find((e) => e.type === 'loot' && e.id === a.id)
    assert.deepEqual(e.award, { shield: 50, meds: 2, boost: 30, backup: true })
    assert.equal(player(view, a).backup, true)
    assert.ok(!view.items.some((i) => i.id === item.id))
  }
  a.socket.terminate()
  await a.closed
  await b.state((s) => player(s, a).away)
  const restored = await join('重连', a.token)
  const synced = await restored.state()
  assert.equal(restored.id, a.id)
  assert.equal(player(synced, a).backup, true)
  assert.ok(!owned(synced))
  assert.ok(!synced.items.some((i) => i.id === item.id))
  clock = 120100
  const rotated = await restored.state((s) => s.clock === clock)
  assert.deepEqual(
    rotated.drops.map((i) => i.tier),
    ['ascend', 'storage', 'terminal'],
  )
  const drop = rotated.drops[1]
  placeOnGround(match, b, drop)
  clock = 132100
  for (const c of [b, restored]) {
    const view = await c.state((s) => s.drops[1].claimedAt != null)
    const event = view.events.find((e) => e.type === 'delivery')
    assert.equal(event.tier, 'storage')
    assert.equal(event.owner, b.id)
    assert.equal(player(view, b).score, 160)
    assert.equal(player(view, b).backup, true)
  }
})

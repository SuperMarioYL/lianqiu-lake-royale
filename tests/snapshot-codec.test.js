import test from 'node:test'
import assert from 'node:assert/strict'
import { SnapshotDecoder, SnapshotEncoder } from '../public/snapshot-codec.js'

function fixture() {
  return {
    phase: 'play',
    time: 0,
    clock: 1800000000000,
    reset: 1800001800000,
    online: 2,
    capacity: 16,
    players: [
      { id: 'a', x: 1, flight: 'glide', open: 1, landing: { x: 0, z: 3 } },
      { id: 'b', x: 2, flight: null, car: 0 },
    ],
    cars: [
      { id: 0, driver: 'b', speed: 8 },
      { id: 8, driver: null, speed: 0 },
    ],
    items: [
      { id: 73, kind: 'shield', x: 10 },
      { id: 2, kind: 'med', x: 11 },
    ],
    events: [],
  }
}

const wire = (packet) => JSON.parse(JSON.stringify(packet))
function roundTrip() {
  const sender = new SnapshotEncoder()
  const receiver = new SnapshotDecoder()
  return (state) => {
    const expected = wire({ ...state, type: 'state' })
    const packet = wire(sender.encode(state))
    assert.equal(packet.v, 2)
    assert.equal(packet.type, 'state')
    assert.deepEqual(receiver.decode(packet), expected)
    return packet
  }
}

test('flight fields disappear on landing, nullable seats and new nested business fields round-trip', () => {
  const check = roundTrip()
  const state = fixture()
  assert.ok(check(state).full)
  const [a, b] = state.players
  delete a.landing
  delete a.open
  a.flight = null
  b.car = null
  state.cars[0].driver = null
  a.pack = { slots: [0, null, { type: 'boost' }], active: false }
  state.team = { members: ['a', 'b'], name: '水岸' }
  // Application data with the same field names as the envelope is independent.
  state.seq = 991
  state.v = 22
  state.base = true
  assert.ok(!check(state).full)
  delete a.pack.active
  a.pack.slots.reverse()
  state.team.members.pop()
  delete state.base
  check(state)
  delete state.team
  state.cars = null
  check(state)
  state.items = undefined
  a.pack = undefined
  check(state)
  delete state.players
  state.items = []
  state.cars = []
  check(state)
})

test('removal, insertion, same-slot replacement and reordering preserve all array positions', () => {
  const state = fixture()
  const check = roundTrip()
  check(state)
  const [a, b] = state.players
  const [shield, med] = state.items
  state.items = [shield, med, { ...shield, x: 99 }]
  state.players = [b, { id: 'c', x: null, y: 9 }]
  state.cars.reverse()
  check(state)
  state.players.splice(1, 0, a)
  state.cars.pop()
  state.items.reverse()
  state.items[1].kind = 'boost'
  check(state)
  state.players.splice(0, 2)
  state.items = []
  check(state)
  state.items = [med, shield]
  state.players = [a, b]
  check(state)
})

test('an invalid row or loot reference cannot partially overwrite a valid baseline', () => {
  const enc = new SnapshotEncoder()
  const dec = new SnapshotDecoder()
  const state = fixture()
  dec.decode(enc.encode(state))
  state.players[0].x = 100
  const update = enc.encode(state)
  assert.equal(dec.decode({ ...update, cars: [[999, { speed: 60 }]] }), null)
  assert.equal(dec.decode({ ...update, items: [-1] }), null)
  assert.deepEqual(dec.decode(update), { ...state, type: 'state' })
})

test('unchanged team and course data stay off the wire, even when copied on every tick', () => {
  const check = roundTrip()
  const state = fixture()
  state.records = Array.from({ length: 28 }, (_, i) => ({
    course: i >> 1,
    mode: i % 2 ? 'motor' : 'foot',
    name: '湖边' + i,
    ms: 51000 + i,
  }))
  state.personalBests = { '0-motor': 55321, '1-foot': 77400 }
  state.pings = [{ id: 'b', x: 1, z: 9, until: 30 }]
  state.players[0].race = { course: 0, next: 1, started: 0, mode: 'foot' }
  state.cars[0].passengers = [null, 'a']
  check(state)
  state.time++
  state.players[0].x++
  state.cars[0].speed++
  const small = check(structuredClone(state))
  assert.doesNotMatch(JSON.stringify(small), /"records"|"personalBests"|"pings"|"race"|"passengers"/)

  state.records[3].ms--
  state.personalBests['0-motor']--
  state.pings[0].z--
  state.players[0].race.next++
  state.cars[0].passengers.reverse()
  check(state)
  state.records.length = 0
  delete state.personalBests['1-foot']
  state.pings.pop()
  state.players[0].race = null
  state.cars[0].passengers = []
  check(state)
  delete state.personalBests
  delete state.pings
  check(state)
})

test('new frames do not alias the simulation, packet objects, or previously rendered frames', () => {
  const enc = new SnapshotEncoder()
  const dec = new SnapshotDecoder()
  const state = fixture()
  const packet = enc.encode(state)
  const first = dec.decode(packet)
  const original = structuredClone(first)
  state.players[0].landing.x++
  state.items[0].x++
  const update = enc.encode(state)
  assert.deepEqual(first, original)
  assert.deepEqual(packet.full.players, original.players)
  first.players[0].landing.z = 22
  packet.full.items[0].kind = 'mutated'
  const second = dec.decode(update)
  assert.deepEqual(second, { ...state, type: 'state' })
  const retained = structuredClone(second)
  state.players[0].landing.x++
  state.cars[0].speed = 0
  state.items[1].kind = 'boost'
  const third = dec.decode(enc.encode(state))
  assert.deepEqual(third, { ...state, type: 'state' })
  assert.deepEqual(second, retained)
  third.items[0].x = -999
  third.cars.reverse()
  assert.deepEqual(dec.decode(enc.encode(state)), { ...state, type: 'state' })
})

test('missing baselines, duplicate packets, resync and independent peer event streams', () => {
  const enc = new SnapshotEncoder()
  const dec = new SnapshotDecoder()
  const state = fixture()
  const first = enc.encode(state)
  dec.decode(first)
  state.events = [{ type: 'loot', n: 1 }]
  const event = enc.encode(state)
  assert.equal(new SnapshotDecoder().decode(event), null)
  assert.deepEqual(dec.decode(event).events, state.events)
  assert.equal(dec.decode(event), null)
  state.events = []
  assert.deepEqual(dec.decode(enc.encode(state)).events, [])
  state.time++
  enc.encode(state) // dropped in transit
  state.time++
  assert.equal(dec.decode(enc.encode(state)), null)
  assert.equal(dec.decode(first), null)
  enc.reset()
  const recovery = enc.encode(state)
  assert.ok(recovery.full)
  assert.deepEqual(dec.decode(recovery), { ...state, type: 'state' })
  dec.reset()
  assert.equal(dec.decode(enc.encode(state)), null)
  const peer = new SnapshotEncoder()
  assert.deepEqual(dec.decode(peer.encode(state)), { ...state, type: 'state' })
})

test('a later periodic keyframe recovers from a skipped update without a request', () => {
  const enc = new SnapshotEncoder()
  const dec = new SnapshotDecoder()
  const state = fixture()
  dec.decode(enc.encode(state))
  enc.encode(state)
  for (let i = 1; i <= 100; i++) {
    state.time++
    state.players[0].x++
    const packet = wire(enc.encode(state))
    const current = dec.decode(packet)
    if (packet.full) {
      assert.deepEqual(current, { ...state, type: 'state' })
      return
    }
    assert.equal(current, null)
  }
  assert.fail('no periodic recovery within 100 frames')
})

test('16 moving players use under half the previous JSON bytes, including periodic keyframes', () => {
  const state = fixture()
  state.type = 'state'
  state.online = 16
  state.players = Array.from({ length: 16 }, (_, index) => ({
    id: 'human-' + index,
    index,
    name: '访客' + index,
    bot: false,
    seq: 0,
    kills: 0,
    deaths: 0,
    hp: 100,
    shield: 0,
    ammo: 30,
    meds: 1,
    boost: 0,
    reload: 0,
    alive: true,
    car: null,
    respawn: 0,
    protection: 0,
    sprint: false,
    focus: false,
    x: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    y: 0,
    air: false,
    flight: null,
    drop: 0,
    vy: 0,
  }))
  state.items = Array.from({ length: 400 }, (_, id) => ({ id, x: id, z: 5 - id, kind: 'med' }))
  const encoder = new SnapshotEncoder()
  const decoder = new SnapshotDecoder()
  let legacy = 0,
    compact = 0
  for (let frame = 0; frame < 150; frame++) {
    state.clock += 67
    state.time = +(frame / 15).toFixed(3)
    for (const p of state.players) {
      p.seq += 2
      p.x = +(frame * 0.32 + p.index).toFixed(3)
      p.z = +(frame * 0.12 - p.index).toFixed(3)
      p.yaw = +Math.sin(frame / 12 + p.index).toFixed(3)
      p.pitch = +Math.cos(frame / 10 + p.index).toFixed(3)
    }
    // The previous sender already skipped unchanged loot, so count it only once.
    legacy += Buffer.byteLength(JSON.stringify({ ...state, items: frame ? undefined : state.items }))
    const json = JSON.stringify(encoder.encode(state))
    compact += Buffer.byteLength(json)
    assert.deepEqual(decoder.decode(JSON.parse(json)), state)
  }
  assert.ok(compact < legacy / 2, compact + ' vs ' + legacy)
})

test('16 concurrent seats stagger periodic recovery without delaying the initial state or a resync', () => {
  const streams = Array.from(
    { length: 16 },
    (_, slot) => new SnapshotEncoder({ slot, capacity: 16, frame: 53 }),
  )
  const data = fixture()
  for (const stream of streams) assert.ok(stream.encode(data).full)
  const counts = streams.map(() => 0)
  for (let t = 0; t < 150; t++) {
    let refreshes = 0
    for (const [i, stream] of streams.entries())
      if (stream.encode(data).full) {
        counts[i]++
        refreshes++
      }
    assert.ok(refreshes <= 1)
  }
  assert.ok(counts.every((n) => n === 2))
  for (const stream of streams) {
    stream.reset()
    assert.ok(stream.encode(data).full)
  }
})

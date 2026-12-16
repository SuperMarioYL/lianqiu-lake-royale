import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { WebSocket } from 'ws'
import { createWorldServer } from '../server/index.js'
import { Connection } from '../public/connection.js'
import { SnapshotEncoder } from '../public/snapshot-codec.js'

function expose(t, name, value) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { value, configurable: true })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original)
    else delete globalThis[name]
  })
}

// Simulate both sides of the browser lifecycle. The clock advances only when
// requested so timeout, buffering and callback order are reproducible.
function setup(t, { stored, blocked = false, protocol = 'https:', options = {} } = {}) {
  const timers = new Set()
  let now = 0
  t.mock.method(performance, 'now', () => now)
  t.mock.method(Math, 'random', () => 0)
  for (const recurring of [false, true]) {
    const name = recurring ? 'Interval' : 'Timeout'
    t.mock.method(globalThis, 'set' + name, (fn, ms) => {
      const timer = { fn, due: now + ms, period: recurring ? ms : 0 }
      timers.add(timer)
      return timer
    })
    t.mock.method(globalThis, 'clear' + name, (timer) => timers.delete(timer))
  }
  function advance(ms) {
    const end = now + ms
    while (timers.size) {
      const next = [...timers].sort((a, b) => a.due - b.due)[0]
      if (next.due > end) break
      now = next.due
      if (next.period) next.due += next.period
      else timers.delete(next)
      next.fn()
    }
    now = end
  }
  const sockets = []
  class MockSocket {
    constructor(url) {
      this.url = url
      this.readyState = 0
      this.bufferedAmount = 0
      this.sent = []
      sockets.push(this)
    }
    open() {
      this.readyState = 1
      this.onopen()
    }
    send(data) {
      assert.equal(this.readyState, 1)
      this.sent.push(JSON.parse(data))
    }
    message(data) {
      this.onmessage({ data: JSON.stringify(data) })
    }
    welcome(id = 'player', seq = -1, resumed = false) {
      this.open()
      this.message({ type: 'welcome', id, seq, token: 'token-' + id, v: 2, resumed })
    }
    close(code = 1000) {
      this.readyState = 3
      this.onclose({ code })
    }
    messages(type) {
      return this.sent.filter((m) => m.type === type)
    }
  }

  expose(t, 'WebSocket', MockSocket)
  expose(t, 'location', { host: 'game.test:4173', protocol })
  const data = new Map()
  if (stored) data.set('lake.session', stored)
  const deny = () => {
    throw new Error('storage blocked')
  }
  expose(
    t,
    'sessionStorage',
    blocked
      ? { getItem: deny, setItem: deny, removeItem: deny }
      : {
          getItem: (key) => data.get(key) ?? null,
          setItem: (key, value) => data.set(key, value),
          removeItem: (key) => data.delete(key),
        },
  )
  const frames = [],
    warnings = [],
    failures = [],
    losses = []
  const conn = new Connection('飞羽', {
    state: (state, id) => frames.push({ state, id }),
    disconnected: () => losses.push(now),
    failed: (m) => failures.push(m),
    warning: (m) => warnings.push(m),
    ...options,
  })
  return { conn, ws: sockets[0], sockets, frames, data, warnings, losses, failures, advance, timers }
}

const state = (time = 0, id = 'player') => ({
  type: 'state',
  time,
  players: [{ id, x: time }],
  cars: [],
  items: [{ id: 1 }],
  events: [],
})

test('the first usable state gates input, actions and one-shot controls survive a blocked queue', (t) => {
  const { conn, ws, frames, data, warnings, timers } = setup(t, {
    stored: 'saved',
    options: { squad: 'L7Q2KW', createSquad: false },
  })
  assert.equal(ws.url, 'wss://game.test:4173/ws')
  assert.equal(conn.send({ jump: true }), null)
  ws.welcome()
  assert.deepEqual(ws.sent[0], {
    type: 'join',
    name: '飞羽',
    v: 2,
    token: 'saved',
    squad: 'L7Q2KW',
    createSquad: false,
    reclaim: false,
  })
  assert.equal(data.get('lake.session'), 'token-player')
  assert.equal(conn.action({ type: 'pingTeam' }), false)
  assert.equal(conn.ready, false)
  ws.message(new SnapshotEncoder().encode(state()))
  assert.equal(conn.ready, true)
  assert.deepEqual(frames[0], { state: state(), id: 'player' })
  ws.bufferedAmount = 9999
  assert.equal(conn.send({ jump: true }), null)
  assert.equal(conn.action({ type: 'pingTeam' }), false)
  ws.bufferedAmount = 0
  assert.equal(conn.send({ jump: true }), 0)
  assert.equal(conn.send({ jump: false }), 1)
  assert.equal(conn.action({ type: 'pingTeam' }), true)
  assert.deepEqual(ws.sent.slice(1), [
    { type: 'input', seq: 0, jump: true },
    { type: 'input', seq: 1, jump: false },
    { type: 'pingTeam' },
  ])
  ws.message({ type: 'notice', message: '队伍已满' })
  assert.deepEqual(warnings, ['队伍已满'])
  conn.close()
  conn.close()
  assert.equal(data.size, 0)
  assert.equal(ws.messages('leave').length, 1)
  assert.equal(timers.size, 0)
})

test('a missing delta requests one baseline and resumes without duplicating events', (t) => {
  const { conn, ws, frames, advance } = setup(t)
  const encoder = new SnapshotEncoder()
  ws.welcome()
  ws.message(encoder.encode(state()))
  encoder.encode(state(1))
  ws.message(encoder.encode(state(2)))
  ws.message(encoder.encode(state(3)))
  assert.equal(ws.messages('resync').length, 1)
  assert.equal(frames.length, 1)
  advance(1000)
  ws.message(encoder.encode(state(4)))
  assert.equal(ws.messages('resync').length, 2)
  encoder.reset()
  ws.message(encoder.encode({ ...state(5), events: [{ n: 1 }] }))
  ws.message(encoder.encode(state(6)))
  assert.deepEqual(
    frames.map((f) => [f.state.time, f.state.events]),
    [
      [0, []],
      [5, [{ n: 1 }]],
      [6, []],
    ],
  )
  conn.close()
})

test('duplicate token retries retain the slot and ignore old callbacks even without storage', (t) => {
  const { conn, ws, advance, frames, losses, sockets, timers } = setup(t, {
    blocked: true,
    protocol: 'http:',
  })
  assert.equal(ws.url, 'ws://game.test:4173/ws')
  ws.welcome()
  ws.message(state())
  assert.equal(conn.send({}), 0)
  ws.close(1006)
  advance(250)
  const duplicate = sockets[1]
  duplicate.open()
  assert.equal(duplicate.sent[0].token, 'token-player')
  assert.equal(duplicate.sent[0].reclaim, true)
  duplicate.close(4002)
  advance(500)
  const resumed = sockets[2]
  resumed.welcome('player', 11, true)
  assert.equal(conn.retries, 2)
  assert.equal(conn.ready, false)
  resumed.message(new SnapshotEncoder().encode(state(9)))
  assert.equal(conn.resumed, true)
  assert.equal(conn.send({}), 12)
  assert.equal(conn.retries, 0)
  assert.equal(conn.stale, false)
  ws.message(state(88))
  ws.close(4001)
  duplicate.message({ type: 'welcome', id: 'old', token: 'other', seq: 99 })
  assert.deepEqual(
    frames.map((f) => f.state.time),
    [0, 9],
  )
  assert.equal(conn.id, 'player')
  assert.equal(conn.ready, true)
  assert.equal(losses.length, 1)
  conn.close()
  assert.equal(timers.size, 0)
})

test('legacy item caches are confined to a socket and a new identity starts at its own seq', (t) => {
  const { conn, advance, ws, frames, sockets } = setup(t)
  ws.welcome('player', 9, true)
  ws.message(state())
  ws.message({ ...state(1), items: undefined })
  assert.deepEqual(frames[1].state.items, [{ id: 1 }])
  assert.equal(conn.send({}), 10)
  ws.close(1006)
  advance(250)
  const next = sockets[1]
  next.welcome('new')
  next.message({ ...state(2, 'new'), items: undefined })
  assert.equal(conn.ready, false)
  next.message({ ...state(3, 'new'), items: [] })
  assert.equal(conn.send({}), 0)
  assert.equal(conn.resumed, false)
  assert.equal(conn.id, 'new')
  assert.deepEqual(frames.at(-1).state.items, [])
  conn.close()
})

test('smoothed ping and jitter reject stale replies, and pongs cannot hide a stalled stream', (t) => {
  const { conn, ws, advance, sockets } = setup(t)
  ws.welcome()
  ws.message(state())
  advance(250)
  const first = ws.messages('ping')[0]
  advance(40)
  ws.message({ type: 'pong', sent: first.sent })
  assert.equal(conn.ping, 40)
  assert.equal(conn.jitter, 0)
  advance(1210)
  ws.message(state(1))
  const second = ws.messages('ping')[1]
  ws.message({ type: 'pong', sent: first.sent })
  assert.equal(conn.ping, 40)
  advance(120)
  ws.message({ type: 'pong', sent: second.sent })
  assert.equal(conn.ping, 60)
  assert.equal(conn.jitter, 20)
  advance(800)
  assert.equal(conn.stale, true)
  advance(800)
  ws.message({ type: 'pong', sent: ws.messages('ping').at(-1).sent })
  advance(1800)
  assert.equal(conn.ready, false)
  assert.equal(sockets.length, 2)
  assert.equal(ws.messages('leave').length, 0)
  conn.close()
})

test('when upstream stalls, continuing snapshots cannot keep a dead client alive', (t) => {
  const { ws, advance, conn, sockets } = setup(t)
  ws.welcome()
  ws.message(state())
  for (let i = 1; i <= 5; i++) {
    advance(1000)
    ws.message(state(i))
  }
  advance(500)
  assert.equal(sockets.length, 2)
  assert.equal(conn.ready, false)
  conn.close()
})

test('a permanently congested transport reconnects and cancellation clears the retry', (t) => {
  const { ws, conn, advance, sockets, timers } = setup(t)
  ws.welcome()
  ws.message(state())
  ws.bufferedAmount = 10000
  for (let i = 1; i <= 3; i++) {
    advance(1000)
    ws.message(state(i))
  }
  assert.equal(conn.stale, true)
  advance(500)
  assert.equal(conn.retries, 1)
  conn.close()
  advance(30000)
  assert.equal(sockets.length, 1)
  assert.equal(timers.size, 0)
})

test('unanswered handshakes, welcomes with no frames and 4002 have a bounded retry budget', (t) => {
  const { ws, conn, advance, sockets, timers, failures } = setup(t)
  advance(5250)
  assert.equal(ws.readyState, 3)
  assert.equal(sockets.length, 2)
  sockets[1].welcome()
  advance(5500)
  assert.equal(sockets.length, 3)
  assert.equal(conn.retries, 2)
  for (let i = 0; i < 20 && !conn.closed; i++) {
    sockets.at(-1).close(4002)
    advance(2400)
  }
  assert.equal(conn.closed, true)
  assert.equal(failures.length, 1)
  assert.match(failures[0], /原连接/)
  assert.equal(timers.size, 0)
})

test('full capacity stops reconnect attempts immediately', (t) => {
  const { conn, ws, timers, failures } = setup(t)
  ws.close(4001)
  ws.open()
  assert.equal(ws.sent.length, 0)
  assert.equal(failures.length, 1)
  assert.match(failures[0], /已满/)
  assert.equal(conn.closed, true)
  assert.equal(timers.size, 0)
})

test('missing local identity, invalid snapshots and late socket errors cannot fake recovery', (t) => {
  const { conn, ws, sockets, frames, advance } = setup(t)
  ws.welcome()
  const encoder = new SnapshotEncoder()
  ws.message(encoder.encode({ ...state(), players: [] }))
  ws.message(encoder.encode({ ...state(), cars: null }))
  assert.equal(ws.messages('resync').length, 1)
  assert.equal(conn.ready, false)
  assert.equal(frames.length, 0)
  encoder.reset()
  ws.message(encoder.encode(state(3)))
  assert.equal(conn.ready, true)
  ws.onerror()
  advance(250)
  sockets[1].welcome('player', -1, true)
  sockets[1].message(state(4))
  ws.onerror()
  ws.onmessage({ data: 'broken json' })
  assert.equal(conn.ready, true)
  assert.equal(conn.retries, 0)
  assert.deepEqual(
    frames.map((f) => f.state.time),
    [3, 4],
  )
  conn.close()
})

test('a pending dial can be closed before welcome and sends no late join', (t) => {
  const { ws, conn, advance, sockets, timers } = setup(t)
  conn.close()
  ws.open()
  ws.message({ type: 'welcome', id: 'other', token: 'old', seq: 0 })
  advance(30000)
  assert.equal(conn.id, undefined)
  assert.equal(ws.sent.length, 0)
  assert.equal(sockets.length, 1)
  assert.equal(timers.size, 0)
})

test('the browser client resumes its squad, marker and input number over a real loopback socket', async (t) => {
  const server = createWorldServer({ fill: false })
  server.http.listen(0, '127.0.0.1')
  await once(server.http, 'listening')
  expose(t, 'location', { protocol: 'http:', host: '127.0.0.1:' + server.http.address().port })
  expose(t, 'WebSocket', WebSocket)
  expose(t, 'sessionStorage', undefined)
  const updates = new EventEmitter()
  const failures = []
  let losses = 0
  const conn = new Connection('星环', {
    createSquad: true,
    character: 'rdj',
    state: (frame) => updates.emit('state', frame),
    disconnected: () => losses++,
    failed: (message) => failures.push(message),
  })
  async function waitFor(predicate) {
    const signal = AbortSignal.timeout(5000)
    for (;;) {
      const [frame] = await once(updates, 'state', { signal })
      if (predicate(frame)) return frame
    }
  }
  try {
    const initial = await waitFor((s) => s.online === 1)
    assert.equal(initial.players[0].character, 'rdj')
    assert.equal(initial.squadCode.length, 6)
    assert.ok(conn.decoder.seq > 0)
    const id = conn.id
    assert.equal(conn.send({ jump: true }), 0)
    assert.ok(conn.action({ type: 'pingMark', x: 6, z: 19 }))
    const before = await waitFor((s) => s.pings.length === 1 && s.players[0].seq === 0)
    const control = conn.socket
    control.close()
    const after = await waitFor(() => conn.resumed)
    assert.equal(losses, 1)
    assert.notEqual(control, conn.socket)
    assert.equal(conn.id, id)
    assert.equal(after.squadCode, initial.squadCode)
    assert.equal(after.players[0].character, 'rdj')
    assert.deepEqual(after.pings, before.pings)
    assert.equal(conn.send({}), 1)
    await waitFor((s) => s.players[0].seq === 1)
    assert.deepEqual(failures, [])
  } finally {
    conn.close()
    await server.close()
  }
})

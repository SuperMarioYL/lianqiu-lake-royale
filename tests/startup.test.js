import { test } from 'node:test'
import assert from 'node:assert/strict'
import { StartupBudget } from '../public/startup.js'

function setup(t) {
  const existing = globalThis.BroadcastChannel
  const windows = []
  const channels = []
  let now = 0
  t.mock.method(performance, 'now', () => now)
  globalThis.BroadcastChannel = class {
    constructor(name) {
      this.name = name
      channels.push(this)
    }
    postMessage(data) {
      assert.deepEqual(Object.keys(data).sort(), ['id', 'loading'])
      for (const c of channels) if (c !== this && c.name === this.name) c.onmessage({ data })
    }
  }
  const page = () => {
    const viewport = new EventTarget()
    windows.push(viewport)
    globalThis.window = viewport
    return new StartupBudget()
  }
  t.after(() => {
    delete globalThis.window
    globalThis.BroadcastChannel = existing
  })
  return {
    page,
    windows,
    tick: (ms) => {
      now += ms
      return now
    },
  }
}

test('only an idle page yields frames, and user input overrides other windows immediately', (t) => {
  const { page, tick, windows } = setup(t)
  const a = page(),
    b = page()
  assert.equal(a.yielding(0, false), false)
  b.start()
  assert.equal(a.yielding(tick(1), false), true)
  assert.equal(b.yielding(1, false), false)
  assert.equal(a.yielding(1, true), false)
  for (const type of ['keydown', 'pointerdown', 'pointermove', 'wheel']) {
    windows[0].dispatchEvent(new Event(type))
    assert.equal(a.yielding(tick(10), false), false)
    assert.equal(a.yielding(tick(1000), false), true)
  }
  b.ready()
  assert.equal(a.yielding(tick(1), false), false)
})
test('separate load notices expire independently, including a closed or crashed page', (t) => {
  const { page, tick, windows } = setup(t)
  const a = page(),
    b = page(),
    c = page()
  b.start()
  c.start()
  b.ready()
  assert.equal(a.yielding(0, false), true)
  windows[2].dispatchEvent(new Event('pagehide'))
  assert.equal(a.yielding(0, false), false)
  c.start()
  assert.equal(a.yielding(tick(3000), false), true)
  assert.equal(a.yielding(tick(11000), false), false)
})
test('the game still renders normally when browser message channels are disabled', (t) => {
  const { page } = setup(t)
  globalThis.BroadcastChannel = class {
    constructor() {
      throw new Error('disabled')
    }
  }
  const a = page()
  a.start()
  assert.equal(a.yielding(100, false), false)
  a.ready()
})

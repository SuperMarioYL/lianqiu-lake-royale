import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Sound } from '../public/audio.js'

// Keep the real buffer builder and scheduling code. Observe the gain and pan
// attached to each one-shot without opening an audio output device.
function playback(t) {
  const voices = []
  function node() {
    const target = (value) => ({
      value,
      setTargetAtTime(n) {
        this.value = n
      },
    })
    return {
      gain: target(1),
      pan: target(0),
      frequency: target(440),
      playbackRate: target(1),
      knee: {},
      threshold: {},
      ratio: {},
      Q: {},
      connect(next) {
        this.output = next
        return next
      },
      start(at) {
        if (this.buffer && !this.loop) voices.push(Object.assign(this, { at }))
      },
      stop(at) {
        this.stopAt = at
      },
      setPeriodicWave() {},
    }
  }
  const ctx = {
    state: 'running',
    currentTime: 0,
    destination: node(),
    createStereoPanner: node,
    createBufferSource: node,
    createGain: node,
    createBiquadFilter: node,
    createDynamicsCompressor: node,
    createOscillator: node,
    createPeriodicWave: node,
    createBuffer(channels, length, rate) {
      const samples = new Float32Array(length)
      return { duration: length / rate, getChannelData: () => samples }
    },
    async close() {},
  }
  globalThis.AudioContext = class {
    constructor() {
      return ctx
    }
  }
  const sound = new Sound()
  t.after(() => {
    sound.stop()
    delete globalThis.AudioContext
  })
  sound.unlock()
  const me = { id: 'me', x: 5, z: 0, yaw: 0 }
  const event = (packet) => sound.event({ id: me.id, ...packet }, me)
  const names = () => voices.map((v) => Object.keys(sound.bank).find((k) => sound.bank[k] === v.buffer))
  return { sound, ctx, voices, me, event, names }
}

test('only the local racer hears start, intermediate, finish and best phrases', (t) => {
  const { ctx, voices, event, names } = playback(t)
  const gate = { type: 'gate', course: 0, gate: 0 }
  event({ ...gate, id: 'other' })
  event(gate)
  ctx.currentTime += 1
  event({ ...gate, gate: 1 })
  ctx.currentTime += 1
  event({ ...gate, gate: 2, finish: true })
  ctx.currentTime += 2
  event({ ...gate, gate: 2, finish: true, best: true })
  assert.deepEqual(names(), ['gateStart', 'gatePass', 'gateFinish', 'gateBest'])
  assert.equal(new Set(voices.map((v) => v.buffer.duration)).size, 4)
  for (const v of voices) {
    const data = v.buffer.getChannelData(0)
    assert.ok(v.buffer.duration < 0.5 && data.every(Number.isFinite))
    assert.ok(data.some((n) => Math.abs(n) > 0.25))
    assert.ok(data.every((n) => Math.abs(n * v.output.gain.value) < 0.12))
  }
})

test('team pings pan with view direction, self marks are quieter, rewards are local', (t) => {
  const { ctx, voices, me, event, names } = playback(t)
  me.squad = 'a'
  const mark = { type: 'pingMark', id: 'ally', squad: 'a', x: 27, z: 0 }
  event({ ...mark, squad: 'old' })
  assert.equal(voices.length, 0)
  me.flight = 'glide'
  event(mark)
  me.yaw = Math.PI
  ctx.currentTime += 1
  event(mark)
  ctx.currentTime += 1
  event({ ...mark, id: 'me' })
  const [right, left, self] = voices
  assert.ok(right.output.output.pan.value > 0 && left.output.output.pan.value < 0)
  assert.equal(self.output.output.pan.value, 0)
  assert.ok(self.output.gain.value < right.output.gain.value)
  me.flight = null
  ctx.currentTime += 1
  event({ ...mark, x: NaN })
  for (const type of ['assist', 'combo']) event({ type, id: 'ally' })
  assert.equal(voices.length, 3)
  event({ type: 'assist' })
  ctx.currentTime += 1
  event({ type: 'combo', count: 2 })
  ctx.currentTime += 1
  event({ type: 'combo', count: 200 })
  assert.deepEqual(names().slice(3), ['assist', 'combo', 'combo'])
  assert.ok(voices[5].playbackRate.value > voices[4].playbackRate.value && voices[5].playbackRate.value < 1.2)
})

test('a burst of stale events cannot pile up tones or mask an incoming record', (t) => {
  const { ctx, voices, event, names } = playback(t)
  for (let i = 0; i < 32; i++) event({ type: 'pingMark', x: 1, z: 4 })
  ctx.currentTime = 0.32
  event({ type: 'pingMark', id: 'ally', x: 1, z: 4 })
  assert.equal(voices.length, 1)
  event({ type: 'kill' })
  ctx.currentTime += 0.05
  event({ type: 'combo', count: 3 })
  event({ type: 'gate', gate: 7, finish: true, best: true })
  for (let i = 0; i < 32; i++) event({ type: 'gate', gate: 1 })
  assert.deepEqual(names(), ['pingMark', 'score', 'combo', 'gateBest'])
  for (const v of voices.slice(1, -1)) {
    assert.ok(v.stopAt < ctx.currentTime + 0.03)
    assert.ok(v.stopAt <= v.at || v.output.gain.value === 0)
  }
  assert.equal(voices.at(-1).stopAt, undefined)
})

test('paused or disconnected sessions discard cues and reconnect once after unmuting', (t) => {
  const { sound, ctx, voices, event, names } = playback(t)
  sound.setPaused(true)
  for (const name of ['online', 'squad', 'task']) sound.cue(name)
  event({ type: 'gate', gate: 0 })
  sound.setPaused(false)
  assert.equal(voices.length, 0)
  sound.cue('online')
  ctx.currentTime = 0.6
  sound.cue('online')
  sound.cue('squad')
  ctx.currentTime += 1
  sound.cue('task')
  ctx.currentTime += 1
  sound.cue('constructor')
  assert.deepEqual(names(), ['online', 'squad', 'task'])
  ctx.state = 'suspended'
  sound.cue('online')
  sound.setEnabled(false)
  sound.cue('squad')
  sound.stop()
  sound.cue('task')
  assert.equal(voices.length, 3)
})

test('a first finish can replace the task chime in the same audio quantum', (t) => {
  const { sound, voices, event, names } = playback(t)
  sound.cue('task')
  event({ type: 'gate', gate: 8, finish: true, best: true })
  sound.cue('task')
  assert.deepEqual(names(), ['task', 'gateBest'])
  assert.equal(voices[0].stopAt, voices[0].at)
  assert.equal(voices[1].stopAt, undefined)
  sound.setPaused(true)
  assert.equal(voices[0].stopAt, voices[0].at)
  assert.equal(voices[1].stopAt, voices[1].at)
})

test('pickups and shared deliveries reuse one short, distinct voice per tier', (t) => {
  const { ctx, voices, event, names } = playback(t)
  const tiers = ['terminal', 'ascend', 'storage']
  for (const type of ['loot', 'delivery']) {
    for (const tier of tiers) {
      event({ type, tier, owner: 'ally' })
      ctx.currentTime += 1
    }
  }
  event({ type: 'backup' })
  assert.deepEqual(names(), [...tiers, ...tiers, 'backup'])
  assert.equal(new Set(voices.map((v) => v.buffer)).size, 4)
  assert.equal(new Set(voices.map((v) => v.buffer.duration)).size, 4)
  for (const v of voices) {
    const data = v.buffer.getChannelData(0)
    assert.ok(v.buffer.duration < 0.45 && data.every(Number.isFinite))
    assert.ok(data.some((n) => Math.abs(n) > 0.25))
    assert.ok(data.every((n) => Math.abs(n * v.output.gain.value) < 0.1))
  }
})

test('supply bursts favor rare drops, then the local reserve shield, without replay on resume', (t) => {
  const { sound, ctx, voices, event, names } = playback(t)
  for (const type of ['loot', 'delivery', 'backup']) event({ type, tier: 'storage', id: 'other' })
  assert.equal(voices.length, 0)
  for (let i = 0; i < 12; i++) {
    event({ type: 'loot', tier: 'terminal' })
    event({ type: 'loot', tier: 'ascend' })
    event({ type: 'delivery', tier: 'storage' })
  }
  assert.deepEqual(names(), ['terminal', 'ascend', 'storage'])
  assert.ok(voices.slice(0, 2).every((v) => v.stopAt === v.at))
  assert.equal(voices[2].stopAt, undefined)
  ctx.currentTime += 0.08
  event({ type: 'backup' })
  assert.ok(voices[2].stopAt < ctx.currentTime + 0.03)
  ctx.currentTime += 0.36
  event({ type: 'backup' })
  sound.setPaused(true)
  ctx.currentTime += 1
  event({ type: 'delivery', tier: 'storage' })
  event({ type: 'backup' })
  sound.setPaused(false)
  assert.deepEqual(names(), ['terminal', 'ascend', 'storage', 'backup'])
  sound.setEnabled(false)
  event({ type: 'loot', tier: 'ascend' })
  assert.equal(voices.length, 4)
})

test('ungraded supply events keep the original item pitches and delivery chime', (t) => {
  const { ctx, voices, event, names } = playback(t)
  for (const kind of ['med', 'boost', 'shield']) {
    event({ type: 'loot', kind })
    ctx.currentTime += 1
  }
  event({ type: 'delivery', tier: 'unknown' })
  assert.deepEqual(names(), ['loot', 'loot', 'loot', 'task'])
  assert.deepEqual(
    voices.map((v) => v.playbackRate.value),
    [1, 1.25, 0.84, 1],
  )
})

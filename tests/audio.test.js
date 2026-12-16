import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Sound } from '../public/audio.js'
import { spawnPoints, groundY, isWater } from '../public/world.js'

// Record AudioParam scheduling without opening an output device.
function parameter() {
  return {
    value: 0,
    setTargetAtTime(value, time, ramp) {
      assert.ok(Number.isFinite(value) && time >= 0 && ramp > 0)
      this.value = value
    },
  }
}
function node(props) {
  return {
    ...props,
    connect(next) {
      this.output = next
      return next
    },
  }
}
class Monitor {
  state = 'suspended'
  currentTime = 0
  sources = []
  closed = Promise.withResolvers()
  destination = node({})
  async resume() {
    this.state = 'running'
  }
  async close() {
    this.state = 'closed'
    this.closed.resolve()
  }
  createGain() {
    return node({ gain: parameter() })
  }
  createStereoPanner() {
    return node({ pan: parameter() })
  }
  createBiquadFilter() {
    return node({ Q: parameter(), frequency: parameter() })
  }
  createDynamicsCompressor() {
    return node({ threshold: parameter(), knee: parameter(), ratio: parameter() })
  }
  createBuffer(channels, n, sampleRate) {
    const data = new Float32Array(n)
    return { duration: n / sampleRate, getChannelData: () => data }
  }
  createPeriodicWave(real, imag) {
    return { real, imag }
  }
  createBufferSource() {
    const source = node({
      playbackRate: parameter(),
      start: (when = 0) => {
        this.sources.push({ source, when })
      },
      stop(time) {
        this.until = time
      },
    })
    return source
  }
  createOscillator() {
    const o = this.createBufferSource()
    o.frequency = parameter()
    o.setPeriodicWave = (wave) => (o.wave = wave)
    return o
  }
}

function setup(t) {
  globalThis.window = new EventTarget()
  globalThis.document = new EventTarget()
  globalThis.AudioContext = Monitor
  const s = new Sound()
  t.after(() => {
    s.stop()
    delete globalThis.AudioContext
    delete globalThis.window
    delete globalThis.document
  })
  s.unlock()
  const { x, z } = spawnPoints[0]
  const me = { id: 'self', x, z, y: groundY(x, z), yaw: 0, alive: true, air: false }
  const update = (player, vehicle) => {
    s.ctx.currentTime += 0.05
    s.update(0.05, player, vehicle, s.ctx.currentTime)
  }
  const cues = () =>
    s.ctx.sources
      .filter(({ source: a }) => !a.loop && !a.frequency)
      .map(({ source: a }) => Object.keys(s.bank).find((k) => s.bank[k] === a.buffer))
  return { s, me, update, cues }
}

test('the engine bed and flight cues follow the local aircraft, canopy, then terrain', (t) => {
  const { s, me, update, cues } = setup(t)
  const rotors = s.ctx.sources.map((v) => v.source).filter((a) => a.wave)
  assert.equal(rotors.length, 2)
  const cabin = { ...me, flight: 'plane', air: true, y: 145 }
  update(cabin)
  assert.ok(rotors.every((a) => a.output.gain.value > 0))
  assert.notEqual(rotors[0].frequency.value, rotors[1].frequency.value)
  const dive = { ...cabin, flight: 'dive', vy: -34, airVX: 5, airVZ: -4 }
  update(dive)
  assert.ok(rotors.every((a) => a.output.gain.value === 0))
  for (const open of [0, 0.2, 0.5, 0.9, 1]) update({ ...dive, flight: 'glide', open })
  update(me)
  update(me)
  assert.deepEqual(cues(), ['slipstream', 'canopy', 'webbing', 'webbing', 'arrival'])
  update({ ...dive, flight: 'glide', open: 1 })
  assert.ok(isWater(0, 80))
  update({ ...me, x: 0, z: 80 })
  assert.equal(cues().at(-1), 'splash')
  update(cabin)
  update({ ...dive, flight: 'glide', open: 0.25 })
  assert.deepEqual(cues().slice(-4), ['slipstream', 'canopy', 'webbing', 'webbing'])
  for (const b of Object.values(s.bank)) {
    const data = b.getChannelData(0)
    assert.ok(data.every(Number.isFinite))
    assert.ok(data.some((a) => Math.abs(a) > 0.05))
  }
})

test('motorcycle and car timbres share nodes but use different speed curves', (t) => {
  const { s, me, update, cues } = setup(t)
  const oscillators = s.ctx.sources.map((v) => v.source).filter((o) => o.frequency && !o.wave)
  assert.equal(oscillators.length, 2)
  const pitch = () => oscillators.map((o) => o.frequency.value)
  update(me)
  update(me, { id: 0, speed: 15, steer: 0.8 })
  const ordinary = pitch()
  for (const speed of [0, 6, 9, 15]) update(me, { id: 8, speed, steer: 0.8 })
  assert.notDeepEqual(pitch(), ordinary)
  assert.deepEqual(cues(), ['chime'])
  update(me)
  assert.ok(oscillators.every((o) => o.output.gain.value === 0))
  assert.equal(s.ctx.sources.filter((o) => o.source.frequency).length, 4)
})

test('pulse, delayed impact and surface feedback do not duplicate one another', (t) => {
  const { s, me, update, cues } = setup(t)
  const impact = { type: 'impact', id: me.id, tx: me.x + 1, tz: me.z, ty: me.y }
  const event = { ...me, type: 'shot' }
  s.event(event, me)
  s.event(event, me)
  assert.deepEqual(cues(), ['pulse'])
  s.event({ ...impact, hit: 'other', surface: 'shield' }, me)
  s.event({ ...impact, hit: me.id, id: 'other' }, me)
  s.event({ ...impact, surface: 'field' }, me)
  s.event({ ...impact, surface: 'water' }, me)
  s.event({ ...impact, surface: 'water' }, me)
  update(me)
  update(me)
  s.event({ ...impact, surface: 'stone' }, me)
  assert.deepEqual(cues(), ['pulse', 'hit', 'hurt', 'splash', 'echo'])
})

test('tab visibility and pause silence independently and closing never stops a new session', async (t) => {
  const { s, me, update, cues } = setup(t)
  const ctx = s.ctx
  update({ ...me, flight: 'dive', air: true })
  update({ ...me, flight: 'glide', air: true })
  window.dispatchEvent(new Event('blur'))
  assert.equal(s.master.gain.value, 0)
  assert.ok([...s.voices].every((o) => o.until < ctx.currentTime + 0.09))
  s.setPaused(true)
  window.dispatchEvent(new Event('focus'))
  assert.equal(s.master.gain.value, 0)
  document.hidden = true
  document.dispatchEvent(new Event('visibilitychange'))
  s.setPaused(false)
  s.event({ ...me, type: 'heal' }, me)
  update(me)
  assert.deepEqual(cues(), ['canopy', 'webbing', 'webbing'])
  document.hidden = false
  document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(s.master.gain.value, 1)
  update(me)
  assert.deepEqual(cues(), ['canopy', 'webbing', 'webbing'])
  s.setEnabled(false)
  assert.equal(s.ctx, null)
  s.setEnabled(true)
  await ctx.closed.promise
  assert.equal(s.ctx.state, 'running')
  s.stop()
  s.setEnabled(true)
  assert.equal(s.ctx, null)
})

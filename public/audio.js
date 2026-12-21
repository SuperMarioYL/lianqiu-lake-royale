import { groundY, isWater } from './world.js'
import { isMotorcycle, vehicleSpec } from './fleet.js'
import { bankDistance } from './lake.js'
import { tramAt } from './paths.js'

const TAU = 2 * Math.PI
const random = () => Math.random() * 2 - 1
const clamp = (x) => Math.max(0, Math.min(1, x))

// Each phrase is a single short voice. The result of a race takes priority
// over lap updates or chatty notifications in the same network snapshot.
const cues = {
  // Retain the original score timbre but let a simultaneous combo replace it.
  score: { gain: 0.12, priority: 2, gap: 0.26 },
  // Keep only the highest tier heard when several supplies arrive together.
  loot: { gain: 0.088, priority: 1, gap: 0.28 },
  terminal: { notes: [740], gain: 0.059, priority: 1, gap: 0.28 },
  ascend: { notes: [740, 1109], gain: 0.066, priority: 2, gap: 0.32 },
  storage: { gain: 0.074, priority: 3, gap: 0.45 },
  backup: { gain: 0.075, priority: 4, gap: 0.65 },
  pingMark: { notes: [932, 698], gain: 0.047, priority: 1, gap: 0.62 },
  assist: { notes: [466, 622], gain: 0.057, priority: 2, gap: 0.4 },
  combo: { notes: [587, 740, 880], gain: 0.067, priority: 3, gap: 0.37 },
  online: { notes: [392, 494], gain: 0.046, priority: 2, gap: 1.6 },
  squad: { notes: [440, 554, 659], gain: 0.054, priority: 2, gap: 1 },
  task: { notes: [523, 659, 784, 1047], gain: 0.068, priority: 4, gap: 0.72 },
  gateStart: { notes: [440, 880], gain: 0.075, priority: 3, gap: 0.54 },
  gatePass: { notes: [988], gain: 0.061, priority: 3, gap: 0.18 },
  gateFinish: { notes: [659, 784, 988], gain: 0.08, priority: 5, gap: 1 },
  gateBest: { notes: [659, 784, 988, 1319], gain: 0.08, priority: 6, gap: 1 },
}

// At yaw zero, local right is +X and the camera faces -Z.
function pan(dx, dz, yaw) {
  return (dx * Math.cos(yaw) + dz * Math.sin(yaw)) / Math.max(1, Math.hypot(dx, dz))
}

// Build the short sounds once. Each playback only needs a new source, gain and pan.
function makeBank(ctx) {
  const sample = (duration, wave) => {
    const hz = 24000
    const buffer = ctx.createBuffer(1, Math.ceil(hz * duration), hz)
    const data = buffer.getChannelData(0)
    let smooth = 0
    for (let i = 0; i < data.length; i++) {
      smooth += (random() - smooth) * 0.24
      const t = i / hz
      const fade = Math.min(1, t * 1100, (duration - t) * 150)
      data[i] = wave(t, smooth) * fade
    }
    return buffer
  }
  const note = (t, freq, decay, delay = 0) => {
    t -= delay
    if (t < 0) return 0
    return Math.sin(TAU * t * freq) * Math.min(1, t * 400) * Math.exp(-decay * t)
  }
  const puff = (t, start, duration) => {
    const u = (t - start) / duration
    return u > 0 && u < 1 ? Math.sin(Math.PI * u) ** 2 : 0
  }
  const signals = {}
  for (const [name, { notes }] of Object.entries(cues)) {
    if (!notes) continue
    const beat = 0.074
    signals[name] = sample(0.19 + beat * (notes.length - 1), (t) => {
      let tone = 0
      for (let i = 0; i < notes.length; i++) {
        const elapsed = t - i * beat
        if (elapsed < 0) break
        const decay = i === notes.length - 1 ? 21 : 32
        tone += note(elapsed, notes[i], decay) + 0.16 * note(elapsed, notes[i] * 2, 46)
      }
      return tone
    })
  }
  return {
    ...signals,
    noise: sample(3.7, random),
    slipstream: sample(
      0.77,
      (t, hiss) =>
        hiss * (1.1 * puff(t, 0, 0.67) + 0.44 * puff(t, 0.16, 0.57)) +
        0.15 * puff(t, 0, 0.53) * Math.sin(TAU * (171 * t - 103 * t * t)),
    ),
    canopy: sample(
      0.73,
      (t, hiss) =>
        hiss * (0.6 * puff(t, 0, 0.19) + 1.58 * puff(t, 0.08, 0.35) + 0.51 * puff(t, 0.24, 0.46)) +
        0.78 * note(t, 123 - t * 91, 10, 0.156) +
        0.3 * note(t, 75, 9, 0.184),
    ),
    webbing: sample(
      0.29,
      (t, hiss) =>
        1.4 * hiss * puff(t, 0, 0.09) +
        0.47 * note(t, 644, 48, 0.021) +
        0.18 * note(t, 1190, 60, 0.032) +
        hiss * puff(t, 0.05, 0.23),
    ),
    arrival: sample(
      0.45,
      (t, hiss) =>
        note(t, 91 - 61 * t, 18) +
        0.54 * note(t, 115, 29, 0.078) +
        hiss * (0.86 * puff(t, 0, 0.146) + 0.64 * puff(t, 0.06, 0.35)),
    ),
    chime: sample(0.46, (t) => 0.64 * note(t, 392, 16) + note(t, 587, 13, 0.08)),
    echo: sample(
      0.19,
      (t, hiss) => 0.36 * note(t, 536, 33) + 0.23 * note(t, 764, 42, 0.014) + hiss * Math.exp(-23 * t),
    ),
    pulse: sample(
      0.32,
      (t, hiss) =>
        Math.sin(TAU * (88 * t + 4.5 * (1 - Math.exp(-85 * t)))) * Math.exp(-31 * t) +
        0.45 * Math.sin(TAU * (310 * t + 12 * (1 - Math.exp(-72 * t)))) * Math.exp(-42 * t) +
        0.25 * note(t, 995 - t * 2240, 19, 0.013) +
        0.76 * hiss * Math.exp(-17 * t),
    ),
    hit: sample(0.13, (t, hiss) => note(t, 1450, 42) + note(t, 1140, 55, 0.019) + hiss * Math.exp(-60 * t)),
    hurt: sample(
      0.34,
      (t, hiss) => Math.sin(TAU * (108 * t - 118 * t * t)) * Math.exp(-10 * t) + hiss * Math.exp(-11 * t),
    ),
    out: sample(0.6, (t) => note(t, 196, 7) + note(t, 130.8, 6, 0.12)),
    score: sample(0.62, (t) => note(t, 523.25, 11) + note(t, 784, 10, 0.06) + note(t, 1046.5, 8, 0.14)),
    loot: sample(0.32, (t) => note(t, 880, 26) + note(t, 1320, 15, 0.05)),
    // A broken D major chord with a quiet, longer ring on the top octave.
    storage: sample(
      0.41,
      (t) =>
        note(t, 587, 24) +
        0.86 * note(t, 880, 25, 0.046) +
        0.72 * note(t, 740, 22, 0.09) +
        0.8 * note(t, 1175, 15, 0.155) +
        0.13 * note(t, 2350, 18, 0.165),
    ),
    // The reserve shield sweeps up into a soft fifth, distinct from a pickup.
    backup: sample(
      0.29,
      (t) =>
        0.92 * puff(t, 0, 0.13) * Math.sin(TAU * (220 * t + 1000 * t * t)) +
        0.74 * note(t, 440, 19, 0.09) +
        0.54 * note(t, 659, 21, 0.104),
    ),
    heal: sample(0.6, (t) => note(t, 440, 9) + note(t, 659, 10, 0.1) + note(t, 880, 9, 0.17)),
    step: sample(0.19, (t, hiss) => note(t, 94, 42) + 1.3 * hiss * Math.exp(-25 * t)),
    splash: sample(
      0.36,
      (t, hiss) =>
        hiss * Math.exp(-10 * t) +
        0.22 * note(t, 310 + t * 400, 18) +
        0.17 * note(t, 500 + t * 540, 18, 0.065),
    ),
    bird: sample(
      0.36,
      (t) =>
        Math.sin(TAU * (1720 * t + 1200 * t * t + 0.9 * Math.sin(51 * t))) *
        Math.sin((t / 0.36) * Math.PI) ** 2,
    ),
  }
}

// Long-lived sounds use smooth automation rather than restarting loops each frame.
function layer(ctx, output, noise, frequency, waveform) {
  let source, pitch
  const level = ctx.createGain()
  level.gain.value = 0
  if (noise) {
    source = ctx.createBufferSource()
    source.buffer = noise
    source.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 0.55
    pitch = filter.frequency
    source.connect(filter).connect(level)
  } else {
    source = ctx.createOscillator()
    if (waveform) source.setPeriodicWave(waveform)
    pitch = source.frequency
    source.connect(level)
  }
  pitch.value = frequency
  const stereo = ctx.createStereoPanner()
  level.connect(stereo).connect(output)
  if (noise) source.start(0, Math.random() * noise.duration)
  else source.start()
  let previousGain = 0
  return (gain, hz = frequency, position = 0) => {
    if (!gain && !previousGain) return
    previousGain = gain
    const now = ctx.currentTime
    level.gain.setTargetAtTime(gain, now, 0.075)
    pitch.setTargetAtTime(hz, now, 0.08)
    stereo.pan.setTargetAtTime(position, now, 0.06)
  }
}

// A single bank of continuous layers is shared across travel modes.
// Two slightly detuned harmonics give the cabin its slow stereo beat.
function makeTravel(ctx, bus, noise) {
  const rotor = ctx.createPeriodicWave(
    new Float32Array(10),
    new Float32Array([0, 0.29, 0.51, 0.18, 0.96, 0.16, 0.21, 0.056, 0.17, 0.04]),
  )
  const port = layer(ctx, bus, null, 31, rotor)
  const starboard = layer(ctx, bus, null, 31.5, rotor)
  const wind = layer(ctx, bus, noise, 405)
  const movement = layer(ctx, bus, noise, 720)
  const motor = layer(ctx, bus, null, 65)
  const whine = layer(ctx, bus, null, 238)
  return (t, me, car, ground) => {
    const cabin = me.flight === 'plane'
    const dive = me.flight === 'dive'
    const glide = me.flight === 'glide'
    const airspeed = clamp(Math.hypot(me.vy ?? 0, me.airVX ?? 0, me.airVZ ?? 0) / 42)
    const open = glide ? clamp(me.open ?? 1) : 0
    const gust = Math.sin(t * 1.83) + 0.45 * Math.sin(t * 3.62)
    const flutter = 0.56 + 0.21 * Math.sin(t * 37) + 0.16 * Math.sin(t * 18.3)
    const bike = car && isMotorcycle(car.id)
    const speed = car ? clamp(Math.abs(car.speed) / vehicleSpec(car.id).speedLimit) : 0
    const turn = bike ? (car.steer ?? 0) * speed : 0
    const rpm = 31.4 + 0.16 * Math.sin(1.15 * t)
    port(cabin ? 0.063 : 0, rpm, -0.47)
    starboard(cabin ? 0.058 : 0, rpm + 0.46 + 0.092 * Math.sin(1.91 * t), 0.47)
    if (cabin) {
      wind(0.136 + gust * 0.008, 193)
      movement(0.042, 452 + 23 * gust)
    } else if (glide || dive) {
      // The slipstream softens as the wing fills. A bank shifts the sound
      // across the risers, and flaring near the ground adds fabric rustle.
      const bank = me.bank ?? 0
      const tension = 1 + 0.41 * (me.brake ?? 0) + 0.27 * ground
      wind((0.15 + 0.22 * airspeed) * (1 - 0.46 * open), 355 + 817 * airspeed + 57 * gust, -0.22 * bank)
      movement(0.096 * open * flutter * tension, 1680 + 271 * gust, 0.24 * gust + 0.43 * bank)
    } else {
      wind(0.045 + Math.sin(t * 0.8) * 0.01 + (bike ? 0.167 : 0.1) * speed, 380 + 410 * speed)
      movement(bike ? speed * (0.067 + Math.abs(turn) * 0.065) : 0, 470 + 315 * speed, turn * 0.34)
    }
    if (bike) {
      motor(0.004 + 0.033 * speed, 105 + 143 * speed)
      whine(0.019 * Math.sqrt(speed), 273 + 561 * speed + 41 * speed ** 2, -0.16 * turn)
    } else {
      motor(car ? 0.025 + 0.034 * speed : 0, 59 + 86 * speed)
      whine(0.017 * speed, 208 + 324 * speed)
    }
  }
}

export class Sound {
  enabled = true
  active = false
  paused = false
  background = false
  voices = new Set()
  cueAfter = {}

  setPaused(value) {
    this.paused = value
    this.syncOutput()
  }

  syncOutput() {
    if (!this.ctx) return
    const mute = this.paused || this.background || !!globalThis.document?.hidden
    if (mute === this.muted) return
    this.muted = mute
    this.prev = null
    this.nextMix = this.stride = 0
    this.master.gain.setTargetAtTime(mute ? 0 : 1, this.ctx.currentTime, 0.015)
    if (mute) {
      // A delayed note from before the menu opened should not play on resume.
      this.fadeCue(this.ctx.currentTime)
      for (const source of this.voices) source.stop(this.ctx.currentTime + 0.064)
    } else if (this.ctx.state !== 'running') {
      this.ctx.resume().catch(() => {})
    }
  }

  watchFocus() {
    this.background = globalThis.document?.hasFocus?.() === false
    const blur = () => {
      this.background = true
      this.syncOutput()
    }
    const focus = () => {
      this.background = false
      this.syncOutput()
    }
    const visibility = () => this.syncOutput()
    const controller = new AbortController()
    this.listeners = controller
    const options = { signal: controller.signal }
    globalThis.window?.addEventListener('blur', blur, options)
    globalThis.window?.addEventListener('focus', focus, options)
    globalThis.window?.addEventListener('pagehide', blur, options)
    globalThis.window?.addEventListener('pageshow', focus, options)
    globalThis.document?.addEventListener('visibilitychange', visibility, options)
    this.syncOutput()
  }

  unlock(context) {
    this.active = true
    if (!this.enabled || !globalThis.AudioContext) return
    try {
      if (!this.ctx) {
        const ctx = (this.ctx = context ?? new AudioContext({ latencyHint: 'interactive' }))
        const bus = (this.bus = ctx.createDynamicsCompressor())
        bus.threshold.value = -14
        bus.knee.value = 9
        bus.ratio.value = 6
        this.master = ctx.createGain()
        this.master.gain.value = 0
        this.muted = true
        bus.connect(this.master).connect(ctx.destination)
        this.bank = makeBank(ctx)
        const noise = this.bank.noise
        this.travel = makeTravel(ctx, bus, noise)
        this.lake = layer(ctx, bus, noise, 1150)
        this.rail = layer(ctx, bus, noise, 245)

        this.nextBird = 2
        this.nextMix = 0
        this.lastRemote = -1
        this.lastPulse = this.lastImpact = -1
        this.stride = 0
        this.prev = null
        this.watchFocus()
      } else if (!this.muted && this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
    } catch {
      // An unavailable output device must not block joining the world.
      this.release()
    }
  }

  setEnabled(enabled) {
    this.enabled = enabled
    if (!enabled) this.release()
    else if (this.active) this.unlock()
  }

  release() {
    if (!this.ctx) return
    const ctx = this.ctx
    this.listeners?.abort()
    this.voices.clear()
    this.currentCue = null
    this.cueAfter = {}
    if (this.master && ctx.state === 'running') {
      this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.009)
      // Closing an old session must not interrupt a new one.
      setTimeout(() => ctx.close().catch(() => {}), 64)
    } else ctx.close().catch(() => {})
    this.ctx = this.bus = this.bank = this.master = this.listeners = null
    this.travel = this.lake = this.rail = null
  }

  stop() {
    this.active = this.paused = false
    this.release()
  }

  play(name, volume, position = 0, rate = 1, delay = 0) {
    const ctx = this.ctx
    const source = ctx.createBufferSource()
    source.buffer = this.bank[name]
    source.playbackRate.value = rate
    const level = ctx.createGain()
    level.gain.value = volume
    const stereo = ctx.createStereoPanner()
    stereo.pan.value = position
    source.connect(level).connect(stereo).connect(this.bus)
    this.voices.add(source)
    source.onended = () => this.voices.delete(source)
    source.start(ctx.currentTime + delay)
    return { source, gain: level.gain }
  }

  fadeCue(now) {
    const prev = this.currentCue
    this.currentCue = null
    if (!prev || prev.end <= now) return 0
    // Never postpone an early stop when a menu or reconnect mutes the mixer.
    this.voices.delete(prev.source)
    if (prev.start >= now) {
      prev.source.stop(now)
      return 0
    }
    prev.gain.setTargetAtTime(0, now, 0.004)
    prev.source.stop(now + 0.019)
    return 0.016
  }

  cue(name, position = 0, rate = 1, scale = 1) {
    if (this.muted || this.ctx?.state !== 'running' || !Object.hasOwn(cues, name)) return
    const now = this.ctx.currentTime
    if (now < (this.cueAfter[name] ?? 0)) return
    const { gain, priority, gap } = cues[name]
    const prev = this.currentCue
    let delay = 0
    if (prev && now < prev.end) {
      if (priority <= prev.priority) return
      // The first finish can also award a task in the same snapshot.
      delay = this.fadeCue(now)
    }
    const voice = this.play(name, gain * scale, position, rate, delay)
    const start = now + delay
    this.currentCue = { ...voice, priority, start, end: start + this.bank[name].duration / rate }
    this.cueAfter[name] = now + gap
  }

  event(e, me) {
    if (!me || this.muted || this.ctx?.state !== 'running') return
    const own = e.id === me.id
    if (e.type === 'pingMark') {
      if (e.squad != null && e.squad !== me.squad) return
      if (!Number.isFinite(e.x) || !Number.isFinite(e.z)) return
      const side = own ? 0 : 0.7 * pan(e.x - me.x, e.z - me.z, me.yaw)
      return this.cue('pingMark', side, own ? 0.84 : 1, own ? 0.68 : 1)
    }
    if (e.type === 'gate' && own) {
      if (e.finish) return this.cue(e.best ? 'gateBest' : 'gateFinish')
      return this.cue(e.gate === 0 ? 'gateStart' : 'gatePass')
    }
    if (e.type === 'assist' && own) return this.cue('assist')
    if (e.type === 'combo' && own) {
      const step = Number.isFinite(e.count) ? clamp((e.count - 2) / 5) : 0
      return this.cue('combo', 0, 1 + step * 0.19)
    }
    if (me.flight) return
    const now = this.ctx.currentTime
    if (e.type === 'shot') {
      const dx = e.x - me.x,
        dz = e.z - me.z
      const dist = Math.hypot(dx, dz)
      const side = pan(dx, dz, me.yaw)
      // Several bursts can arrive together on a delayed network snapshot.
      if (own && now - this.lastPulse > 0.055) {
        this.play('pulse', 0.23, 0.06, 1 + random() * 0.04)
        this.lastPulse = now
      } else if (!own && dist < 85 && now - this.lastRemote > 0.035) {
        this.play('pulse', 0.14 / (1 + 0.072 * dist), side, 0.94 - 0.003 * dist)
        this.lastRemote = now
      }
    } else if (e.type === 'impact') {
      const dx = e.tx - me.x,
        dz = e.tz - me.z
      const side = pan(dx, dz, me.yaw)
      const distance = Math.hypot(dx, dz, (e.ty ?? me.y) - me.y)
      if (own && e.hit != null) this.play('hit', 0.105, 0, e.surface === 'shield' ? 1.23 : 1)
      if (e.hit === me.id) this.play('hurt', 0.2, side * 0.55)
      else if (
        e.hit == null &&
        distance < 32 &&
        (e.surface === 'water' || e.surface === 'stone') &&
        now - this.lastImpact > 0.05
      ) {
        const gain = 0.13 / (1 + 0.14 * distance)
        if (e.surface === 'water') this.play('splash', gain, side, 1.29)
        else this.play('echo', gain, side, 1 + 0.15 * random())
        this.lastImpact = now
      }
    } else if (e.type === 'kill') {
      if (own) this.cue('score')
      if (e.victim === me.id) this.play('out', 0.15)
    } else if (own && e.type === 'backup') {
      this.cue('backup')
    } else if (own && (e.type === 'loot' || e.type === 'delivery')) {
      if (e.tier === 'terminal' || e.tier === 'ascend' || e.tier === 'storage') return this.cue(e.tier)
      if (e.type === 'delivery') return this.cue('task')
      this.cue('loot', 0, e.kind === 'med' ? 1 : e.kind === 'boost' ? 1.25 : 0.84)
    } else if (own && e.type === 'heal') this.play('heal', 0.095)
  }

  ambience(now, t, me, car) {
    const { x, z, yaw } = me
    const ground = me.flight ? clamp(1 - (me.y - groundY(x, z, me.y)) / 45) : 1
    this.travel(now, me, car, ground)
    const shore = clamp(1 - bankDistance(x, z) / 32)
    this.lake(ground * shore * (0.034 + 0.015 * Math.sin(now * 2.4)), 1060, pan(-x, -z, yaw) * 0.55)
    const tram = tramAt(t),
      dx = tram.x - x,
      dz = tram.z - z
    const near = clamp(1 - Math.hypot(dx, dz) / 55)
    this.rail(ground * near * (0.13 + 0.045 * Math.sin(t * 26)), 230 - near * 45, pan(dx, dz, yaw))
    if (!me.flight && now >= this.nextBird) {
      const side = random() * 0.85
      this.play('bird', 0.013, side, 0.96 + random() * 0.15)
      this.play('bird', 0.009, side, 1.14, 0.35)
      this.nextBird = now + 7 + Math.random() * 10
    }
  }

  update(dt, me, car, worldTime) {
    if (!me || this.muted || this.ctx?.state !== 'running') return
    const now = this.ctx.currentTime
    // Bound continuous parameter scheduling to at most 25 updates per second.
    if (now >= this.nextMix) {
      this.ambience(now, worldTime ?? now, me, car)
      this.nextMix = now + 0.04
    }
    const { x, z, air } = me
    const prev = this.prev
    const flight = me.flight
    const bike = car && isMotorcycle(car.id)
    this.prev = { id: me.id, x, z, air, walking: me.alive && !car && !flight, flight, bike, dash: me.dash }
    if (prev && prev.id === me.id && me.alive) {
      // Two rapid input edges can fit into a single server snapshot.
      if (me.dash > 0 && !prev.dash) this.play('slipstream', 0.115, 0, 1.59)
      if (prev.flight === 'plane' && (flight === 'dive' || flight === 'glide')) this.play('slipstream', 0.26)
      if (prev.flight !== 'glide' && flight === 'glide') {
        this.play('canopy', 0.245)
        this.play('webbing', 0.156, -0.43, 1, 0.17)
        this.play('webbing', 0.138, 0.46, 0.88, 0.22)
      }
      if (prev.flight && !flight && !air) {
        this.play(isWater(x, z) ? 'splash' : 'arrival', 0.215)
      }
      if (bike && !prev.bike) this.play('chime', 0.064)
    }
    if (!this.prev.walking || !prev?.walking || air) {
      this.stride = 0
      return
    }
    // Use travelled distance so walking into walls is quiet; ignore teleports.
    const distance = Math.hypot(x - prev.x, z - prev.z)
    if (distance > Math.max(2, dt * 12)) return
    const wet = isWater(x, z)
    this.stride += distance
    if (prev.air || this.stride >= (wet ? 1.25 : me.sprint ? 2.15 : 1.8)) {
      this.play(
        wet ? 'splash' : 'step',
        prev.air ? 0.17 : me.sprint ? 0.115 : 0.078,
        random() * 0.08,
        1 + random() * 0.11,
      )
      this.stride = 0
    }
  }
}

import { BODY_RADIUS, groundY, isWater, spawnPoints, trace } from '../public/world.js'
import { SEATS, board, finishFlight } from '../public/airborne.js'
import { pulseReach, PULSE_RANGE } from '../public/pulse-path.js'
import { CAPACITY, EYE, FIRE_INTERVAL, RELOAD, clearDash, stepPlayer } from '../public/motion.js'
import { Patrol } from './bots.js'
import { BACKUP_SHIELD, supplySpec, groundReward } from '../public/supplies.js'
import { createSupplies, grantSupply } from './supplies.js'
import { Activities } from './activities.js'
import { Squads } from './squads.js'
import { sameSquad } from '../public/challenges.js'
import { characterById } from '../public/characters.js'
import { avoidCars } from '../public/driving.js'

export const SLOTS = SEATS
const RESPAWN = 5
const PROTECTION = 3
const INPUT_TIMEOUT = 0.35
const PULSES = ['dash', 'jump', 'recharge', 'heal', 'interact']
const BOT_NAMES = [
  '青岚',
  '苇灯',
  '朝霞',
  '空山',
  '石榴',
  '听雪',
  '雁归',
  '塔影',
  '雨燕',
  '白鹭',
  '乌桕',
  '松果',
  '砾石',
  '夏末',
  '流萤',
  '渔火',
]
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const axis = (v) => (Number.isFinite(v) ? clamp(v, -1, 1) : 0)
export const roundWorld = (v) => Math.round(v * 1000) / 1000
const countdown = (seconds, dt) => (seconds > dt + 1e-8 ? seconds - dt : 0)

function randomSource(seed) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

// The endpoint of the luminous path belongs to the static world. Avatars
// are sampled separately as the animated front reaches them.
function launch(p) {
  const x = p.x,
    y = p.y + EYE,
    z = p.z
  const dx = Math.sin(p.yaw) * Math.cos(p.pitch)
  const dy = Math.sin(p.pitch)
  const dz = -Math.cos(p.yaw) * Math.cos(p.pitch)
  const limit = trace(x, y, z, dx, dy, dz, PULSE_RANGE)
  return { owner: p, squad: p.squad, x, y, z, dx, dy, dz, limit, age: 0, travelled: 0 }
}
function pulseEvent(w, distance) {
  return {
    id: w.owner.id,
    x: roundWorld(w.x),
    y: roundWorld(w.y),
    z: roundWorld(w.z),
    tx: roundWorld(w.x + w.dx * distance),
    ty: roundWorld(w.y + w.dy * distance),
    tz: roundWorld(w.z + w.dz * distance),
  }
}

function contact(w, players, end) {
  const { x, y, z, dx, dy, dz, owner: p, travelled } = w
  const horizontal = dx * dx + dz * dz
  let distance = end
  let target = null
  for (const q of players) {
    if (p === q || !q.alive || q.drop || q.protection || sameSquad(p, q) || sameSquad(w, q)) continue
    const ox = q.x - x,
      oz = q.z - z
    const projection = ox * dx + oz * dz
    const discriminant = projection ** 2 - horizontal * (ox * ox + oz * oz - BODY_RADIUS ** 2)
    if (discriminant < 0) continue
    const extent = Math.sqrt(discriminant)
    let enter = Math.max(travelled, (projection - extent) / horizontal)
    let exit = (projection + extent) / horizontal
    if (Math.abs(dy) > 1e-8) {
      const a = (q.y - y) / dy,
        b = (q.y + 1.86 - y) / dy
      enter = Math.max(enter, Math.min(a, b))
      exit = Math.min(exit, Math.max(a, b))
    } else if (y < q.y || y > q.y + 1.86) continue
    if (enter > exit || enter >= distance) continue
    distance = enter
    target = q
  }
  return { target, distance }
}

function neutral(p) {
  return {
    forward: 0,
    strafe: 0,
    yaw: p.yaw,
    pitch: p.pitch,
    seq: p.seq,
    sprint: false,
    focus: false,
    jump: false,
    dash: false,
    recharge: false,
    heal: false,
    interact: false,
    fire: false,
  }
}

// Permanent world. Connections own player slots, the scoreboard owns no world state.
export class Match {
  constructor(
    humans = [],
    { fill = true, seed = Date.now(), elapsed = 0, cars = [], updateCars, courses = [] } = {},
  ) {
    this.phase = 'play'
    this.time = elapsed
    this.fill = fill
    this.random = randomSource(seed)
    this.cars = cars
    this.updateCars = updateCars
    this.players = []
    this.byId = new Map()
    this.inputs = new Map()
    this.controls = new Map()
    this.events = []
    this.eventNumber = 0
    this.pulses = []
    this.squads = new Squads(this)
    this.activities = new Activities(this, courses)
    this.items = createSupplies()
    this.cooling = []
    for (const human of humans) this.join(human)
    if (fill) {
      for (let i = 0; i < SLOTS; i++) {
        if (!this.players.some((p) => p.index === i)) this.addBot(i)
      }
    }
  }

  join({ id, name, index, character }) {
    if (typeof id !== 'string' || !id || this.byId.has(id)) return null
    const humans = this.players.filter((p) => !p.bot)
    if (humans.length >= SLOTS) return null
    if (!Number.isInteger(index) || index < 0 || index >= SLOTS || humans.some((p) => p.index === index)) {
      index = 0
      while (humans.some((p) => p.index === index)) index++
    }
    const previous = this.players.find((p) => p.index === index)
    if (previous) this.remove(previous)
    return this.add({ id, name, index, bot: false, character: characterById(character)?.id })
  }

  addBot(index) {
    this.add({ id: 'bot:' + index, name: BOT_NAMES[index], index, bot: true })
  }

  add(identity) {
    const p = { ...identity, seq: -1, kills: 0, deaths: 0, squad: null, away: false }
    this.activities.reset(p)
    this.spawn(p, !p.bot)
    this.players.push(p)
    this.byId.set(p.id, p)
    return p
  }

  groundSpawn(p) {
    if (!this.players.length) return spawnPoints[0]
    if (p.squad) {
      const patch = this.squads.rally(p)
      if (patch) return patch
    }
    // Spread returning players across the campus. A little jitter breaks
    // ties between points with equally good clearance.
    let spot,
      best = -Infinity
    for (const point of spawnPoints) {
      let nearest = Infinity
      for (const q of this.players) {
        if (q === p || !q.alive || q.flight) continue
        nearest = Math.min(nearest, Math.hypot(point.x - q.x, point.z - q.z))
      }
      const weight = Math.min(90, nearest) + this.random() * 4
      if (weight > best) {
        spot = point
        best = weight
      }
    }
    return spot
  }

  spawn(p, fromPlane) {
    Object.assign(p, {
      hp: 100,
      shield: 0,
      backup: false,
      ammo: CAPACITY,
      meds: 1,
      boost: 0,
      reload: 0,
      alive: true,
      car: null,
      respawn: 0,
      protection: PROTECTION,
      sprint: false,
      focus: false,
      dash: 0,
      dashReady: 0,
      dashYaw: 0,
      jumpGrace: 0,
      jumpBuffer: 0,
      race: null,
      streak: 0,
      followJump: null,
      waiting: false,
    })
    if (fromPlane) board(p, this.time)
    else {
      const { x, z } = this.groundSpawn(p)
      Object.assign(p, { x, z, yaw: Math.atan2(-x, z), pitch: 0 })
      finishFlight(p)
    }
    this.controls.set(p.id, {
      patrol: p.bot ? new Patrol(this.random, this.cars) : null,
      held: neutral(p),
      pending: {},
      received: -Infinity,
      nextShot: 0,
      nextHeal: 0,
      contributors: new Map(),
    })
    this.inputs.set(p.id, neutral(p))
  }

  remove(p) {
    this.squads.remove(p)
    this.activities.remove(p)
    for (const c of this.controls.values()) c.contributors.delete(p.id)
    p.alive = false
    this.players.splice(this.players.indexOf(p), 1)
    this.byId.delete(p.id)
    this.controls.delete(p.id)
    this.inputs.delete(p.id)
    this.pulses = this.pulses.filter((w) => w.owner !== p)
  }

  disconnect(id) {
    const p = this.byId.get(id)
    if (!p || p.bot) return
    this.remove(p)
    if (this.fill) this.addBot(p.index)
  }

  resetScores() {
    this.activities.records.clear()
    for (const p of this.players) {
      p.kills = p.deaths = 0
      this.activities.reset(p)
      this.controls.get(p.id).contributors.clear()
    }
  }

  clearInput(id) {
    const p = this.byId.get(id)
    if (!p || p.bot) return
    const control = this.controls.get(id)
    // A disconnect or touchdown can leave an unconsumed frame. Retain its
    // sequence number but never carry actions into a new movement mode.
    p.seq = control.held.seq
    clearDash(p)
    p.jumpBuffer = p.jumpGrace = 0
    control.held = neutral(p)
    control.pending = {}
    control.received = -Infinity
    this.inputs.set(id, neutral(p))
  }

  input(id, msg) {
    const p = this.byId.get(id)
    if (!p || p.bot || !p.alive || !Number.isSafeInteger(msg?.seq)) return false
    const control = this.controls.get(id)
    if (msg.seq <= control.held.seq) return false

    const previous = control.held
    const fresh = this.time - control.received <= INPUT_TIMEOUT
    const held = {
      seq: msg.seq,
      forward: axis(msg.forward),
      strafe: axis(msg.strafe),
      yaw: Number.isFinite(msg.yaw) ? Math.atan2(Math.sin(msg.yaw), Math.cos(msg.yaw)) : previous.yaw,
      pitch: Number.isFinite(msg.pitch) ? clamp(msg.pitch, -1.5, 1.5) : previous.pitch,
      sprint: msg.sprint === true,
      focus: msg.focus === true,
      fire: !p.flight && msg.fire === true,
    }
    // Two WebSocket frames can arrive between ticks. A complete down/up pair
    // must still be sampled once, even when the final frame reports the key up.
    if (!fresh) control.pending = {}
    for (const key of PULSES) {
      held[key] = (!p.flight || key === 'jump' || key === 'interact') && msg[key] === true
      if (held[key] && (!fresh || !previous[key])) control.pending[key] = true
    }
    if (held.fire) control.pending.fire = true
    control.received = this.time
    control.held = held
    return true
  }

  getInput(id) {
    return this.inputs.get(id)
  }

  command(p, control, dt) {
    if (control.patrol) {
      // Avoid piling every bot in view onto a single newcomer.
      const occupied = (id) =>
        this.players.some(
          (q) => q !== p && q.bot && q.alive && this.controls.get(q.id).patrol.target?.id === id,
        )
      return control.patrol.input(p, this.time, dt, this.players, occupied)
    }
    if (this.time - control.received > INPUT_TIMEOUT) return neutral(p)
    const input = { ...control.held }
    for (const key of PULSES) input[key] = !!control.pending[key]
    input.fire ||= !!control.pending.fire
    control.pending = {}
    return input
  }

  emit(data) {
    this.events.push({ n: ++this.eventNumber, at: roundWorld(this.time), ...data })
    return this.eventNumber
  }

  collect(p) {
    if (p.air || p.away || isWater(p.x, p.z)) return
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i]
      const dx = item.x - p.x,
        dz = item.z - p.z
      if (dx * dx + dz * dz > 2.3 ** 2) continue
      const dy = groundY(item.x, item.z) - p.y
      const d = Math.hypot(dx, dy, dz)
      if (d > 2.3 || (d && trace(p.x, p.y + 0.5, p.z, dx / d, dy / d, dz / d, d) < d)) continue
      const award = grantSupply(p, groundReward(item))
      if (!Object.keys(award).length) continue
      this.items.splice(i, 1)
      const [min, max] = supplySpec(item.tier).cooldown
      this.cooling.push({ item, at: this.time + min + this.random() * (max - min) })
      if (!p.bot) {
        p.pickups++
        this.activities.task(p, 'pickups')
      }
      this.emit({ type: 'loot', id: p.id, kind: item.kind, tier: item.tier ?? 'terminal', award })
    }
  }

  act(p) {
    const control = this.controls.get(p.id)
    const input = this.inputs.get(p.id)
    if (input.heal && p.meds && p.hp < 100 && this.time >= control.nextHeal) {
      p.meds--
      p.hp = Math.min(100, p.hp + 45)
      control.nextHeal = this.time + 2
      this.emit({ type: 'heal', id: p.id })
    }
    if (input.recharge && !p.reload && p.ammo < CAPACITY) p.reload = RELOAD
    if (!input.fire || p.reload || this.time < control.nextShot) return
    control.nextShot = Math.max(control.nextShot + FIRE_INTERVAL, this.time + FIRE_INTERVAL - 1 / 30)
    p.protection = 0
    p.ammo--
    if (!p.ammo) p.reload = RELOAD
    const w = launch(p)
    w.n = this.emit({ type: 'shot', ...pulseEvent(w, w.limit), hit: null })
    this.pulses.push(w)
  }

  advancePulses(dt) {
    let kept = 0
    for (const w of this.pulses) {
      w.age += dt
      const end = Math.min(w.limit, pulseReach(w.age))
      const { target, distance } = contact(w, this.players, end)
      if (!target && end < w.limit) {
        w.travelled = end
        this.pulses[kept++] = w
        continue
      }
      if (!target && w.limit >= PULSE_RANGE) continue
      const point = pulseEvent(w, distance)
      const water = Math.abs(point.ty + 0.75) < 0.025 && isWater(point.tx, point.tz)
      const absorbed = target ? Math.min(target.shield, 18) : 0
      const amount = target ? Math.min(target.hp, 18 - absorbed) : 0
      this.emit({
        type: 'impact',
        ...point,
        pulse: w.n,
        hit: target?.id ?? null,
        absorbed,
        amount,
        surface: target ? (absorbed ? 'shield' : 'field') : water ? 'water' : 'stone',
      })
      if (!target) continue
      target.shield -= absorbed
      target.hp -= amount
      const contributions = this.controls.get(target.id).contributors
      contributions.set(w.owner.id, this.time)
      if (target.hp) {
        if (target.backup && absorbed && !target.shield) {
          target.backup = false
          target.shield = BACKUP_SHIELD
          this.emit({ type: 'backup', id: target.id, amount: BACKUP_SHIELD })
        }
        continue
      }
      target.backup = false
      for (const [id, at] of contributions) {
        const helper = this.byId.get(id)
        if (!helper || id === w.owner.id || this.time - at > 8 || sameSquad(helper, target)) continue
        helper.assists++
        helper.score += 40
        this.emit({ type: 'assist', id, victim: target.id, points: 40 })
      }
      target.streak = 0
      target.race = null
      target.deaths++
      target.alive = false
      target.respawn = RESPAWN
      const scorer = w.owner
      scorer.kills++
      if (scorer.alive) scorer.streak++
      const bonus = Math.min(40, Math.max(0, scorer.streak - 1) * 10)
      const points = 100 + bonus
      scorer.score += points
      if (bonus) this.emit({ type: 'combo', id: scorer.id, count: scorer.streak, points: bonus })
      this.emit({ type: 'kill', id: scorer.id, victim: target.id, pulse: w.n, streak: scorer.streak, points })
    }
    this.pulses.length = kept
  }

  tick(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return
    const steps = Math.ceil(dt * 30)
    for (let i = 0; i < steps; i++) this.step(dt / steps)
  }

  step(dt) {
    this.time += dt
    while (this.events.length && this.events[0].at < this.time - 1.2) this.events.shift()
    for (let i = this.cooling.length - 1; i >= 0; i--) {
      if (this.cooling[i].at <= this.time) this.items.push(this.cooling.splice(i, 1)[0].item)
    }

    for (const p of this.players) {
      if (!p.alive) {
        this.inputs.set(p.id, neutral(p))
        continue
      }
      const command = this.command(p, this.controls.get(p.id), dt)
      this.inputs.set(p.id, command)
      p.seq = command.seq ?? p.seq
      p.yaw = command.yaw
      p.pitch = command.pitch
    }
    this.squads.syncFlight()
    this.updateCars?.(this, dt)
    for (const p of this.players) {
      if (!p.alive) {
        p.respawn = countdown(p.respawn, dt)
        if (!p.respawn) this.spawn(p, false)
        continue
      }
      p.boost = countdown(p.boost, dt)
      if (p.reload) {
        p.reload = countdown(p.reload, dt)
        if (!p.reload) p.ammo = CAPACITY
      }
      if (!p.drop) p.protection = countdown(p.protection, dt)
      if (p.car != null) {
        clearDash(p)
        p.jumpGrace = p.jumpBuffer = 0
        this.activities.step(p)
        continue
      }
      const { x, z } = p
      if (p.drop) {
        stepPlayer(p, this.inputs.get(p.id), 'drop', this.time, dt, this.cars, this.players)
        if (!p.flight) this.clearInput(p.id)
      } else {
        stepPlayer(p, this.inputs.get(p.id), 'play', this.time, dt)
        if (this.cars.length) avoidCars(p, this.cars, x, z)
        this.collect(p)
      }
      this.activities.step(p)
    }
    for (const p of this.players) {
      if (p.alive && !p.drop && p.car == null) this.act(p)
    }
    this.advancePulses(dt)
  }

  snapshot() {
    const players = this.players.map((p) => {
      // Flight-only data should not travel at 15 Hz for every walker.
      const { stageTime, open, airVX, airVZ, bank, brake, landing, ...snapshot } = p
      for (const field of [
        'x',
        'y',
        'z',
        'yaw',
        'pitch',
        'vy',
        'boost',
        'drop',
        'reload',
        'protection',
        'respawn',
      ])
        snapshot[field] = roundWorld(p[field])
      if (!p.dash) delete snapshot.dashYaw
      else snapshot.dash = roundWorld(p.dash)
      if (p.race) snapshot.race = { ...p.race }
      if (p.flight)
        Object.assign(snapshot, {
          stageTime: roundWorld(stageTime),
          open: roundWorld(open),
          airVX: roundWorld(airVX),
          airVZ: roundWorld(airVZ),
          bank: roundWorld(bank),
          brake: roundWorld(brake),
          landing: landing ? { ...landing } : null,
        })
      return snapshot
    })
    return {
      phase: this.phase,
      time: roundWorld(this.time),
      players,
      records: [...this.activities.records.values()],
      items: this.items.slice(),
      events: this.events.slice(),
    }
  }
}

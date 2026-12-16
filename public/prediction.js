import { predictFlight } from './airborne.js'
import { avoidCars, stepCars, validVehiclePose } from './driving.js'
import { stepPlayer } from './motion.js'
import { BODY_RADIUS, free, groundY, move } from './world.js'

// The server samples at 30 Hz. A steady, high-RTT stream can have more
// outstanding inputs than a stalled link. Bound queue size and silence separately.
const tick = 1 / 30
const maxPending = 15
const timeout = 350
const copy = ({ player, car }) => ({ player: { ...player }, car: car && { ...car } })

// Dampen a small error, with a limit on the correction speed when a
// snapshot acknowledges several coalesced inputs at once.
function residual(error, dt, limit) {
  return Math.max(Math.exp(-11 * dt), 1 - (limit * dt) / Math.max(error, 0.0001))
}

// Only the display absorbs discrepancies. A corrected body must remain on
// the same side of every wall and parked vehicle as the replayed position.
function smoothFoot(p, previous, dt, cars) {
  const dx = previous.x - p.x,
    dz = previous.z - p.z
  const error = Math.hypot(dx, dz)
  if (error > 1.6 || Math.abs(previous.y - p.y) > 0.8) return
  const weight = residual(error, dt, 2.5)
  const shown = { ...p }
  const steps = Math.max(1, Math.ceil(error / BODY_RADIUS))
  for (let i = 0; i < steps; i++) {
    const { x, z } = shown
    move(shown, (dx * weight) / steps, (dz * weight) / steps)
    avoidCars(shown, cars, x, z)
  }
  const floor = groundY(shown.x, shown.z, p.y)
  if (!p.air && !previous.air) {
    if (Math.abs(p.y - groundY(p.x, p.z, p.y)) < 0.002) {
      if (Math.abs(p.y - floor) > 0.15) return
      shown.y = floor
    }
  } else {
    const dy = previous.y - p.y
    shown.y = Math.max(floor, p.y + dy * residual(Math.abs(dy), dt, 1.8))
    // An early landing confirmation must not cut the final stride short,
    // nor may a late descending sample start a second landing animation.
    if (previous.air && p.air && Math.abs(previous.vy - p.vy) < 2)
      shown.vy += (previous.vy - p.vy) * Math.exp(-11 * dt)
    if (!previous.air && p.vy <= 0) shown.y = previous.y
    else if (!p.air && previous.vy < 0 && shown.y > p.y + 0.005) {
      shown.vy = previous.vy
      shown.air = true
    }
    if (Math.abs(shown.y - floor) < 0.005 && shown.vy <= 0) {
      shown.air = false
      shown.vy = 0
      shown.y = floor
    }
  }
  if (shown.y < floor || !free(shown.x, shown.z, BODY_RADIUS, shown.y)) return
  Object.assign(p, shown)
}

function smoothCar(car, previous, dt, cars) {
  const dx = previous.x - car.x,
    dz = previous.z - car.z
  const angle = previous.yaw - car.yaw
  const turn = Math.atan2(Math.sin(angle), Math.cos(angle))
  const error = Math.hypot(dx, dz)
  if (error > 4 || Math.abs(turn) > 0.55) return
  const weight = residual(error, dt, 5)
  const rotation = residual(Math.abs(turn), dt, 1.1)
  const candidate = { ...car }
  const steps = Math.max(1, Math.ceil(error / 0.6), Math.ceil(Math.abs(turn) / 0.12))
  for (let i = 1; i <= steps; i++) {
    const t = (weight * i) / steps
    candidate.x = car.x + dx * t
    candidate.z = car.z + dz * t
    candidate.yaw = car.yaw + (turn * rotation * i) / steps
    if (!validVehiclePose(candidate, cars)) return
  }
  Object.assign(car, candidate)
}

export class LocalPrediction {
  constructor() {
    this.reset()
  }

  reset() {
    this.packet = this.me = this.previous = this.anchor = null
    this.pending = []
    this.sentAt = null
    this.seq = -1
    this.jumpHeld = false
    this.index = -1
    this.cars = this.fleet = null
  }

  // Called only for writes actually accepted by the transport. A short tap
  // can reach this method before the first render that sees the key.
  sent(seq, input, now = performance.now()) {
    if (
      !this.me?.alive ||
      this.me.flight ||
      (this.me.car != null && this.index < 0) ||
      !Number.isSafeInteger(seq) ||
      seq <= this.seq
    )
      return
    const jump = !!input.jump && (!this.jumpHeld || now - this.sentAt > timeout)
    this.jumpHeld = !!input.jump
    this.sentAt = now
    this.seq = seq
    this.pending.push({ seq, at: now, input: { ...input, jump } })
    if (this.pending.length > maxPending) this.pending.shift()
    this.anchor = null
  }

  accept(packet, me, now = performance.now()) {
    const cars = packet.cars ?? []
    const index = me.car == null ? -1 : cars.findIndex((c) => c.id === me.car && c.driver === me.id)
    const old = this.me
    if (old && old.id === me.id && packet.time < this.packet.time) return
    if (
      !old ||
      old.id !== me.id ||
      old.alive !== me.alive ||
      old.flight !== me.flight ||
      old.car !== me.car ||
      this.index !== index ||
      now - this.receivedAt > timeout ||
      Math.hypot(old.x - me.x, old.z - me.z) > 2 + 26 * (packet.time - this.packet.time)
    )
      this.reset()
    this.me = me
    this.packet = packet
    this.receivedAt = now
    this.sentAt ??= now
    this.seq = Math.max(this.seq, me.seq ?? -1)
    this.pending = this.pending.filter(
      (frame) => frame.seq > (me.seq ?? -1) && now - frame.at <= maxPending * tick * 1000,
    )
    this.anchor = null
    this.cars = cars
    this.index = index
    if (this.index >= 0) {
      // Hold remote vehicles at their confirmed positions. Only the local
      // driver has known inputs. stepCars may release a missing driver.
      this.fleet = this.cars.map((c) => (c.driver == null ? c : { ...c, driver: null }))
    }
  }

  advance({ player, car }, input, dt, time) {
    if (dt <= 0) return
    if (car) {
      this.fleet[this.index] = car
      stepCars(this.fleet, new Map([[player.id, player]]), new Map([[player.id, input]]), dt)
    } else {
      const { x, z } = player
      player.boost = Math.max(0, (player.boost ?? 0) - dt)
      stepPlayer(player, input, 'play', time, dt)
      avoidCars(player, this.cars, x, z)
    }
  }

  sample(dt, input, renderTime, now = performance.now()) {
    const me = this.me
    if (!me) return null
    if (!me.alive || (me.car != null && this.index < 0)) return { player: { ...me }, car: null }
    if (me.flight) {
      const player = predictFlight(me, input, this.packet, renderTime)
      player.jumpBuffer = player.jumpGrace = 0
      return { player, car: null }
    }
    if (now - this.receivedAt > timeout && this.previous) return copy(this.previous)

    let time = this.packet.time
    if (!this.anchor) {
      const player = { ...me }
      const car = this.index < 0 ? null : { ...this.cars[this.index] }
      if (car) player.jumpGrace = player.jumpBuffer = 0
      this.anchor = { player, car }
      for (const frame of this.pending) {
        time += tick
        this.advance(this.anchor, frame.input, tick, time)
      }
    }
    const result = copy(this.anchor)
    const { player, car } = result
    // An uplink can stall while snapshots are still arriving. Don't replay
    // a held button from the beginning of the stall on each new snapshot.
    const blocked = now - this.sentAt > 100
    if (!blocked) {
      const since = this.pending.length ? this.sentAt : Math.max(this.sentAt, this.receivedAt)
      const tail = Math.max(0, Math.min((now - since) / 1000, (maxPending + 1 - this.pending.length) * tick))
      const live = this.jumpHeld && input.jump ? { ...input, jump: false } : input
      this.advance(result, live, tail, this.packet.time + this.pending.length * tick + tail)
    }

    if (this.previous && dt > 0 && dt < 0.15) {
      const prior = this.previous
      if (!blocked) {
        const jump = player.air && player.vy > 0 && !prior.player.air
        this.advance(prior, { ...input, jump }, dt, renderTime)
      }
      if (car) smoothCar(car, prior.car, dt, this.cars)
      else smoothFoot(player, prior.player, dt, this.cars)
    }
    if (car) {
      player.x = car.x
      player.z = car.z
      player.y = groundY(car.x, car.z)
      player.yaw = car.yaw
      player.pitch = 0
    } else {
      player.yaw = input.yaw
      player.pitch = input.pitch
    }
    this.previous = copy(result)
    return result
  }
}

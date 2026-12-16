// Server time is in seconds. Arrival and animation timestamps use the same
// monotonic millisecond clock, independent of the wall clock used for daylight.
const interval = 1 / 15
const history = 9
const coast = 0.045
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))

function index(rows) {
  const byId = new Map()
  for (const item of rows) byId.set(item.id, item)
  return byId
}

function continuous(a, b, dt) {
  if (
    !a ||
    a.index !== b.index ||
    a.alive !== b.alive ||
    a.flight !== b.flight ||
    a.car !== b.car ||
    a.driver !== b.driver
  )
    return false
  // A long gap or teleport has no reliable intervening path. The rear ramp
  // moves faster than the ferry itself during the last part of boarding.
  const speed = b.flight === 'plane' ? 72 : b.flight ? 55 : b.car != null || b.driver != null ? 28 : 18
  const radius = 1.5 + dt * speed
  return (b.x - a.x) ** 2 + ((b.y ?? 0) - (a.y ?? 0)) ** 2 + (b.z - a.z) ** 2 <= radius ** 2
}

const walk = ['x', 'z', 'y', 'yaw', 'pitch', 'vy', 'dash']
const flight = [...walk, 'airVX', 'airVZ', 'stageTime', 'bank', 'brake', 'open', 'drop']
const wheels = ['x', 'z', 'yaw', 'speed', 'steer']

// Blend only continuous movement fields. Scores, names, inventory and other
// discrete state always come from the newest authoritative snapshot.
function blend(latest, a, b, weight, fields) {
  if (a === b && a === latest) return latest
  let out = latest
  for (const key of fields) {
    const start = a[key]
    const end = b[key]
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue
    let delta = end - start
    if (key === 'yaw' && Math.abs(delta) > Math.PI) delta = Math.atan2(Math.sin(delta), Math.cos(delta))
    const position = key === 'x' || key === 'y' || key === 'z'
    const value = start + delta * (position ? weight : Math.min(1, weight))
    if (value === latest[key]) continue
    if (out === latest) out = { ...latest }
    out[key] = value
  }
  return out
}

function samplePose(frames, floor, group, latest, weight, fields) {
  // Walk back only as far as this incarnation. When an occupant changes,
  // hold the new position until the delayed cursor catches up to the switch.
  let b = latest
  for (let i = frames.length - 2; i >= floor; i--) {
    const a = frames[i][group].get(latest.id)
    if (!continuous(a, b, frames[i + 1].time - frames[i].time))
      return b === latest ? latest : blend(latest, b, b, 0, fields)
    if (i === floor) return blend(latest, a, b, weight, fields)
    b = a
  }
  return latest
}

export class RemoteTimeline {
  constructor() {
    this.reset()
  }

  reset() {
    this.frames = []
    this.state = null
    this.jitter = 0
  }

  push(snapshot, receivedAt = performance.now()) {
    if (!Number.isFinite(snapshot?.time) || !Number.isFinite(receivedAt)) return false
    const time = snapshot.time
    const now = receivedAt / 1000
    const previous = this.frames.at(-1)
    if (previous && time <= previous.time) return false
    const offset = time - now
    if (!previous || time - previous.time > 0.35 || now - this.arrival > 0.45) {
      this.reset()
      this.offset = offset
      this.cursor = time - interval
      this.sampledAt = now
    } else {
      // The earliest arrivals track clock offset. Late packets increase the
      // cushion quickly, then release it gradually as the stream stabilizes.
      const span = time - previous.time
      // Limit the age of that estimate too. Switching to a network with
      // sustained higher latency should not starve playback for seconds.
      this.offset = clamp(this.offset - span * 0.015, offset, offset + 0.08)
      this.jitter = Math.max(this.jitter * Math.exp(-span), this.offset - offset)
    }
    this.arrival = now
    this.state = snapshot
    this.frames.push({ time, players: index(snapshot.players), cars: index(snapshot.cars) })
    if (this.frames.length > history) this.frames.shift()
    return true
  }

  sample(selfId, now = performance.now()) {
    const frames = this.frames
    const latest = frames.at(-1)
    if (!latest) return null
    const localTime = Math.max(this.sampledAt, now / 1000)
    const dt = localTime - this.sampledAt
    this.sampledAt = localTime
    const target = localTime + this.offset - interval - this.jitter
    const error = target - (this.cursor + dt)
    // Correct the playback rate rather than snapping to every packet. During
    // starvation the velocity decays to zero within 45 ms of extra travel.
    if (dt > 0.3 || error > 0.28) this.cursor = target
    else {
      const next = this.cursor + dt * (1 + clamp(error * 4, -0.1, 0.2))
      const start = Math.max(this.cursor, latest.time)
      const room = latest.time + coast - start
      this.cursor = next <= start ? next : start + room * (1 - Math.exp((start - next) / coast))
    }
    this.cursor = Math.min(this.cursor, latest.time + coast)
    const viewTime = Math.max(frames[0].time, this.cursor)
    const state = this.state
    let floor = Math.max(0, frames.length - 2)
    while (floor > 0 && frames[floor].time > viewTime) floor--
    const weight =
      frames.length < 2 ? 0 : (viewTime - frames[floor].time) / (frames[floor + 1].time - frames[floor].time)
    const own = latest.players.get(selfId)?.car
    const cars = state.cars.map((c) => {
      // The driver's client already predicts this vehicle. A passenger
      // watches the remote driver, so their camera needs a smooth vehicle.
      if (c.driver === selfId || (c.id === own && !c.passengers?.includes(selfId))) return c
      const fraction = c.speed === 0 ? Math.min(1, weight) : weight
      return samplePose(frames, floor, 'cars', c, fraction, wheels)
    })
    const players = state.players.map((p) => {
      if (p.id === selfId || p.alive === false) return p
      const pose = samplePose(frames, floor, 'players', p, weight, p.flight ? flight : walk)
      if (p.car == null) return pose
      const car = cars[p.car]?.id === p.car ? cars[p.car] : cars.find((c) => c.id === p.car)
      if (!car || (car.driver !== p.id && !car.passengers?.includes(p.id))) return pose
      const seated = pose === p ? { ...p } : pose
      seated.x = car.x
      seated.z = car.z
      seated.yaw = car.yaw
      return seated
    })
    return { ...state, viewTime, players, cars }
  }
}

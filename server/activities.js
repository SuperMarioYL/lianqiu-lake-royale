import { goals, TRIAL_LIMIT, raceClass } from '../public/challenges.js'
import { isWater } from '../public/world.js'

// Never accept times, distances or passes from a client. A checkpoint spans
// the width of a street, not the floor beneath an elevated bridge.
function atGate(p, gate, radius) {
  return Math.abs(p.y - gate.y) < 2.35 && (p.x - gate.x) ** 2 + (p.z - gate.z) ** 2 <= radius * radius
}

export class Activities {
  constructor(game, courses) {
    this.game = game
    this.courses = courses
    this.records = new Map()
    this.progress = new Map()
  }
  remove(p) {
    this.progress.delete(p.id)
  }
  reset(p) {
    p.score = p.assists = p.streak = 0
    p.pickups = p.ride = p.finishes = 0
    this.progress.set(p.id, { meters: 0, best: new Map(), lastGate: null })
  }
  task(p, key) {
    if (p.bot) return
    const job = goals.find((r) => r.key === key)
    if (p[key] === job.target) {
      p.score += job.bonus
      this.game.emit({ type: 'task', id: p.id, key, points: job.bonus })
    }
  }
  select(p, id) {
    if (id === null) {
      const progress = this.progress.get(p.id)
      progress.lastGate = p.race?.course ?? null
      p.race = null
      return
    }
    if (!Number.isInteger(id) || !this.courses[id]) return '赛道不存在'
    if (p.race?.course === id) return
    p.race = { course: id, next: 0, started: null }
    this.progress.get(p.id).lastGate = null
  }
  score(p, course, gate, race) {
    const mode = race.mode
    const ms = Math.max(1, Math.round((this.game.time - race.started) * 1000))
    const recordKey = course.id + '-' + mode
    const progress = this.progress.get(p.id)
    const best = ms < (progress.best.get(recordKey) ?? Infinity)
    const prior = this.records.get(recordKey)
    const record = !prior || ms <= prior.ms
    if (best) progress.best.set(recordKey, ms)
    // The car crosses once, with all of its occupants. Do not let iteration
    // order award the shared result only to its first seat.
    if (record) {
      const holders = prior?.ms === ms ? prior.holders.slice() : []
      if (!holders.some((q) => q.id === p.id) && holders.length < 16) holders.push({ id: p.id, name: p.name })
      const name = holders.length > 1 ? holders[0].name + ' 等' + holders.length + '人' : holders[0].name
      this.records.set(recordKey, { course: course.id, mode, name, ms, holders })
    }
    const points = 75 + (best ? 25 : 0)
    p.score += points
    p.finishes++
    this.task(p, 'finishes')
    p.race = null
    progress.lastGate = course.id
    this.game.emit({
      type: 'gate',
      id: p.id,
      course: course.id,
      gate,
      finish: true,
      mode,
      ms,
      best,
      record,
      points,
    })
  }
  step(p) {
    if (p.bot || p.away || !p.alive || p.flight) return
    const progress = this.progress.get(p.id)
    const car = p.car == null ? null : this.game.cars[p.car]
    if (car) {
      if (progress.car === car.id) {
        const distance = Math.hypot(p.x - progress.x, p.z - progress.z)
        if (distance < 1.25) {
          progress.meters += distance
          const next = Math.floor(progress.meters)
          if (next !== p.ride) {
            p.ride = next
            this.task(p, 'ride')
          }
        }
      }
      progress.car = car.id
      progress.x = p.x
      progress.z = p.z
    } else progress.car = null
    if (!this.courses.length) return
    // Each participant owns their timer. Cancelling while standing in a
    // start gate will not restart it until that gate has been left.
    let race = p.race
    if (progress.lastGate != null) {
      const left = this.courses[progress.lastGate]
      if (!atGate(p, left.gates[0], left.radius + 1)) progress.lastGate = null
    }
    if (!race) {
      const course = this.courses.find((c) => c.id !== progress.lastGate && atGate(p, c.gates[0], c.radius))
      if (!course || isWater(p.x, p.z)) return
      race = p.race = { course: course.id, next: 0, started: null }
    }
    if (race.started !== null && this.game.time - race.started >= TRIAL_LIMIT) {
      this.select(p, null)
      this.game.emit({ type: 'expired', id: p.id })
      return
    }
    // A ride at any point moves this result to the motorised category.
    if (car && race.started !== null) race.mode = 'motor'
    const course = this.courses[race.course],
      gate = race.next
    if (!atGate(p, course.gates[gate], course.radius) || isWater(p.x, p.z)) return
    if (!gate) {
      race.started = this.game.time
      race.mode = raceClass(p)
    }
    if (gate === course.gates.length - 1) {
      this.score(p, course, gate, race)
      return
    }
    race.next++
    this.game.emit({ type: 'gate', id: p.id, course: course.id, gate, finish: false })
  }
  view(p) {
    return { personalBests: Object.fromEntries(this.progress.get(p.id).best) }
  }
}

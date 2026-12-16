import {
  LIMIT,
  MIN_Z,
  MAX_Z,
  free,
  isWater,
  lootPoints,
  onRoad,
  spawnPoints,
  trace,
} from '../public/world.js'
import { boardwalks, bridges, isLake, islandBridges } from '../public/lake.js'
import { pointAt, streets } from '../public/paths.js'
import { vehicleSpec } from '../public/fleet.js'
import { EYE } from '../public/motion.js'

// Keep the static graph shared across patrols, but sample the 2 m grid only
// around routes we actually visit. Cars remain a per-search overlay.
const spacing = 2
// A tight arrival radius keeps a turn at a bank on the dry side.
const arrival = 0.15
const width = Math.floor((LIMIT * 2) / spacing) + 1
const rows = Math.floor((MAX_Z - MIN_Z) / spacing) + 1
const cellX = (cell) => (cell % width) * spacing - LIMIT
const cellZ = (cell) => Math.floor(cell / width) * spacing + MIN_Z
const steps = [-1, 1, -width, width]
const waterCost = spacing * 12
const blocked = 255
const count = width * rows
const cost = new Uint8Array(count)
const edges = new Uint8Array(count * 2)

function cellCost(cell) {
  if (cell < 0 || cell >= count) return blocked
  if (!cost[cell]) {
    const x = cellX(cell),
      z = cellZ(cell)
    if (!free(x, z, 0.8)) cost[cell] = blocked
    else if (isWater(x, z)) cost[cell] = waterCost
    else cost[cell] = onRoad(x, z) ? spacing : spacing + 1
  }
  return cost[cell]
}

// At a bridge end a sliver of water can lie between the midpoint and
// the bank. Check both sides of the walking line where it meets a deck.
function dryLink(i, j, x, z) {
  if (isWater(x, z)) return false
  if (!isLake(x, z) && !isLake(cellX(i), cellZ(i)) && !isLake(cellX(j), cellZ(j))) return true
  const horizontal = Math.abs(i - j) === 1
  const dx = horizontal ? 0 : arrival * 2
  const dz = horizontal ? arrival * 2 : 0
  for (let offset = -spacing / 2; offset <= spacing / 2; offset += 0.25) {
    const a = horizontal ? x + offset : x
    const b = horizontal ? z : z + offset
    if (isWater(a - dx, b - dz) || isWater(a + dx, b + dz)) return false
  }
  return true
}

// Cache each undirected edge once, including negative results.
function linked(i, j) {
  const edge = Math.min(i, j) * 2 + (Math.abs(i - j) === width ? 1 : 0)
  if (!edges[edge]) {
    const x = (cellX(i) + cellX(j)) / 2,
      z = (cellZ(i) + cellZ(j)) / 2
    const wet = cost[i] === waterCost || cost[j] === waterCost
    edges[edge] = free(x, z, 0.8) && (wet || dryLink(i, j, x, z)) ? 1 : 2
  }
  return edges[edge] === 1
}

// Sample parking positions when planning rather than treating cars as fixed walls.
function parkingMask(cars) {
  const unavailable = new Set()
  for (const car of cars) {
    if (Math.abs(car.speed) > 0.1) continue
    const cx = Math.round((car.x + LIMIT) / spacing)
    const cz = Math.round((car.z - MIN_Z) / spacing)
    const spec = vehicleSpec(car.id)
    const radius = Math.hypot(spec.width, spec.length) / 2 + 0.8
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const cell = (cz + dz) * width + cx + dx
        if ((cellX(cell) - car.x) ** 2 + (cellZ(cell) - car.z) ** 2 < radius ** 2) {
          unavailable.add(cell)
        }
      }
    }
  }
  return unavailable
}

function nearestCell({ x, z }, unavailable) {
  const cx = Math.round((x + LIMIT) / spacing)
  const cz = Math.round((z - MIN_Z) / spacing)
  const wet = isWater(x, z)
  let best = -1,
    dist = Infinity
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      const cell = (cz + dz) * width + cx + dx
      const value = cellCost(cell)
      if (value === blocked || unavailable.has(cell) || (!wet && value === waterCost)) continue
      const d = (x - cellX(cell)) ** 2 + (z - cellZ(cell)) ** 2
      if (d < dist) {
        dist = d
        best = cell
      }
    }
  }
  return best
}

// Searches run synchronously. Reuse the buffers and clear only the nodes
// visited on the preceding search, not the entire campus for every patrol.
const parent = new Int32Array(count)
const distance = new Uint16Array(count).fill(65535)
const visited = []

function route(start, goal, cars) {
  const unavailable = parkingMask(cars)
  const from = nearestCell(start, unavailable),
    to = nearestCell(goal, unavailable)
  if (from < 0 || to < 0) return []
  // A* with integer priorities. Walking a road costs one per metre, so
  // Manhattan distance never overestimates the remaining four-way path.
  const tx = cellX(to),
    tz = cellZ(to)
  const estimate = (i) => Math.abs(cellX(i) - tx) + Math.abs(cellZ(i) - tz)
  const frontier = []
  for (const cell of visited) distance[cell] = 65535
  visited.length = 0
  visited.push(from)
  distance[from] = 0
  parent[from] = from
  frontier[estimate(from)] = [from]
  // Goals are local. Abandon an unreachable or very long detour rather than
  // scanning the whole campus for each patrol in a single simulation frame.
  let budget = 6000
  search: for (let score = estimate(from); score < frontier.length; score++) {
    const bucket = frontier[score]
    while (bucket?.length) {
      const i = bucket.pop()
      if (i === to) break search
      if (distance[i] + estimate(i) !== score) continue
      if (--budget === 0) return []
      for (let k = 0; k < steps.length; k++) {
        const j = i + steps[k]
        const value = cellCost(j)
        // Swimmers can reach a bank. Once ashore, stay on dry routes.
        if (value === blocked || (value === waterCost && cost[i] !== waterCost)) continue
        const next = distance[i] + value
        if (next >= distance[j] || unavailable.has(j) || !linked(i, j)) continue
        if (distance[j] === 65535) visited.push(j)
        distance[j] = next
        parent[j] = i
        const priority = next + estimate(j)
        const queue = (frontier[priority] ??= [])
        queue.push(j)
      }
    }
  }
  if (distance[to] === 65535) return []
  const path = []
  let last = 0
  for (let i = to; i !== from; i = parent[i]) {
    const direction = parent[i] - i
    if (direction !== last) path.push({ x: cellX(i), z: cellZ(i) })
    last = direction
  }
  // Don't cut across the corner of a wall when the start is off the grid.
  if (Math.hypot(start.x - cellX(from), start.z - cellZ(from)) > arrival)
    path.push({ x: cellX(from), z: cellZ(from) })
  return path
}

const locations = [...lootPoints, ...spawnPoints, ...bridges, ...islandBridges, ...boardwalks]
// Long paths around the outer road and the inlets have few supplies.
// Include real paving samples so a local destination exists on either bank.
for (const street of streets) {
  for (let s = 0; s < street.length; s += 40) {
    const p = pointAt(street, s)
    if (free(p.x, p.z, 0.8) && !isWater(p.x, p.z)) locations.push(p)
  }
}

function destinations(p, random) {
  const distance2 = (q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2
  const nearby = []
  let nearest,
    best = Infinity
  for (const q of locations) {
    const d = distance2(q)
    if (d <= 18 ** 2) continue
    if (d < best) {
      best = d
      nearest = q
    }
    if (d < 90 ** 2) nearby.push(q)
  }
  if (!nearby.length) return [nearest]
  // Pick the first destination at random. If a cove cuts it off, try
  // closer points first so the patrol can resume on the same bank.
  const [first] = nearby.splice(Math.floor(random() * nearby.length), 1)
  nearby.sort((a, b) => distance2(b) - distance2(a))
  nearby.push(first)
  return nearby
}

const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))

function visibleOpponent(p, players, occupied) {
  let best,
    range = 40
  for (const q of players) {
    if (q === p || !q.alive || q.drop || q.protection || occupied(q.id)) continue
    const dx = q.x - p.x,
      dz = q.z - p.z,
      dy = q.y + 1 - (p.y + EYE)
    const d = Math.hypot(dx, dy, dz)
    if (d > range || d < 0.01) continue
    if (d > 9 && dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw) < d * 0.15) continue
    if (trace(p.x, p.y + EYE, p.z, dx / d, dy / d, dz / d, d) < d) continue
    best = q
    range = d
  }
  return best
}

export class Patrol {
  constructor(random, cars) {
    this.random = random
    this.cars = cars
    this.path = []
    this.progressAt = this.scanAt = this.retryAt = 0
    this.speed = 0.56 + random() * 0.4
  }

  steer(p, time) {
    let next = this.path.at(-1)
    if (next && Math.hypot(next.x - p.x, next.z - p.z) < arrival) {
      this.path.pop()
      next = this.path.at(-1)
    }
    if (time >= this.progressAt) {
      if (this.lastX != null && Math.hypot(this.lastX - p.x, this.lastZ - p.z) < 0.8) this.path.length = 0
      this.lastX = p.x
      this.lastZ = p.z
      this.progressAt = time + 1.6
    }
    if (!this.path.length && time >= this.retryAt) {
      if (!this.options?.length) this.options = destinations(p, this.random)
      this.path = route(p, this.options.pop(), this.cars)
      next = this.path.at(-1)
      if (next) this.options = null
      else this.retryAt = time + 0.35
    }
    return next ? Math.atan2(next.x - p.x, p.z - next.z) : null
  }

  input(p, time, dt, players, occupied) {
    const heading = this.steer(p, time)
    if (time >= this.scanAt) {
      this.scanAt = time + 0.22 + this.random() * 0.12
      const target = visibleOpponent(p, players, occupied)
      if (target && target !== this.target) {
        this.fireAt = time + (target.bot ? 0.65 : 1.35) + this.random() * 0.8
      }
      this.target = target
      this.drift = (this.random() - 0.5) * 1.85
    }

    let aim = heading ?? p.yaw,
      pitch = 0,
      fire = false
    const q = this.target
    if (q?.alive && !q.protection && !q.drop) {
      const d = Math.hypot(q.x - p.x, q.z - p.z)
      aim = Math.atan2(q.x - p.x, p.z - q.z) + this.drift / Math.max(1, d)
      pitch = Math.atan2(q.y + 1 - p.y - EYE, d)
      if (time >= this.fireAt && Math.abs(wrap(aim - p.yaw)) < 0.1) {
        fire = true
        this.fireAt = time + 0.34 + this.random() * 0.38
      }
    }
    const yaw = wrap(p.yaw + Math.max(-dt * 4, Math.min(dt * 4, wrap(aim - p.yaw))))
    return {
      yaw,
      pitch,
      fire,
      heal: p.hp < 55,
      forward: heading == null ? 0 : Math.cos(heading - yaw) * this.speed,
      strafe: heading == null ? 0 : Math.sin(heading - yaw) * this.speed,
    }
  }
}

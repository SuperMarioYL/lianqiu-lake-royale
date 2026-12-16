// One stream per connection. A periodic keyframe also bounds recovery time if
// the client cannot request a fresh baseline (75 snapshots = 5 s at 15 Hz).
const KEYFRAME_INTERVAL = 75
const TABLES = ['players', 'cars', 'items']
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

// Only JSON data crosses this boundary. Own the baseline independently of the
// simulator, the packet handed to the transport, and previously rendered frames.
function copy(value) {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(copy)
  const next = { ...value }
  for (const key in next) if (typeof next[key] === 'object') next[key] = copy(next[key])
  return next
}

function equal(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((v, i) => equal(v, b[i]))
  }
  if (Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]))
}

// JSON omits an own field set to undefined, just like a deleted field.
function removedKeys(before, after) {
  return Object.keys(before).filter(
    (k) => before[k] !== undefined && (!Object.hasOwn(after, k) || after[k] === undefined),
  )
}

// Rows are addressed by position only while their identity and order match.
// A join, departure or reorder replaces the table, not the whole world.
function rowChanges(before, after) {
  if (before.length !== after.length) return null
  const changes = []
  for (let i = 0; i < after.length; i++) {
    const a = before[i],
      b = after[i]
    if (!record(a) || !record(b) || a.id !== b.id) return null
    const fields = Object.create(null)
    let changed = false
    for (const key of Object.keys(b)) {
      if (b[key] !== undefined && !equal(a[key], b[key])) {
        fields[key] = b[key]
        changed = true
      }
    }
    const removed = removedKeys(a, b)
    if (removed.length) changes.push([i, fields, removed])
    else if (changed) changes.push([i, fields])
  }
  return changes
}

// Loot is mostly static, but pickups splice the list and respawns append to it.
// Reuse a previous index only for an exact match. No client-side map or assumed
// correspondence between a loot ID and its array offset is needed.
function itemOrder(before, after) {
  const index = new Map(before.map((item, i) => [item.id, i]))
  return after.map((item) => {
    const i = index.get(item.id)
    return i !== undefined && equal(before[i], item) ? i : item
  })
}

export class SnapshotEncoder {
  seq = 0
  constructor({ slot = 0, capacity = 1, frame = 0 } = {}) {
    // Spread periodic refreshes across slots, even for clients arriving
    // together. Joining and explicitly resyncing always get a full frame.
    this.offset = frame + Math.floor((slot * KEYFRAME_INTERVAL) / capacity)
  }
  reset() {
    this.previous = null
  }

  encode(snapshot) {
    const seq = ++this.seq
    const packet = { type: 'state', v: 2, seq }
    const previous = this.previous
    if (!previous || (seq - 1 + this.offset) % KEYFRAME_INTERVAL === 0) {
      this.previous = copy(snapshot)
      return { ...packet, full: copy(snapshot) }
    }

    const next = { ...snapshot }
    const fields = Object.create(null)
    for (const key of Object.keys(snapshot)) {
      const a = previous[key],
        b = snapshot[key]
      const tables = Array.isArray(a) && Array.isArray(b)
      if ((key === 'players' || key === 'cars') && tables) {
        const changes = rowChanges(a, b)
        if (changes !== null) {
          if (changes.length) packet[key] = changes
          next[key] = changes.length ? copy(b) : a
          continue
        }
      }
      // Events belong to one send. Every other metadata field, including
      // records, personal bests and squad pings, is reused until it changes.
      if (key !== 'events' && equal(a, b)) {
        next[key] = a
        continue
      }
      if (key === 'items' && tables && a.every(record) && b.every(record)) {
        packet.items = itemOrder(a, b)
      } else {
        fields[key] = b
      }
      next[key] = copy(b)
    }
    const removed = removedKeys(previous, snapshot)
    if (removed.length) packet.removed = removed
    this.previous = next
    return copy({ ...packet, base: seq - 1, fields })
  }
}

export class SnapshotDecoder {
  seq = 0
  reset() {
    this.seq = 0
    this.previous = null
  }

  decode(packet) {
    if (
      packet?.type !== 'state' ||
      packet.v !== 2 ||
      !Number.isSafeInteger(packet.seq) ||
      packet.seq <= this.seq
    )
      return null
    let next
    if (record(packet.full)) {
      next = copy(packet.full)
    } else {
      const prev = this.previous
      if (!prev || packet.base !== this.seq || packet.seq !== this.seq + 1 || !record(packet.fields))
        return null
      if (packet.removed !== undefined && !Array.isArray(packet.removed)) return null
      next = { ...prev, ...copy(packet.fields) }
      for (const key of packet.removed ?? []) delete next[key]
      for (const key of TABLES) {
        const changes = packet[key]
        if (changes === undefined) continue
        if (!Array.isArray(changes) || !Array.isArray(prev[key])) return null
        if (key === 'items') {
          next.items = []
          for (const ref of changes) {
            if (record(ref)) next.items.push(copy(ref))
            else if (Number.isInteger(ref) && prev.items[ref]) next.items.push(prev.items[ref])
            else return null
          }
        } else {
          const rows = prev[key].slice()
          next[key] = rows
          for (const patch of changes) {
            if (!Array.isArray(patch)) return null
            const [i, values, removed = []] = patch
            if (!Number.isInteger(i) || !record(rows[i]) || !record(values) || !Array.isArray(removed))
              return null
            rows[i] = { ...rows[i], ...copy(values) }
            for (const field of removed) delete rows[i][field]
          }
        }
      }
    }
    this.previous = next
    this.seq = packet.seq
    return { ...copy(next), type: 'state' }
  }
}

import { sameSquad } from './challenges.js'
import { supplySpec } from './supplies.js'

// Map symbols are in CSS pixels. The map is north-up and does not rotate
// under the player, so an off-map signal can follow its true bearing.
const ink = '#10232e'
const squadColor = '#66ffc1'
const pingColor = '#65dcff'
const raceColor = '#ff8cde'
const cargoColor = '#ffca56'
export const markColor = '#ff8a43'
const tau = Math.PI * 2

function circle(c, x, y, r, fill, border = ink, width = 1.8) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = fill
  c.fill()
  c.lineWidth = width
  c.strokeStyle = border
  c.stroke()
}

function text(c, s, x, y, size, color) {
  c.fillStyle = color
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = 'bold ' + size + 'px "PingFang SC","Microsoft YaHei",sans-serif'
  c.fillText(s, x, y + 0.4)
}

function flag(c, x, y, r) {
  // A dark roundel keeps the checkered flag distinct from pink gate numbers.
  circle(c, x, y, r, ink, raceColor, 1.6)
  const d = r * 0.32
  c.fillStyle = '#fff4f9'
  c.fillRect(x - d * 2.1, y - d * 1.85, d * 0.6, d * 4.05)
  for (let i = 0; i < 4; i++) {
    for (let j = i % 2; j < 3; j += 2) c.fillRect(x + (i - 1.5) * d, y + (j - 1.85) * d, d, d)
  }
}

// Use the same silhouette on the ground and in a delivery. Filled shapes
// stay legible at minimap scale, including when tier colours look alike.
export function drawKit(c, x, y, r, { rank, color }) {
  c.fillStyle = ink
  if (rank === 1) {
    // Single device with a status light at the right.
    c.fillRect(x - r, y - 0.62 * r, 2 * r, 1.24 * r)
    c.fillStyle = color
    c.fillRect(x - 0.8 * r, y - 0.4 * r, 1.6 * r, 0.8 * r)
    c.fillStyle = ink
    c.fillRect(x + 0.26 * r, y - 0.17 * r, 0.34 * r, 0.34 * r)
  } else if (rank === 2) {
    // Chip contacts and a punched-out up arrow.
    c.fillRect(x - 0.87 * r, y - r, 1.74 * r, 2 * r)
    c.fillRect(x - r, y - 0.64 * r, 2 * r, 0.38 * r)
    c.fillRect(x - r, y + 0.26 * r, 2 * r, 0.38 * r)
    c.fillStyle = color
    c.fillRect(x - 0.7 * r, y - 0.81 * r, 1.4 * r, 1.62 * r)
    c.beginPath()
    c.moveTo(x, y - 0.64 * r)
    c.lineTo(x + 0.58 * r, y + 0.06 * r)
    c.lineTo(x + 0.22 * r, y + 0.06 * r)
    c.lineTo(x + 0.22 * r, y + 0.56 * r)
    c.lineTo(x - 0.22 * r, y + 0.56 * r)
    c.lineTo(x - 0.22 * r, y + 0.06 * r)
    c.lineTo(x - 0.58 * r, y + 0.06 * r)
    c.closePath()
    c.fillStyle = ink
    c.fill()
  } else {
    // Three individual storage bays.
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
    c.fillStyle = color
    for (let i = -1; i <= 1; i++) c.fillRect(x - 0.82 * r, y + (0.58 * i - 0.18) * r, 1.64 * r, 0.36 * r)
  }
}

function cargo(c, x, y, r, airborne, spec) {
  c.save()
  c.translate(x, y)
  c.scale(r / 10, r / 10)
  if (airborne) {
    c.beginPath()
    c.moveTo(-3, 3)
    c.lineTo(-8, -2)
    c.arc(0, -2, 8, Math.PI, tau)
    c.lineTo(3, 3)
    c.strokeStyle = ink
    c.lineWidth = 2.6
    c.stroke()
    c.beginPath()
    c.arc(0, -2, 8, Math.PI, tau)
    c.closePath()
    c.fillStyle = '#fff7c5'
    c.fill()
    c.stroke()
    c.fillStyle = spec?.color ?? cargoColor
    c.fillRect(-1.6, -9.3, 3.2, 6.2)
    c.translate(0, 4)
    c.scale(spec ? 0.8 : 0.7, spec ? 0.7 : 0.68)
  }
  if (spec) {
    // The white corner brackets remain after landing, separating a
    // delivery from nearby ground supplies without needing another label.
    c.fillStyle = ink
    c.fillRect(-10, -10, 20, 20)
    c.beginPath()
    for (const dx of [-1, 1])
      for (const dy of [-1, 1]) {
        c.moveTo(dx * 4.6, dy * 8.6)
        c.lineTo(dx * 8.6, dy * 8.6)
        c.lineTo(dx * 8.6, dy * 4.6)
      }
    c.lineWidth = 1.75
    c.strokeStyle = '#ffffff'
    c.stroke()
    drawKit(c, 0, 0, 7.6, spec)
    c.restore()
    return
  }
  // Legacy snapshots only provided an ungraded gold crate.
  // Three faces, one band across the lid and down the near side.
  c.beginPath()
  c.moveTo(0, -8)
  c.lineTo(8, -4)
  c.lineTo(8, 4)
  c.lineTo(0, 8)
  c.lineTo(-8, 4)
  c.lineTo(-8, -4)
  c.closePath()
  c.fillStyle = cargoColor
  c.fill()
  c.strokeStyle = ink
  c.lineWidth = 3.5
  c.stroke()
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(8, -4)
  c.lineTo(8, 4)
  c.lineTo(0, 8)
  c.fillStyle = '#c57922'
  c.fill()
  c.beginPath()
  c.moveTo(0, 0)
  c.lineTo(-8, -4)
  c.lineTo(0, -8)
  c.lineTo(8, -4)
  c.closePath()
  c.fillStyle = '#fff3ad'
  c.fill()
  c.lineWidth = 1.1
  c.stroke()
  c.beginPath()
  c.moveTo(4, -6)
  c.lineTo(-4, -2)
  c.lineTo(-4, 6)
  c.lineWidth = 2.5
  c.stroke()
  c.restore()
}

// The server supplies ordered gates. Only the unfinished section belongs
// under the place names, vehicles and player markers.
export function drawCourse(c, p, unit, anchor, gates, next) {
  if (!gates[next]) return
  c.save()
  c.beginPath()
  c.moveTo(p.left(anchor.z), p.top(anchor.x))
  for (let i = next; i < gates.length; i++) c.lineTo(p.left(gates[i].z), p.top(gates[i].x))
  c.lineWidth = 4.4 * unit
  c.strokeStyle = '#111328a1'
  c.stroke()
  c.lineWidth = 2.2 * unit
  c.strokeStyle = raceColor
  c.setLineDash([6 * unit, 3 * unit])
  c.stroke()
  c.setLineDash([])
  for (let i = next + 1; i < gates.length; i++)
    circle(c, p.left(gates[i].z), p.top(gates[i].x), 2.4 * unit, raceColor, ink, 1)
  c.restore()
}

const offsets = [[0, 0]]
const nearSlots = 12
for (const radius of [1, 1.45, 2, 2.5, 3, 3.5, 4, 4.5, 5]) {
  const count = radius === 1 ? nearSlots : 2 * nearSlots
  for (let i = 0; i < count; i++) {
    const a = (i * tau) / count
    offsets.push([Math.sin(a) * radius, -Math.cos(a) * radius])
  }
}
const rimSlots = [0, 1, -1, 2, -2]

function squadSignals(me, snapshot, waypoint) {
  const team = (snapshot.players || []).filter((m) => m.id !== me.id && sameSquad(me, m) && !m.away)
  const initial = (m) => Array.from(m.name?.trim() || '')[0]
  const members = team.map((mate, i) => {
    const ch = initial(mate)
    const tag =
      ch && !team.some((other) => other !== mate && initial(other) === ch)
        ? ch
        : String(1 + (mate.index ?? i))
    return { point: mate, tag }
  })
  for (const ping of snapshot.pings || []) {
    if (!(ping.until > snapshot.time)) continue
    const mine = ping.id === me.id
    // The server rounds shared coordinates to tenths of a metre. A nearby
    // personal pin already represents it. A separate rally ping stays visible.
    if (mine && waypoint && Math.hypot(ping.x - waypoint.x, ping.z - waypoint.z) < 0.1) continue
    const tag = mine ? '我' : members.find((signal) => signal.point.id === ping.id)?.tag
    if (tag) members.push({ point: ping, tag, ping: true })
  }
  const distance = ({ point }) => (point.x - me.x) ** 2 + (point.z - me.z) ** 2
  return members.sort((a, b) => distance(a) - distance(b))
}

// Reserve high-priority shapes first. An offset label keeps a short leader
// to its actual point. We never move the player's arrow or a parked car.
export function drawSignals(
  c,
  { p, w, h, unit, expanded, me, snapshot, waypoint, courses, course, blocked, drops, airborneDrops },
) {
  const targets = []
  // Place all leaders below all symbols, including an earlier, higher-priority
  // label that another line may cross at the edge of a small screen.
  const symbols = []
  const free = (x, y, a, b = a) =>
    x >= a &&
    y >= b &&
    x <= w - a &&
    y <= h - b &&
    !blocked.some((rect) =>
      rect.r && a === b
        ? (x - rect.x) ** 2 + (y - rect.y) ** 2 < (a + rect.r) ** 2
        : overlapsLabel(x, y, a, b, rect),
    )

  function place(
    point,
    r,
    color,
    { edge = false, stops = expanded ? offsets.length : nearSlots + 1, padding = 1 } = {},
  ) {
    const u = p.left(point.z),
      v = p.top(point.x)
    const dx = u - w / 2,
      dy = v - h / 2
    const d = Math.hypot(dx, dy)
    const limit = Math.min(w, h) / 2 - r - 4
    if (expanded ? u < 0 || u > w || v < 0 || v > h : !edge && d > limit) return
    const clipped = !expanded && d > limit
    // Along the round mini-map edge prefer the nearest open arc, with the
    // lead ending at the exact bearing even if another pin is in the way.
    const rim = !expanded && edge
    const bearing = rim ? Math.atan2(dy, dx) : 0
    const angle = rim ? 2 * Math.asin(Math.min(1, (r + 3) / limit)) : 0
    const step = 2 * r + 4
    const local = clipped ? 0 : stops
    const count = local + (rim ? rimSlots.length : 0)
    for (let i = 0; i < count; i++) {
      const onRim = i >= local
      const theta = onRim ? bearing + rimSlots[i - local] * angle : 0
      const x = onRim ? w / 2 + Math.cos(theta) * limit : u + offsets[i][0] * step
      const y = onRim ? h / 2 + Math.sin(theta) * limit : v + offsets[i][1] * step
      if (!expanded && Math.hypot(x - w / 2, y - h / 2) > limit + 0.01) continue
      if (!free(x, y, r + padding)) continue
      blocked.push({ x, y, r: r + 1 })
      if (i || clipped) {
        const tipX = clipped ? w / 2 + (dx * (limit + r + 3)) / d : u
        const tipY = clipped ? h / 2 + (dy * (limit + r + 3)) / d : v
        c.beginPath()
        c.moveTo(tipX, tipY)
        c.lineTo(x, y)
        c.lineWidth = 3.5
        c.strokeStyle = ink
        c.stroke()
        c.lineWidth = 1.7
        c.strokeStyle = color
        c.stroke()
      }
      return { x, y }
    }
    // A crowded minimap still shows the original bearing at its rim. The
    // full map has room for the individual initials and world positions.
    if (clipped) {
      const scale = (Math.min(w, h) / 2 - 3) / d
      circle(c, w / 2 + dx * scale, h / 2 + dy * scale, 2.2, color, ink, 1)
    }
  }

  const r = Math.max(7, 9 * unit)
  const gates = course?.gates
  const next = me.race?.next
  c.save()
  if (!me.race) {
    const size = expanded ? Math.min(r, w / 54) : r
    for (const entry of courses) {
      const gate = entry.gates[0]
      if (!gate) continue
      const pos = place(gate, size, raceColor)
      if (!pos) continue
      symbols.push(() => flag(c, pos.x, pos.y, size))
      if (expanded) targets.push({ ...pos, gate, id: entry.id, name: entry.name })
    }
  } else if (gates?.[next]) {
    const pos = place(gates[next], r + 1, raceColor, { edge: true })
    if (pos) {
      symbols.push(() => {
        circle(c, pos.x, pos.y, r + 1, raceColor)
        circle(c, pos.x, pos.y, r - 1, raceColor, 'white', 1.2)
        text(c, String(next + 1), pos.x, pos.y, Math.max(10, 12 * unit), ink)
      })
    }
  }

  if (me.squad) {
    const size = Math.max(9, 11 * unit)
    const radius = expanded ? r : Math.max(6, 8 * unit)
    for (const { point, tag, ping } of squadSignals(me, snapshot, waypoint)) {
      const following = !ping && waypoint?.ally === point.id
      const pos = following
        ? blocked.find((b) => b.ally === point.id)
        : place(point, radius, ping ? pingColor : squadColor, { edge: true })
      if (!pos) continue
      const { x, y } = pos
      symbols.push(() => {
        if (!ping) {
          circle(c, x, y, following ? Math.min(radius, pos.r - 1.7) : radius, squadColor)
          text(c, tag, x, y, size, ink)
          return
        }
        c.beginPath()
        c.moveTo(x, y + radius + 2)
        c.arc(x, y - 1, radius - 1, Math.PI * 0.8, Math.PI * 2.2)
        c.closePath()
        c.fillStyle = pingColor
        c.fill()
        c.lineWidth = 1.8
        c.strokeStyle = ink
        c.stroke()
        text(c, tag, x, y - 1, size, ink)
      })
    }
  }

  // Keep the race target and squad readable. Only a selected supply
  // needs an off-screen indicator on the minimap, via its navigation ring.
  for (const drop of drops) {
    const spec = drop.tier == null ? null : supplySpec(drop.tier)
    const color = spec?.color ?? cargoColor
    const selected = waypoint?.dropId === drop.id
    const pinned = selected && !expanded
    const base = expanded ? Math.min(10 * unit, w / 47) : 10 * unit
    let size = spec ? Math.max(4.1, base * spec.scale) : Math.max(7, 10 * unit)
    let pos = pinned
      ? blocked.find((b) => b.dropId === drop.id)
      : place(drop, size, color, { stops: expanded && spec ? 3 * nearSlots + 1 : nearSlots + 1, padding: 0 })
    if (!pos && expanded) {
      // Even the compact storage symbol stays larger than a regular chip.
      size = spec ? Math.max(4, base * spec.scale * 0.82) : Math.min(5.5, w / 55)
      pos = place(drop, size, color, { padding: 0 })
    }
    if (!pos) continue
    const { x, y } = pos
    const outer = pinned ? pos.r : size
    symbols.push(() => {
      if (selected && spec) {
        c.fillStyle = markColor
        c.fillRect(x - outer - 1, y - outer - 1, outer * 2 + 2, outer * 2 + 2)
      } else if (selected && expanded) circle(c, x, y, outer, ink, markColor, 2)
      cargo(c, x, y, selected ? outer - 1 : outer, airborneDrops, spec)
    })
    if (expanded) targets.push({ x, y, drop, radius: size, name: spec?.name, color })
  }

  // Densely spaced future gates reveal their numbers as the player zooms
  // in. The next gate is always drawn first and gets the brightest halo.
  if (gates?.[next]) {
    const radius = Math.max(5.5, 7 * unit)
    for (let i = next + 1; i < gates.length; i++) {
      const pos = place(gates[i], radius, raceColor, { stops: expanded ? nearSlots + 1 : 1 })
      if (!pos) continue
      const { x, y } = pos
      symbols.push(() => {
        circle(c, x, y, radius, ink, raceColor, 1.3)
        text(c, String(i + 1), x, y, Math.max(9, 10 * unit), raceColor)
      })
    }
  }
  for (const paint of symbols) paint()
  if (expanded && p.scale >= 0.6) {
    for (const target of targets) {
      if (!target.name) continue
      const a = target.name.length * 5.5 + 5
      for (const side of [-1, 1]) {
        const x = target.x,
          y = target.y + ((target.radius ?? r) + 10) * side
        if (!free(x, y, a, 8)) continue
        target.label = { x, y, a, b: 8 }
        blocked.push(target.label)
        c.fillStyle = '#101e2dea'
        c.fillRect(x - a, y - 8, a * 2, 16)
        text(c, target.name, x, y, 11, target.color ?? raceColor)
        break
      }
    }
  }
  c.restore()
  return targets
}

export function overlapsLabel(x, y, a, b, rect) {
  return Math.abs(x - rect.x) < a + (rect.r ?? rect.a) && Math.abs(y - rect.y) < b + (rect.r ?? rect.b)
}

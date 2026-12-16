import { LIMIT, MIN_Z, MAX_Z, buildings, obstacles, places, lootPoints, inside } from './world.js'
import { apronWidth, moonAprons } from './viaduct.js'
import { deckBounds, bridges, bridgeZ, islandBanks, islandBridges, boardwalks, roadBridges } from './lake.js'
import { squareCentre, squareHalf } from './forecourt.js'
import { lawnBand, lawnWidth, slopeBand, slopeWidth } from './east-site.js'
import { arcadeOutline } from './arcade-site.js'
import { isletSites } from './islet-site.js'
import { cascadeSites } from './cascade-site.js'
import { campusEdge, lagoons } from './districts.js'
import { streets, track, tramAt, stations, pointAt, ringRoad } from './paths.js'
import { isMotorcycle, vehicleSpec } from './fleet.js'
import { altitude, carrierAt, FERRY_PERIOD } from './airborne.js'
import { drawCourse, drawSignals, overlapsLabel, markColor, drawKit } from './map-social.js'
import { DROP_LAND } from './challenges.js'
import { supplySpec } from './supplies.js'

const ink = '#112128'
const playerColor = '#ffd45d'
const tau = Math.PI * 2
const flightColor = '#8dfbf3'
const radius = 60
const span = MAX_Z - MIN_Z,
  depth = 2 * LIMIT
const clamp = (a, min, max) => Math.max(min, Math.min(max, a))
const parked = (car) => car.driver == null && !car.passengers?.length
const samePoint = (a, b) => a.x === b.x && a.z === b.z
// The closest pair of ground pickups are 16 m apart. Compact the symbols
// on the first visible zoom level and let them grow on detail views.
const kitRadius = (scale, unit) => Math.max(4, Math.min(6.6 * unit, 7.2 * scale))

function nameDelivery(pin, drop) {
  pin.dropId = drop.id
  if (drop.tier == null) pin.name = '巡回补给'
  else {
    pin.tier = drop.tier
    pin.name = supplySpec(drop.tier).name
  }
}

// Pick stable label positions clear of pickup and parking icons. Moving a car
// or collecting a pickup should not make the district names jump around.
function placeLabels(scale, unit, me, cars, flightRoute, starts) {
  const kit = scale < 0.55 ? 3 * unit : kitRadius(scale, unit) * supplySpec('storage').scale
  const offsets = []
  for (let x = -24; x <= 24; x += 4) for (let z = -24; z <= 24; z += 4) offsets.push([x, z])
  offsets.sort(([x, z], [u, v]) => x * x + z * z - u * u - v * v)
  const labels = []
  for (const [x, z, title] of places) {
    // Keep the A–H markers legible beside vehicle icons on phone overviews.
    // Zooming in restores full names and the smaller crossing labels.
    const name = scale * span < 350 && /^[A-H] /.test(title) ? title[0] : title
    const crossing = name.includes('桥') || name.endsWith('站')
    if (crossing && scale * span < 470) continue
    const lake = name === '练秋湖' || name === '水镇湾'
    const font = Math.max(10, (lake ? 16 : crossing ? 12 : 14) * unit)
    const color = crossing ? '#ffecbb' : lake ? '#ccffff' : '#ffffff'
    const characters = name.replace(/^[A-H] /, 'A').length
    const halfW = (font * characters) / 2 + 2,
      halfH = font / 2 + 2
    let best,
      penalty = Infinity
    for (const [a, b] of offsets) {
      // Offsets are sorted by distance. All collision costs are positive.
      let cost = Math.hypot(a, b)
      if (cost >= penalty) break
      const px = x + a / scale,
        pz = z + b / scale
      const bottom = (LIMIT - px) * scale,
        right = (pz - MIN_Z) * scale
      if ((LIMIT - Math.abs(px)) * scale < halfH || right < halfW || (MAX_Z - pz) * scale < halfW) continue
      if (bottom < halfH + 40 && right < halfW + 72) continue
      if ((px + LIMIT) * scale < halfH + 18 && Math.abs(right - (span * scale) / 2) < halfW + 7) continue
      const near = (p, w, h) =>
        Math.abs(p.z - pz) * scale < halfW + w && Math.abs(p.x - px) * scale < halfH + h
      if (labels.some((p) => near(p, p.halfW, p.halfH))) continue
      if (near(me, 8 * unit, 10 * unit)) cost += 120
      if (crossing && Math.abs(b) < 8) cost += 15
      if (cars.some((p) => parked(p) && near(p, 8 * unit, 7 * unit))) cost += 80
      if (cost >= penalty) continue
      if (starts.some((p) => near(p, 10 * unit, 10 * unit))) cost += 65
      if (flightRoute?.some((p) => near(p, 7 * unit, 7 * unit))) cost += 55
      if (cost >= penalty) continue
      if (lootPoints.some((p) => near(p, kit, kit))) cost += 20
      if (cost < penalty) {
        best = { x: px, z: pz, name, font, color, halfW, halfH }
        penalty = cost
      }
      if (!cost) break
    }
    if (best) labels.push(best)
  }
  return labels
}

function disk(ctx, x, y, r, color) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, tau)
  ctx.fill()
}

function line(ctx, x, z, toX, toZ, width, color) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(x, z)
  ctx.lineTo(toX, toZ)
  ctx.stroke()
}

// East is -Z, south is +X. Bake the north-up rotation into the static layer so
// roads, landmarks and banks can still be drawn in world coordinates.
function survey() {
  const atlas = document.createElement('canvas')
  const resolution = 1.5
  atlas.width = span * resolution
  atlas.height = depth * resolution
  const c = atlas.getContext('2d')
  c.setTransform(0, resolution, -resolution, 0, MAX_Z * resolution, LIMIT * resolution)
  const fill = (x, z, w, d, color) => {
    c.fillStyle = color
    c.fillRect(x - w / 2, z - d / 2, w, d)
  }
  const land = c.createLinearGradient(-LIMIT, MAX_Z, LIMIT, MIN_Z)
  land.addColorStop(0, '#485c3e')
  land.addColorStop(0.5, '#8c935f')
  land.addColorStop(1, '#3d6054')
  const path = (points, closed = false) => {
    points.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)))
    if (closed) c.closePath()
  }
  const stroke = (points, width, color, closed = false) => {
    c.beginPath()
    path(points, closed)
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
  c.fillStyle = '#152d35'
  c.fillRect(-LIMIT, MIN_Z, depth, span)
  c.beginPath()
  path(campusEdge, true)
  c.fillStyle = land
  c.fill()
  c.save()
  c.clip()
  c.lineJoin = 'round'
  c.lineCap = 'round'
  for (const b of buildings) stroke(b.ring, 9, '#cabda588', true)
  for (const margin of [3, 0])
    for (const route of streets) {
      const road = route.kind === 'drive' || route.kind === 'boulevard'
      stroke(route.points, route.width + margin, margin ? '#bba98e' : road ? '#52616a' : '#d8cbae')
      if (!margin && road) {
        c.setLineDash([4, 4])
        stroke(route.points, 0.6, '#dcc48f')
        c.setLineDash([])
      }
    }
  const water = c.createLinearGradient(-220, -700, 250, 420)
  water.addColorStop(0, '#2a7879')
  water.addColorStop(0.5, '#125778')
  water.addColorStop(1, '#21778c')
  stroke(squareCentre, squareHalf * 2, '#e5d9bb')
  for (const { ring, h } of isletSites) {
    c.beginPath()
    path(ring, true)
    c.fillStyle = h > 10 ? '#cc8662' : h < 1 ? '#50969a' : '#faf1c7'
    c.strokeStyle = '#655039'
    c.lineWidth = 0.8
    c.fill()
    c.stroke()
  }
  for (const { ring, h } of cascadeSites) {
    c.beginPath()
    path(ring, true)
    c.fillStyle = h > 0.3 ? '#ada588' : '#216f80'
    c.fill()
  }
  for (const lake of lagoons) {
    c.beginPath()
    for (const ring of lake) path(ring, true)
    c.lineWidth = 9
    c.strokeStyle = '#c3bda3'
    c.stroke()
    c.lineWidth = 3
    c.strokeStyle = '#518689'
    c.stroke()
    c.fillStyle = water
    c.fill('evenodd')
  }
  c.beginPath()
  path(
    [...islandBanks.map((b) => [b.left, b.z]), ...islandBanks.toReversed().map((b) => [b.right, b.z])],
    true,
  )
  c.lineWidth = 3
  c.strokeStyle = '#c6b085'
  c.stroke()
  c.fillStyle = '#9c9063'
  c.fill()
  for (const { x, z, w, d } of [...islandBridges, ...boardwalks]) fill(x, z, w, d, '#ddb97e')
  for (const { from, to, halfWidth } of roadBridges) {
    const points = []
    for (let s = from; s <= to; s++) {
      const { x, z } = pointAt(ringRoad, s)
      points.push([x, z])
    }
    stroke(points, 2 * halfWidth, '#dfdac8')
    stroke(points, ringRoad.width, '#52616a')
  }
  for (const apron of moonAprons) stroke(apron, apronWidth, '#d8cbae')
  for (const b of bridges) {
    const { from, to } = deckBounds(b)
    const points = Array.from({ length: to - from + 1 }, (_, i) => {
      const x = from + i
      return [x, bridgeZ(b, x)]
    })
    stroke(points, b.d, '#f9e6bf')
    stroke(points, b.d - 3, '#869699')
  }
  // Draw the translucent station cover below the route and its stop.
  c.beginPath()
  path(arcadeOutline, true)
  c.fillStyle = '#c0c7b294'
  c.fill()
  stroke(arcadeOutline, 0.82, '#392c1899', true)
  stroke(track.points, 5, '#4a352b', true)
  stroke(track.points, 2.8, '#d87b4b', true)
  c.setLineDash([4, 6])
  stroke(track.points, 1.45, '#ffe8b3', true)
  c.setLineDash([])
  for (const st of stations) {
    disk(c, st.x, st.z, 5.4, ink)
    disk(c, st.x, st.z, 3.5, '#ffe9a6')
  }
  for (const { x, z, w, d, h, kind } of obstacles) {
    if (kind === 'tree') {
      const size = 2.6 + 0.6 * Math.sin(x + z)
      disk(c, x + 1, z + 1, size + 0.5, '#25372c77')
      disk(c, x, z, size, '#3a5341')
      disk(c, x - 0.6, z - 0.5, size * 0.77, x % 3 === 0 ? '#aa8952' : '#687f45')
    } else if (kind === 'arcadePier') {
      fill(x, z, w, d, '#534738')
    } else if (kind === 'train') {
      fill(x, z, w + 5, d + 5, '#c8b996')
      fill(x, z, w + 5, d + 1, '#3b4645')
    } else if (
      kind !== 'islet' &&
      kind !== 'pond' &&
      kind !== 'lamp' &&
      kind !== 'building' &&
      kind !== 'railing' &&
      kind !== 'pillar'
    ) {
      fill(x + h * 0.35, z + h * 0.25, w, d, '#293a37a0')
      fill(x, z, w, d, kind === 'hedge' ? '#374d39' : '#b9b098')
    }
  }

  const roofs = {
    tower: '#ffe0ad',
    spire: '#eddbb5',
    fold: '#86898c',
    brick: '#cf9c74',
    classic: '#decca6',
    glass: '#a8c2c1',
    lodge: '#af8b6f',
    a9: '#f7df90',
    summit: '#e6ccb0',
    arcade: '#d1b997',
    teahouse: '#8c6354',
    canal: '#736458',
    parkHall: '#bdbeb9',
    gardenroof: '#7d995b',
  }
  for (const b of buildings) {
    const { x, z, w, d, h, style } = b
    const roof =
      roofs[style] ||
      ({
        modern: '#85a9b2',
        ochre: '#c39056',
        terrace: '#bea789',
        cloister: '#915943',
        ivory: '#ead7b4',
        shell: '#eff5f8',
      }[style] ??
        '#c49878')
    c.save()
    c.translate(Math.min(8, 0.14 * h), Math.min(5, 0.08 * h))
    c.beginPath()
    path(b.ring, true)
    c.fillStyle = '#101c3699'
    c.fill()
    c.restore()
    c.beginPath()
    path(b.ring, true)
    c.fillStyle = roof
    c.lineWidth = 2.6
    c.strokeStyle = '#293139'
    c.stroke()
    c.fill()
    c.save()
    c.clip()
    c.lineWidth = 5
    c.strokeStyle = '#eee5db7d'
    c.stroke()
    c.lineWidth = 1.2
    c.strokeStyle = '#354349'
    c.stroke()
    if (style === 'gardenroof') {
      stroke(lawnBand, lawnWidth, '#315b71')
    } else if (!b.custom) {
      c.setLineDash([5, 2])
      c.lineWidth = 2.5
      c.strokeStyle = '#4953548b'
      for (let u = -d / 2 + 6; u < d / 2 - 4; u += 11)
        line(c, x - w / 2 + 4, z + u, x + w / 2 - 3, z + u, 2, '#464d5688')
    } else if (style === 'pearl' || style === 'shell') {
      c.translate(x, z)
      c.rotate(-b.yaw)
      c.beginPath()
      c.ellipse(3, 2, w / 3, d / 4, 0, 0, tau)
      c.fillStyle = '#537688'
      c.fill()
    } else fill(x, z, w * 0.55, d * 0.61, '#354b5788')
    c.restore()
  }
  stroke(slopeBand, slopeWidth, '#315b71')
  c.restore()
  // Faint drafting grid, with a stronger stroke along the playable boundary.
  for (let z = MAX_Z - 56; z > MIN_Z; z -= 56) line(c, -LIMIT, z, LIMIT, z, 0.35, '#eeffff40')
  for (let x = -168; x < LIMIT; x += 56) line(c, x, MIN_Z, x, MAX_Z, 0.35, '#eeffff40')
  c.lineWidth = 1.2
  c.strokeStyle = '#e9ce97'
  stroke(campusEdge, 1.4, '#ead5a4', true)
  return atlas
}

function label(ctx, text, x, y, size, color = '#fffff0') {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold ' + size + 'px "PingFang SC","Microsoft YaHei",sans-serif'
  ctx.lineWidth = Math.max(2, size * 0.25)
  ctx.strokeStyle = '#0d1924de'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}

function carIcon(ctx, x, z, s) {
  ctx.save()
  ctx.translate(x, z)
  ctx.scale(s, s)
  ctx.lineJoin = 'round'
  ctx.lineWidth = 2.8
  ctx.strokeStyle = ink
  ctx.fillStyle = 'white'
  ctx.beginPath()
  ctx.moveTo(-7, 3)
  for (const [px, pz] of [
    [-7, -1],
    [-5, -5],
    [5, -5],
    [7, -1],
    [7, 3],
    [6, 3],
    [6, 5],
    [4, 5],
    [4, 3],
    [-4, 3],
    [-4, 5],
    [-6, 5],
    [-6, 3],
  ])
    ctx.lineTo(px, pz)
  ctx.closePath()
  ctx.stroke()
  ctx.fill()
  ctx.fillStyle = ink
  ctx.fillRect(-4, -3.5, 8, 2.5)
  disk(ctx, -5, 1, 1, ink)
  disk(ctx, 5, 1, 1, ink)
  ctx.restore()
}

function motorcycleIcon(c, x, y, scale) {
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  for (const side of [-5.7, 5.7]) {
    disk(c, side, 2.2, 4.7, ink)
    disk(c, side, 2.2, 3.25, 'white')
    disk(c, side, 2.2, 1.7, ink)
  }
  c.beginPath()
  c.moveTo(-7, -2.4)
  c.lineTo(-1, -1.6)
  c.lineTo(3, -4.1)
  c.lineTo(5.7, 2.2)
  c.moveTo(2, -6)
  c.lineTo(3, -4)
  c.lineTo(-0.6, 2.2)
  c.lineTo(-5.7, 2.2)
  c.lineTo(-3.6, -1.8)
  c.lineWidth = 4
  c.strokeStyle = ink
  c.stroke()
  c.lineWidth = 1.8
  c.strokeStyle = 'white'
  c.stroke()
  c.restore()
}

function tramIcon(ctx, x, z, scale, yaw) {
  ctx.save()
  ctx.translate(x, z)
  ctx.rotate(yaw)
  ctx.scale(scale, scale)
  for (const start of [-11.8, 0.5]) {
    ctx.fillStyle = ink
    ctx.fillRect(start - 0.65, -3, 12.6, 6)
    ctx.fillStyle = '#dd442c'
    ctx.fillRect(start, -2.3, 11.3, 4.6)
    ctx.fillStyle = '#ffe8b7'
    ctx.fillRect(start + 1, -1.1, 9.3, 2.2)
    ctx.fillStyle = '#924339'
    ctx.fillRect(start + 5, -1.1, 1.3, 2.2)
  }
  ctx.restore()
}

function person(ctx, x, z, me, size) {
  const yaw = me.yaw + Math.PI / 2
  ctx.save()
  ctx.translate(x, z)
  ctx.rotate(yaw)
  ctx.scale(size, size)
  const cone = ctx.createLinearGradient(0, -34, 0, 0)
  cone.addColorStop(0, '#ffc94000')
  cone.addColorStop(1, '#ffd05ebb')
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.arc(0, 0, 34, -2.18, -0.96)
  ctx.fillStyle = cone
  ctx.fill()
  // During a side-slip the viewing cone can point in a different
  // direction than the actual descent. The cyan arc follows the latter.
  if (me.flight && Math.hypot(me.airVX, me.airVZ) > 0.5) {
    const course = Math.atan2(me.airVX, -me.airVZ) - me.yaw - Math.PI / 2
    ctx.beginPath()
    ctx.arc(0, 0, 14, course - 0.66, course + 0.66)
    ctx.lineWidth = 4
    ctx.strokeStyle = ink
    ctx.stroke()
    ctx.lineWidth = 2
    ctx.strokeStyle = flightColor
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(0, -11)
  ctx.lineTo(7, 7)
  ctx.lineTo(0, 4)
  ctx.lineTo(-7, 7)
  ctx.closePath()
  ctx.strokeStyle = ink
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.fillStyle = playerColor
  ctx.fill()
  ctx.restore()
}

// The silhouette points right at yaw 0, the same as the forward vector
// projected from game space (sin(yaw), -cos(yaw)) to this north-up map.
function aircraft(c, p, plane, unit, aboard) {
  c.save()
  c.translate(p.left(plane.z), p.top(plane.x))
  c.rotate(plane.yaw)
  const size = unit * (aboard ? 1.22 : 0.81)
  c.scale(size, size)
  c.beginPath()
  for (const side of [-1, 1]) {
    c.moveTo(13, 0)
    c.lineTo(9, side * 2.1)
    c.lineTo(4, side * 2.1)
    c.lineTo(-0.5, side * 11.8)
    c.lineTo(-3.2, side * 11.8)
    c.lineTo(-1.6, side * 1.9)
    c.lineTo(-8, side * 1.2)
    c.lineTo(-10, side * 4.2)
    c.lineTo(-12, side * 4.2)
    c.lineTo(-11, 0)
  }
  c.closePath()
  c.lineWidth = 3.2
  c.strokeStyle = ink
  c.stroke()
  c.fillStyle = aboard ? playerColor : flightColor
  c.fill()
  c.restore()
}

function flightPath(c, p, plane, time, remaining, loop, unit) {
  const u = (point) => p.left(point.z),
    v = (point) => p.top(point.x)
  c.save()
  if (loop) {
    c.beginPath()
    c.moveTo(u(loop[0]), v(loop[0]))
    for (let i = 1; i < loop.length; i++) c.lineTo(u(loop[i]), v(loop[i]))
    c.closePath()
    c.setLineDash([6 * unit, 4 * unit])
    c.lineWidth = 3.8 * unit
    c.strokeStyle = '#061d2ab8'
    c.stroke()
    c.lineWidth = 1.8 * unit
    c.strokeStyle = flightColor
    c.stroke()
    c.setLineDash([])
  }
  c.beginPath()
  c.moveTo(u(plane), v(plane))
  // Include the exact last fraction of a second so this endpoint stays
  // anchored while the countdown and the flight path advance together.
  let end = plane
  for (let i = 1; i <= Math.ceil(remaining); i++) {
    end = carrierAt(time + Math.min(i, remaining))
    c.lineTo(u(end), v(end))
  }
  c.lineWidth = 5 * unit
  c.strokeStyle = ink
  c.stroke()
  c.lineWidth = 2.8 * unit
  c.strokeStyle = playerColor
  c.stroke()
  disk(c, u(end), v(end), 5 * unit, ink)
  disk(c, u(end), v(end), 3 * unit, playerColor)
  c.restore()
}

function heightBadge(c, w, h, me, heading, height, expanded, unit, blocked) {
  const stage = me.flight === 'plane' ? '机上' : me.flight === 'glide' ? '滑翔' : '俯冲'
  const size = Math.max(10, 12 * unit)
  const text = (expanded && w >= 430 ? stage + ' · ' : '') + height + ' m'
  c.font = 'bold ' + size + 'px "PingFang SC","Microsoft YaHei",sans-serif'
  const width = c.measureText(text).width + 12
  // On the minimap the badge goes on the trailing side of the direction
  // marker. In the overview, use the open corner above the east shore.
  const x = expanded ? w - width / 2 - 8 : w / 2
  const y = expanded ? 9 + size : h / 2 + (Math.sin(heading) > 0.15 ? -1 : 1) * Math.min(31, h * 0.25)
  blocked?.push({ x, y, a: width / 2, b: size * 0.8 })
  c.fillStyle = '#061d2ae6'
  c.fillRect(x - width / 2, y - size * 0.8, width, 1.6 * size)
  label(c, text, x, y, size, flightColor)
}

const zoomLevels = [1, 2, 4, 7, 11]

// Screen right follows -Z, screen down follows +X. Zoom, panning, taps and
// overlays all use this one transform. At base zoom the entire site fits.
function projection(width, height, zoom, center, range = radius) {
  const scale = center
    ? Math.min(width / 2, height / 2) / range
    : Math.min(width / span, height / depth) * zoomLevels[zoom.level]
  const xLimit = Math.max(0, LIMIT - height / (2 * scale))
  const zLimit = Math.max(0, (span - width / scale) / 2)
  const midZ = (MIN_Z + MAX_Z) / 2
  const x = center?.x ?? clamp(zoom.x, -xLimit, xLimit)
  const z = center?.z ?? clamp(zoom.z, midZ - zLimit, midZ + zLimit)
  return {
    x,
    z,
    scale,
    left: (worldZ) => width / 2 + (z - worldZ) * scale,
    top: (worldX) => height / 2 + (worldX - x) * scale,
    worldX: (top) => x + (top - height / 2) / scale,
    worldZ: (left) => z - (left - width / 2) / scale,
  }
}

// On narrow touch screens a horizontal pair covers a parked vehicle.
// Drawing and picking share the same button centres and dimensions.
function zoomKeys(width, height) {
  const stacked = width < 380
  const pad = stacked ? 5 : 8
  const side = stacked ? clamp((height - 34) / 2, 24, 32) : 32
  const x = width - pad - side / 2,
    y = height - pad - side / 2
  return [
    { x: stacked ? x : x - side, y, side, delta: -1 },
    { x, y: stacked ? y - side : y, side, delta: 1 },
  ]
}

function zoomControls(c, w, h, level) {
  for (const { x, y, side, delta } of zoomKeys(w, h)) {
    c.fillStyle = '#0b202de6'
    c.fillRect(x - side / 2, y - side / 2, side, side)
    const enabled = level + delta >= 0 && level + delta < zoomLevels.length
    const color = enabled ? 'white' : '#708289'
    line(c, x - 7, y, x + 7, y, 2, color)
    if (delta > 0) line(c, x, y - 7, x, y + 7, 2, color)
  }
}

// Start the line at the displayed icon, but measure from the actual seat
// so the map and HUD still agree as the passenger moves along the ramp.
function destination(c, me, anchor, target, p, w, h, expanded, unit, blocked) {
  const dx = target.x - anchor.x,
    dz = target.z - anchor.z,
    dist = Math.hypot(dx, dz)
  const x = p.left(anchor.z),
    y = p.top(anchor.x)
  const scale = expanded ? p.scale : Math.min(p.scale, (Math.min(w, h) / 2 - 23 * unit) / Math.max(1, dist))
  const endX = x - dz * scale,
    endY = y + dx * scale
  // A full-map delivery may be displaced away from controls or course flags.
  // Keep the line geographically accurate and put the ring on its visible icon.
  const dropRing = expanded && target.dropId != null
  const spec = target.itemId != null || target.tier != null ? supplySpec(target.tier) : null
  const markRadius = 11 * unit * (spec?.scale ?? 1)
  if (!dropRing) blocked?.push({ x: endX, y: endY, r: markRadius, ally: target.ally, dropId: target.dropId })
  c.save()
  c.setLineDash([7, 4])
  line(c, x, y, endX, endY, 4, ink)
  line(c, x, y, endX, endY, 2, markColor)
  c.restore()
  c.save()
  c.translate(endX, endY)
  if (target.name && (target.dropId == null || (!expanded && !spec))) {
    c.beginPath()
    c.arc(0, 0, markRadius, 0, tau)
    c.lineWidth = 4
    c.strokeStyle = ink
    c.stroke()
    c.lineWidth = 2
    c.strokeStyle = markColor
    c.stroke()
    if (target.itemId != null) drawKit(c, 0, 0, markRadius * 0.62, spec)
  } else if (!target.name) {
    c.rotate(Math.PI / 4)
    c.fillStyle = ink
    c.fillRect(-6, -6, 12, 12)
    c.strokeStyle = markColor
    c.lineWidth = 3
    c.strokeRect(-4, -4, 8, 8)
  }
  c.restore()
  if (expanded) {
    const compact = w < 470
    const metres = Math.round(Math.hypot(target.x - me.x, target.z - me.z))
    const text = (target.name || '标记点') + (compact ? '  ·  ' : '    ·    直线 ') + metres + ' m'
    const font = Math.max(11, 13 * unit)
    c.font = 'bold ' + font + 'px "PingFang SC","Microsoft YaHei",sans-serif'
    const width = Math.min(w - 94, c.measureText(text).width + (compact ? 16 : 24))
    const pad = compact ? 3 : 8
    const height = compact ? 18 : 32
    // Leave the crowded west shore clear for delivery markers on phones.
    let left = pad
    if (compact && dropRing && endX < w / 3) {
      const minus = zoomKeys(w, h)[0]
      left = minus.x - minus.side / 2 - width - 5
    }
    const top =
      endX > left - 12 && endX < width + left + 12 && endY > h - height - pad - 12 ? pad : h - height - pad
    blocked?.push({ x: left + width / 2, y: top + height / 2, a: width / 2, b: height / 2 })
    c.fillStyle = '#0b202dee'
    c.fillRect(left, top, width, height)
    c.fillStyle = markColor
    c.fillRect(left, top, 3, height)
    label(c, text, left + width / 2, top + height / 2, font, spec?.color ?? '#ffcf8a')
  }
}

export class GameMap {
  constructor(miniCanvas, fullCanvas, { courses = [], onCourse, onWaypoint } = {}) {
    this.mini = miniCanvas
    this.full = fullCanvas
    this.atlas = survey()
    this.waypoint = null
    this.last = -Infinity
    this.shots = new Map()
    this.items = []
    this.zoom = { level: 0, x: 0, z: (MIN_Z + MAX_Z) / 2 }
    this.cars = []
    this.drops = []
    this.courses = courses
    this.starts = courses.map((course) => course.gates[0]).filter(Boolean)
    this.targets = []
    fullCanvas.setAttribute(
      'aria-label',
      '园区地图，点选汽车、摩托车、巡回补给或位置标记，' +
        (courses.length ? '点方格旗跟随赛道，' : '') +
        '滚轮或右下角按钮缩放，放大后拖动平移',
    )
    fullCanvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault()
        const r = fullCanvas.getBoundingClientRect()
        this.scaleBy(-Math.sign(event.deltaY), event.clientX - r.left, event.clientY - r.top)
      },
      { passive: false },
    )
    let drag = null
    fullCanvas.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return
      drag = { x: e.clientX, y: e.clientY, view: this.view, moved: false }
      fullCanvas.setPointerCapture(e.pointerId)
    })
    fullCanvas.addEventListener('pointermove', (e) => {
      if (!e.isPrimary || !drag?.view || !e.buttons) return
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y
      if (!drag.moved && Math.hypot(dx, dy) < 5) return
      drag.moved = true
      const { x, z, scale } = drag.view
      this.zoom.x = x - dy / scale
      this.zoom.z = z + dx / scale
      this.last = -Infinity
    })
    fullCanvas.addEventListener('pointercancel', () => {
      drag = null
    })
    fullCanvas.addEventListener('click', (event) => {
      if (drag?.moved) {
        drag = null
        return
      }
      const r = fullCanvas.getBoundingClientRect()
      if (!r.width || !r.height || !this.view) return
      const u = event.clientX - r.left,
        v = event.clientY - r.top
      for (const { x, y, side, delta } of zoomKeys(r.width, r.height)) {
        if (u >= x - side / 2 && u < x + side / 2 && v >= y - side / 2 && v < y + side / 2) {
          this.scaleBy(delta)
          return
        }
      }
      const x = this.view.worldX(v),
        z = this.view.worldZ(u)
      const distance = (p) => Math.hypot(this.view.left(p.z) - u, this.view.top(p.x) - v)
      const reach = event.pointerType === 'touch' ? 17 : 11
      // Closest symbol wins. An exact tie with the existing pin cancels it.
      const pin = this.waypoint ? distance(this.waypoint) : Infinity
      let best = pin < 14 ? pin : Infinity
      let car, symbol
      for (const candidate of this.cars) {
        if (!parked(candidate)) continue
        const d = distance(candidate)
        if (d < reach && d < best) {
          best = d
          car = candidate
        }
      }
      for (const target of this.targets) {
        if (!target.drop && (!onCourse || this.courseId != null)) continue
        // Respect the entire visible square, including the corners of the
        // storage frame beyond the ordinary pointer radius.
        const framed =
          target.drop?.tier != null &&
          Math.max(Math.abs(u - target.x), Math.abs(v - target.y)) <= target.radius
        if (framed || (target.label && overlapsLabel(u, v, 0, 0, target.label))) {
          symbol = target
          break
        }
        const d = Math.min(distance(target.drop ?? target.gate), Math.hypot(u - target.x, v - target.y))
        if (d < reach && d < best) {
          best = d
          symbol = target
        }
      }
      if (symbol?.gate) return onCourse(symbol.id)
      if (symbol?.drop) {
        const drop = symbol.drop
        if (this.waypoint?.dropId === drop.id) this.setWaypoint(null)
        else {
          this.setWaypoint(drop.x, drop.z)
          nameDelivery(this.waypoint, drop)
          this.pinnedPhase = this.dropPhase
        }
      } else if (!inside(x, z)) return
      else if (car) this.setWaypoint(car.x, car.z, car.id)
      else if (pin < 14) this.setWaypoint(null)
      else this.setWaypoint(x, z)
      // Programmatic resets and occupied vehicles never publish a new ping.
      onWaypoint?.(this.waypoint)
    })
  }

  scaleBy(delta, u, v) {
    const level = clamp(this.zoom.level + delta, 0, zoomLevels.length - 1)
    if (!this.view || this.zoom.level === level) return
    const { clientWidth: w, clientHeight: h } = this.full
    const factor = 1 - zoomLevels[this.zoom.level] / zoomLevels[level]
    // Keep the map coordinate under the cursor stationary during wheel zoom.
    const x = this.view.x + (((v ?? h / 2) - h / 2) * factor) / this.view.scale
    const z = this.view.z - (((u ?? w / 2) - w / 2) * factor) / this.view.scale
    this.zoom = { level, x, z }
    this.last = -Infinity
  }

  setWaypoint(x, z, carId) {
    this.pinnedPhase = undefined
    this.waypoint =
      Number.isFinite(x) && Number.isFinite(z)
        ? {
            x: clamp(x, -LIMIT, LIMIT),
            z: clamp(z, MIN_Z, MAX_Z),
          }
        : null
    if (carId != null) {
      this.waypoint.carId = carId
      this.waypoint.name = vehicleSpec(carId).name
    }
    this.last = -Infinity
  }

  update(me, snapshot, expanded, time = snapshot.time) {
    if (!me || !snapshot) return
    const now = performance.now()
    // Snapshot deltas may arrive between two canvas refreshes.
    if (snapshot.items) {
      this.items = snapshot.items
      if (this.waypoint?.itemId != null) {
        const item = this.items.find((item) => item.id === this.waypoint.itemId)
        if (!item) this.setWaypoint(null)
        else {
          this.waypoint.tier = item.tier ?? 'terminal'
          this.waypoint.name = supplySpec(this.waypoint.tier).name
        }
      }
    }
    this.cars = snapshot.cars
    if (this.waypoint?.carId != null) {
      if (!this.cars.some((car) => car.id === this.waypoint.carId && parked(car))) this.setWaypoint(null)
    }
    // A new delivery reuses all three IDs and can even reuse a site.
    // A phase wrap, a tier change, or a claim retires the previous pin.
    const drops = snapshot.drops?.filter((drop) => drop.claimedAt == null) ?? []
    const airborneDrops = snapshot.dropPhase < DROP_LAND
    this.dropPhase = snapshot.dropPhase
    const pin = this.waypoint
    if (pin?.dropId != null) {
      const current = drops.find((drop) => drop.id === pin.dropId && samePoint(drop, pin))
      if (!current || this.pinnedPhase > this.dropPhase || (pin.tier != null && current.tier !== pin.tier))
        this.setWaypoint(null)
      else {
        nameDelivery(pin, current)
        this.pinnedPhase = this.dropPhase
      }
    }
    if (this.lastEvents !== snapshot.events) {
      this.lastEvents = snapshot.events
      for (const e of snapshot.events) {
        if (e.type === 'shot' && e.id !== me.id) this.shots.set(e.id, { x: e.x, z: e.z, until: now + 1200 })
      }
    }
    if (
      this.expanded === expanded &&
      this.lastFlight === me.flight &&
      this.courseId === me.race?.course &&
      this.gate === me.race?.next &&
      this.squad === me.squad &&
      now - this.last < 50 &&
      this.airborneDrops === airborneDrops &&
      this.drops.length === drops.length &&
      this.drops.every((d, i) => d.id === drops[i].id && d.tier === drops[i].tier && samePoint(d, drops[i]))
    )
      return
    this.courseId = me.race?.course
    this.gate = me.race?.next
    this.squad = me.squad
    this.drops = drops.map(({ id, x, z, tier }) => ({ id, x, z, tier }))
    this.airborneDrops = airborneDrops
    this.lastFlight = me.flight
    this.last = now
    const opening = expanded && !this.expanded
    this.expanded = expanded
    if (!expanded) this.zoom.level = 0
    const canvas = expanded ? this.full : this.mini
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.round(w * dpr),
      height = Math.round(h * dpr)
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    const c = canvas.getContext('2d')
    const course = me.race && this.courses.find((entry) => entry.id === me.race.course)
    const aboard = me.flight === 'plane'
    const plane = aboard || expanded ? carrierAt(time) : null
    const anchor = aboard ? plane : me
    const heightAbove = me.flight ? altitude(me) : 0
    const p = projection(w, h, this.zoom, expanded ? null : anchor, radius + Math.min(heightAbove, 250))
    const { left, top, scale } = p
    const unit = expanded ? clamp(w / 725, 0.74, 1.2) : clamp(w / 148, 0.7, 1)
    c.setTransform(width / w, 0, 0, height / h, 0, 0)
    c.lineJoin = 'round'
    c.fillStyle = ink
    c.fillRect(0, 0, w, h)
    c.drawImage(this.atlas, left(MAX_Z), top(-LIMIT), span * scale, depth * scale)
    if (course) drawCourse(c, p, unit, anchor, course.gates, me.race.next)
    if (aboard) {
      // No extra atlas work at launch; sample the full loop only when opened.
      if (expanded) this.loop ??= Array.from({ length: Math.ceil(FERRY_PERIOD) }, (_, i) => carrierAt(i))
      flightPath(c, p, plane, time, me.drop, expanded ? this.loop : null, unit)
    }
    const tram = tramAt(time)
    tramIcon(c, left(tram.z), top(tram.x), clamp(scale, 0.66, 1.35), Math.atan2(tram.dx, -tram.dz))
    if (expanded && this.zoom.level >= 2) {
      for (const stop of stations) {
        const u = left(stop.z),
          v = top(stop.x)
        if (u > 14 && u < w - 14 && v > 10 && v < h - 10) label(c, stop.name, u, v - 9, 11, '#ffe3ad')
      }
    }
    if (expanded && (opening || this.labelScale !== scale || this.onBoard !== aboard)) {
      this.onBoard = aboard
      this.labels = placeLabels(scale, unit, anchor, this.cars, aboard ? this.loop : null, this.starts)
      this.labelScale = scale
    }
    // The overview prioritises deliveries. A selected ground kit still
    // appears inside the navigation ring regardless of zoom level.
    if ((!expanded && !me.flight) || scale >= 0.55) {
      const size = kitRadius(scale, unit)
      for (const item of this.items) {
        if (this.waypoint?.itemId != null && item.id === this.waypoint.itemId) continue
        const ix = left(item.z),
          iy = top(item.x)
        if (ix < 0 || ix > w || iy < 0 || iy > h) continue
        const spec = supplySpec(item.tier)
        const iconSize = Math.max(3.5, size * spec.scale)
        if (
          expanded &&
          this.labels.some(
            (p) =>
              Math.abs(p.z - item.z) * scale < p.halfW + iconSize &&
              Math.abs(p.x - item.x) * scale < p.halfH + iconSize,
          )
        )
          continue
        drawKit(c, ix, iy, iconSize, spec)
      }
    }
    const blocked = this.courses.length || me.squad || this.drops.length ? [] : null
    this.targets = []
    if (expanded) {
      this.view = p
      if (!blocked)
        for (const poi of this.labels) label(c, poi.name, left(poi.z), top(poi.x), poi.font, poi.color)
    } else {
      c.save()
      c.translate(w / 2, h / 2)
      for (let i = 0; i < 24; i++) {
        line(c, 0, -h / 2, 0, -h / 2 + (i % 6 === 0 ? 7 : 3), i % 6 === 0 ? 1.8 : 1, '#ffffffbc')
        c.rotate(tau / 24)
      }
      c.restore()
    }
    if (expanded && !aboard) aircraft(c, p, plane, unit, false)
    for (const car of this.cars) {
      if (!parked(car)) continue
      const draw = isMotorcycle(car.id) ? motorcycleIcon : carIcon
      draw(c, left(car.z), top(car.x), unit)
      blocked?.push({ x: left(car.z), y: top(car.x), a: 10 * unit, b: 7 * unit })
    }
    // Opponents contribute only recent bursts, never live map positions.
    for (const [id, e] of this.shots) {
      if (e.until < now) {
        this.shots.delete(id)
        continue
      }
      const dx = e.x - me.x,
        dz = e.z - me.z
      if (expanded || Math.hypot(dx, dz) > 75) continue
      const a = Math.atan2(dx, -dz)
      c.beginPath()
      c.arc(w / 2, h / 2, w / 2 - 5, a - 0.22, a + 0.22)
      c.lineWidth = 5 * unit
      c.globalAlpha = Math.min(1, (e.until - now) / 500)
      c.strokeStyle = '#ff5740'
      c.stroke()
      c.globalAlpha = 1
    }
    label(c, 'N', w / 2, 12 * unit, 12 * unit)
    if (this.waypoint) destination(c, me, anchor, this.waypoint, p, w, h, expanded, unit, blocked)
    // The instruments and map publish one sample on the same frame.
    const metres = Math.ceil(heightAbove)
    if (me.flight) heightBadge(c, w, h, me, anchor.yaw, metres, expanded, unit, blocked)
    if (blocked) {
      const r = (aboard ? 14 : 10) * unit
      blocked.push({ x: left(anchor.z), y: top(anchor.x), r })
      blocked.push({ x: w / 2, y: 12 * unit, a: 6 * unit, b: 7 * unit })
      if (expanded) {
        for (const { x, y, side } of zoomKeys(w, h)) blocked.push({ x, y, a: side / 2, b: side / 2 })
      }
      this.targets = drawSignals(c, {
        p,
        w,
        h,
        unit,
        expanded,
        me,
        snapshot,
        waypoint: this.waypoint,
        drops: this.drops,
        airborneDrops,
        courses: this.courses,
        course,
        blocked,
      })
      // A covered place name is harder to read than a clear map. Leave it
      // at its stable location and reveal it again when the marker moves.
      if (expanded) {
        for (const poi of this.labels) {
          const x = left(poi.z),
            y = top(poi.x)
          if (!blocked.some((rect) => overlapsLabel(x, y, poi.halfW, poi.halfH, rect)))
            label(c, poi.name, x, y, poi.font, poi.color)
        }
      }
    }
    if (aboard) aircraft(c, p, plane, unit, true)
    else person(c, left(me.z), top(me.x), me, unit)
    if (expanded) zoomControls(c, w, h, this.zoom.level)
    return metres
  }
}

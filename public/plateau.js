import * as T from 'three'
import { buildingLevel } from './terrain.js'
import { Block } from './architecture.js'
import { bayMaterial, trimLights } from './terraces.js'
import { exteriorGlass, masonryFinish } from './landmark-finishes.js'
import { lamplight } from './quay-lights.js'
import { course, deck, outline, rounded } from './rooflines.js'
import { arcade, arcadePiers, arcadeRoof } from './arcade-site.js'
import { galleryDepth, glazedGallery, railVault, stationMaterials, waitingBay } from './kongqiao.js'

const { PI, sin, cos } = Math
const limestone = 0xf4e9d4,
  sand = 0xe5d4b4,
  alabaster = 0xfff8e9
const sandstone = 0xd6ba98,
  graphite = 0x273338,
  bronze = 0x967447
const dark = 0x152331,
  cool = 0x213746,
  gold = 0xffc868

// A low, clipped canopy made from three irregular rings. Vary the crown
// asymmetrically so several planted together read as a single organic mass.
function shrub(b, x, y, z, r, seed) {
  const colors = [0x728332, 0x497532, 0x617729, 0x394e21, 0x526c35]
  const tint = colors[seed % colors.length]
  function vertex(i, h) {
    const angle = (i * PI) / 3 + seed * 0.34
    const radius = r * (0.92 + sin(angle * 3 + 0.9 * seed) * 0.105) * (0.99 - 0.39 * h * h)
    return [x + cos(angle) * radius, y + r * h * (0.93 + 0.17 * sin(angle)), z + sin(angle) * radius]
  }
  for (let i = 0; i < 6; i++) {
    const tip = [x, y + r * 1.04, z]
    const a = vertex(i, 0.76),
      c = vertex(i + 1, 0.76)
    b.quad('trim', 0x345625, vertex(i, -0.33), vertex(i, 0.26), vertex(i + 1, 0.26), vertex(i + 1, -0.33))
    b.quad('trim', tint, vertex(i, 0.26), a, c, vertex(i + 1, 0.26))
    b.quad('trim', seed % 3 ? tint : 0x89973b, c, a, tip, tip)
  }
}

function planter(b, x, y, z, span, seed) {
  b.box(x, y + 0.25, z, span, 0.5, 0.657, 0x7e715c, 'stone')
  b.box(x, y + 0.056, z, span + 0.065, 0.11, 0.72, graphite)
  b.box(x, y + 0.48, z, span + 0.046, 0.082, 0.717, limestone)
  b.box(x, y + 0.54, z, span - 0.13, 0.058, 0.54, 0x433c2e)
  const count = Math.ceil(span / 0.57)
  for (let k = 0; k < count; k++) {
    const u = x + span * ((k + 0.5) / count - 0.5)
    shrub(b, u, y + 0.65, z, 0.36 + 0.071 * sin(k * 3.4 + seed), seed + k)
  }
}

// Angles run around the plan, starting at +Z. The lake-facing gallery
// frontage has its long horizontal axis pointing along -Z (side 1).
function elevations(b, w, d, fn) {
  for (let side = 0; side < 4; side++) {
    b.face(side)
    fn(side % 2 ? d : w, (side % 2 ? w : d) / 2, side)
  }
  b.face(0)
}

function glazing(b, x, y, z, w, h, columns, side, tint = cool) {
  const start = Math.round(x * 1.7) + side * 51,
    level = Math.floor(y) + b.lotIndex
  b.panel(x, y, z, w, h, tint, 'glass', [start, level, start + columns, level + 1])
  for (let i = 1; i < columns; i++) {
    const u = x + w * (i / columns - 0.5)
    b.post(u, y, z, 0.074, h, 0.082, graphite)
    b.panel(u, y, z + 0.088, 0.021, h, bronze)
  }
}

// A recessed entrance, with two sidelights and a shallow bronze weather hood.
function entrance(b, x, z, w, h) {
  const door = Math.min(w * 0.34, 1.18)
  const cap = Math.min(h * 0.81, 3.15)
  b.panel(x, h / 2, z, w, h, dark, 'glass', [b.lotIndex, 0, b.lotIndex + 1, 1])
  for (const s of [-1, 1]) {
    b.post(x + s * (door + 0.04), cap / 2, z + 0.014, 0.092, cap, 0.115, bronze)
    b.trim(x + s * 0.123, 1.18, z + 0.035, 0.041, 0.79, 0.071, gold)
    b.post(x + s * (w / 2 - 0.045), h / 2, z + 0.036, 0.081, h, 0.106, graphite)
    b.trim(x + s * (w / 2 + 0.015), 2.32, z + 0.17, 0.144, 0.67, 0.143, bronze)
    b.trim(x + s * (w / 2 + 0.015), 2.32, z + 0.32, 0.088, 0.59, 0.025, 0xffe8b5, 'light')
    b.panel(x + (s * w) / 2, 2.32, z + 0.33, 0.98, 2.16, 0xe59858, 'spill', [-1, -1, 1, 1])
  }
  b.post(x, cap / 2, z + 0.012, 0.057, cap, 0.06, graphite)
  b.trim(x, cap, z + 0.02, w, 0.144, 0.16, bronze)
  b.trim(x, cap + 0.13, z, w + 0.26, 0.154, 1.04, graphite)
  b.box(x, cap + 0.089, z + 1.04, w + 0.22, 0.047, 0.035, gold)
  for (let k = 0; k < 6; k++)
    b.panel(x + w * ((k + 0.5) / 6 - 0.5), cap + 0.37, z + 0.08, w / 6 - 0.02, 0.196, bronze)
  for (let i = 0; i < 3; i++)
    b.box(
      x,
      0.051 + i * 0.076,
      z + 0.46 - i * 0.161,
      w + 0.4 - i * 0.12,
      0.08,
      0.92 - i * 0.302,
      sand,
      'stone',
    )
}

// A continuous barrel vault leads from the keystone to the inner pilasters.
function arch(b, x, face, depth, span, spring, lintel) {
  const samples = 23
  const r = arcade.radius
  const trim = span * 0.034
  const point = (angle, radius, z) => [x + cos(angle) * radius, spring + sin(angle) * radius, z]
  for (let j = 0; j < samples; j++) {
    const a = (PI * j) / samples,
      c = (PI * (j + 1)) / samples
    const p = point(a, r, face),
      q = point(c, r, face)
    b.quad(
      'stone',
      limestone,
      q,
      p,
      [p[0], lintel, face],
      [q[0], lintel, face],
      [q[0] / 4.8, q[1] / 4.8, p[0] / 4.8, p[1] / 4.8, p[0] / 4.8, lintel / 4.8, q[0] / 4.8, lintel / 4.8],
    )
    b.quad('hall', 0xf6eddb, p, q, point(c, r, face - depth), point(a, r, face - depth))
    const inside = face - depth
    b.quad(
      'hall',
      0xf7efdf,
      point(a, r, inside),
      point(c, r, inside),
      [q[0], lintel, inside],
      [p[0], lintel, inside],
    )
    const back = inside - 0.05
    b.quad(
      'hall',
      j % 2 ? sand : alabaster,
      point(c, r - 0.147, back),
      point(a, r - 0.147, back),
      point(a, r + 0.013, back),
      point(c, r + 0.013, back),
    )
    b.quad(
      'hall',
      sandstone,
      point(a, r - 0.147, back),
      point(c, r - 0.147, back),
      point(c, r - 0.147, back + 0.091),
      point(a, r - 0.147, back + 0.091),
    )
    const m = j === Math.floor(samples / 2) ? 1.4 : 1
    const inner = r - 0.017,
      outer = r + trim * m
    b.quad(
      'trim',
      j % 3 ? limestone : alabaster,
      point(c, inner, face + 0.085),
      point(a, inner, face + 0.085),
      point(a, outer, face + 0.085),
      point(c, outer, face + 0.085),
    )
    b.quad('trim', sand, point(a, inner, face + 0.085), point(c, inner, face + 0.085), q, p)
    b.quad(
      'trim',
      sandstone,
      point(c, outer, face + 0.085),
      point(a, outer, face + 0.085),
      point(a, outer, face),
      point(c, outer, face),
    )
  }
}

// Keep the recessed waiting room at its original wall. The low stone
// sill marks the edge of this room at the old building footprint.
function waitingRoom(b, length, z, deck, recess, materials) {
  const bays = 11,
    span = length * 0.715,
    pitch = span / bays
  const back = z - recess,
    top = deck - 0.15,
    shoulder = (length - span) / 2
  Object.assign(materials, stationMaterials(b, z, deck, pitch))
  for (const sign of [-1, 1]) {
    const x = (sign * (span + shoulder)) / 2
    b.box(x, top / 2, z - recess / 2, shoulder, top, recess, limestone, 'stone')
    b.trim(x, 0.27, z, shoulder, 0.54, 0.08, sandstone, 'stone')
    b.trim(x, 0.61, z, shoulder, 0.14, 0.13, alabaster)
  }
  b.box(0, 0.06, z - (recess + 0.08) / 2, span - 0.18, 0.12, recess - 0.08, 0xc9b9a7, 'hall')
  b.box(0, 0.325, z + 0.081, span, 0.65, 0.38, sandstone, 'stone')
  b.box(0, 0.677, z + 0.08, span + 0.09, 0.068, 0.403, limestone)
  b.box(0, 0.839, z + 0.093, span, 0.081, 0.095, bronze)
  b.box(0, deck - 0.86, z - 0.18, span - 0.12, 1.432, 0.59, limestone, 'hall')
  b.box(0, deck - 1.559, z - 0.155, span, 0.172, 0.681, 0xf3e9d7, 'hall')
  for (let i = 0; i < bays; i++) {
    const slot = i + 0.5 - bays / 2,
      x = slot * pitch
    waitingBay(b, x, slot, z, deck, back, pitch, deck - 0.196)
    for (const s of [-1, 1]) b.box(x + s * pitch * 0.26, 0.769, z + 0.093, 0.063, 0.168, 0.079, bronze)
  }
  for (let i = 0; i <= bays; i++) {
    const x = (i - bays / 2) * pitch
    b.box(x, top / 2, z - 0.253, 0.665, top - 0.077, 0.798, 0xfff6e6, 'hall')
    b.box(x, deck - 1.686, z - 0.242, 0.836, 0.224, 0.976, 0xede3cf, 'hall')
    b.post(x, top / 2 + 0.03, back + 0.035, 0.68, top - 0.06, 0.61, 0xeee1c8, 'hall')
    b.trim(x, 2.14, back + 0.65, 0.15, 1, 0.07, 0xffd697, 'light')
  }
}

function roofRail(b, x, level, z, width) {
  const rails = Math.ceil(width / 2.7)
  b.box(x, level + 0.58, z, width, 1, 0.028, 0x9fafb1, 'balustrade')
  for (let i = 0; i <= rails; i++)
    b.post(x + (i / rails - 0.5) * width, level + 0.58, z - 0.02, 0.047, 1, 0.057, graphite)
  b.box(x, level + 1.092, z, width + 0.01, 0.047, 0.063, bronze)
}

function stationArcade(b) {
  const { face, core, centerZ, bays, pitch, pier, spring, deck, top } = arcade
  const savedZ = b.z,
    front = face - b.x,
    length = arcadeRoof.d
  b.z = centerZ
  b.face(1)
  for (let i = 0; i < bays; i++) {
    const x = (i + 0.5 - bays / 2) * pitch
    arch(b, x, front, face - arcade.inside, pitch, spring, deck - 0.15)
  }
  for (const pillar of arcadePiers) {
    const x = b.z - pillar.z,
      z = pillar.x - b.x
    b.box(x, pillar.h / 2, z, pier, pillar.h, face - arcade.inside, limestone, 'stone')
    // Keep the exterior masonry and line the inward face in pale plaster.
    const plaster = arcade.inside - b.x - 0.012
    b.panel(x, (pillar.h + 0.58) / 2, plaster, pier, pillar.h - 0.58, 0xf7efdf, 'hall')
    b.box(x, spring - 0.08, z, pillar.d, 0.16, pillar.w, alabaster)
    b.box(x, 0.284, z, pier + 0.09, 0.568, pillar.w - 0.09, sandstone, 'stone')
    b.box(x, 0.614, z, pillar.d, 0.114, pillar.w, limestone)
    b.trim(x, deck - 0.391, front, pier + 0.13, 0.317, 0.143, limestone, 'stone')
    b.post(x, (deck + spring) / 2 - 0.234, front, 0.095, deck - spring - 0.449, 0.056, sand)
  }
  railVault(b)
  // Cantilever the glazed room from the original wing to the new pier line.
  // None of these slabs extends down to the platform or the road surface.
  const width = arcadeRoof.w,
    mid = arcadeRoof.x - b.x
  const low = deck + 0.248,
    high = top - 0.335,
    rise = high - low
  b.box(0, deck - 0.078, mid, length - 0.34, 0.294, width, limestone)
  b.box(0, deck + 0.095, mid, length, 0.071, width - 0.058, bronze)
  b.box(0, deck + 0.186, mid, length - 0.083, 0.134, width - 0.103, graphite)
  const glass = front - 0.159,
    rear = core - b.x - 0.535
  b.box(
    0,
    (low + high) / 2,
    (rear + glass - galleryDepth - 0.071) / 2,
    length - 1.01,
    rise - 0.038,
    glass - galleryDepth - 0.071 - rear,
    dark,
  )
  glazedGallery(b, length - 0.916, glass, low, high, pitch)
  b.trim(0, high - 0.092, glass + 0.027, length - 0.894, 0.079, 0.116, 0xffefc7, 'light')
  b.trim(0, low + 0.093, glass + 0.022, length - 0.886, 0.119, 0.127, 0x475147)
  b.box(0, top - 0.229, mid, length - 0.092, 0.214, width - 0.074, 0x443c30)
  b.box(0, top - 0.107, mid, length, 0.071, width, 0x92774f)
  b.box(0, top - 0.032, mid, length - 0.072, 0.112, width - 0.137, 0x504d43)
  b.box(0, top + 0.048, mid - 0.178, length - 0.4, 0.072, width + 0.113, 0xd5ccba, 'stone')
  roofRail(b, 0, top, front - 0.344, length - 1.322)
  for (let i = -4; i <= 4; i++) {
    const x = pitch * i
    b.box(x, top + 0.197, mid + 0.35, pitch - 0.94, 0.249, 4.26, limestone)
    b.box(x, top + 0.321, mid + 0.35, pitch - 1.27, 0.071, 3.87, i % 2 ? 0x70804b : 0x5f783b)
    for (let j = -1; j <= 1; j++)
      shrub(
        b,
        x + j * 1.47,
        top + 0.514,
        mid + 0.45 + 0.44 * sin(i + j),
        0.554 + 0.08 * cos(i + j),
        i + j + 7,
      )
  }
  for (const side of [0, 2]) {
    b.face(side)
    const x = ((side === 0 ? 1 : -1) * (glass + rear)) / 2
    const flank = length / 2 - 0.459,
      span = glass - rear
    glazing(b, x, (high + low) / 2, flank, span, rise, 6, side, 0x365650)
    for (const s of [-1, 1])
      b.post(x + s * (span / 2 - 0.08), (low + high) / 2, flank, 0.161, rise, 0.125, graphite)
    b.trim(x, low + 0.093, flank + 0.031, span - 0.3, 0.119, 0.127, 0x475147)
    roofRail(b, x, top, length / 2 - 0.665, span - 0.4)
  }
  b.z = savedZ
  b.face(0)
}

// A broad cornice and a narrow inset flashing read separately at street level.
function eave(b, w, d, y, finish = limestone) {
  b.box(0, y - 0.35, 0, w + 0.19, 0.21, d + 0.19, sand)
  b.box(0, y - 0.219, 0, w + 0.55, 0.074, d + 0.55, 0x6a685e)
  b.box(0, y - 0.1, 0, w + 0.75, 0.189, d + 0.75, finish)
  b.box(0, y, 0, w + 0.713, 0.05, d + 0.713, 0x7c7666)
}

// Two different roofs are visible from the tower. A narrow glazed roof-light
// follows the long wing, while the shorter building has an enclosed lawn.
function roofCourt(b, w, d, y, longWing) {
  b.box(0, y + 0.07, 0, w - 0.52, 0.11, d - 0.52, 0xc6bca9, 'stone')
  elevations(b, w - 1.05, d - 1.05, (span, z, side) => {
    const width = span + (side % 2 ? -0.25 : 0.25)
    b.box(0, y + 0.39, z, width, 0.56, 0.25, limestone, 'stone')
    b.box(0, y + 0.72, z, span + (side % 2 ? -0.31 : 0.31), 0.1, 0.31, sand)
  })
  if (longWing) {
    const run = d * 0.68,
      half = w * 0.16
    b.box(0, y + 0.33, 0, half * 2, 0.41, run, sandstone, 'stone')
    for (const sign of [-1, 1]) {
      b.box(sign * half, y + 0.68, 0, 0.21, 0.11, run + 0.12, graphite)
      b.box(sign * w * 0.308, y + 0.22, 0, w * 0.164, 0.23, run, 0x6a7c43)
    }
    b.box(0, y + 0.619, 0, half * 2, 0.168, run, 0x6c8086)
    const bays = Math.ceil(run / 1.42)
    for (let i = 0; i <= bays; i++) b.box(0, y + 0.734, (i / bays - 0.5) * run, 2 * half, 0.08, 0.08, bronze)
    return
  }
  b.box(0, y + 0.2, 0, w * 0.61, 0.18, d * 0.54, 0x62733a)
  for (const s of [-1, 1]) {
    b.box(0, y + 0.28, s * d * 0.27, w * 0.614, 0.32, 0.22, sand)
    b.box(s * w * 0.305, y + 0.28, 0, 0.22, 0.32, d * 0.53, sand)
    b.box(0, y + 0.4, s * d * 0.219, w * 0.51, 0.24, 0.65, 0x455529)
    for (let j = -3; j <= 3; j++) shrub(b, j * 1.93, y + 0.46, s * d * 0.217, 0.37 + 0.07 * cos(j), 5 + j)
  }
}

// The two low wings and the clock podium share pale piers. The darker glass
// sits behind their stone faces, with the entrance on the middle bay.
function summitBlock(b, { w, d, h, style }) {
  const tower = style === 'a9',
    longWing = d > w * 1.5
  const stone = tower ? 0xe2c5a0 : longWing ? limestone : 0xf0dab6
  const lobby = tower ? 5.72 : longWing ? 4.97 : 4.35
  const cap = h - (tower ? 4.53 : 0.93),
    floors = tower ? 4 : 2
  const top = cap - 0.76,
    bottom = lobby + 0.44,
    level = (top - bottom) / floors
  b.topStorey = floors
  b.box(0, lobby / 2, 0, w - 2.4, lobby, d - 2.4, stone, 'stone')
  b.box(0, (cap + lobby) / 2 - 0.24, 0, w - 1.36, cap - lobby - 0.34, d - 1.36, stone, 'stone')
  b.box(0, 0.031, 0, w, 0.062, d, 0xa3937f, 'stone')
  elevations(b, w - 1.36, d - 1.36, (span, z, side) => {
    const n = Math.max(3, Math.floor((span - 0.6) / (longWing ? 4.2 : 3.83)) | 1)
    const pitch = (span - 0.6) / n
    const court = side === 1 || (!longWing && side === 2)
    const wall = z - 0.47
    for (let i = 0; i < n; i++) {
      const x = pitch * (i - (n - 1) / 2),
        center = i === (n - 1) / 2
      const nearEntry = Math.abs(x) <= pitch * 1.1
      if (center && (court || side === 0)) {
        entrance(b, x, wall, pitch - 0.52, lobby - 0.41)
      } else {
        glazing(b, x, lobby / 2 + 0.05, wall, pitch - 0.45, lobby - 0.73, 2, side)
        b.trim(x, lobby * 0.74, wall + 0.05, pitch - 0.46, 0.094, 0.063, bronze)
        if (nearEntry && court) planter(b, x, 0.062, wall + 0.57, pitch - 0.85, i + 1)
      }
      const id = side * 32 + i
      const broad = longWing ? !nearEntry : nearEntry
      const win = pitch * (broad ? 0.8 : tower ? 0.605 : 0.63)
      const tint = tower ? 0xd4d5cf : longWing ? 0xd3dfe6 : 0xf2e5d0
      for (let row = 0; row < floors; row++) {
        const head = (tower || !longWing) && row === floors - 1
        const gap = head ? level * 0.153 : broad ? 0.105 : 0.36
        const base = bottom + row * level + gap,
          height = level - 2 * gap
        b.panel(x, base + height / 2, z + 0.035, win, height, tint, 'bays', [id, row + 1, id + 1, row + 2])
        for (const s of [-1, 1])
          b.post(x + (s * win) / 2, base + height / 2, z + 0.02, 0.094, height, 0.19, bronze)
        b.trim(x, base - 0.054, z + 0.02, win + 0.24, 0.126, 0.275, head || !broad ? alabaster : sand)
        b.panel(x, base + height * 0.729, z + 0.067, win, 0.064, bronze)
        if (head && broad) {
          b.trim(x, base + height, z + 0.02, win + 0.22, 0.185, 0.27, limestone)
          b.panel(x, base + height - 0.126, z + 0.094, win, 0.071, 0xffcc92, 'light')
        }
      }
      b.trim(x, top + 0.047, z + 0.033, win + 0.142, 0.134, 0.304, sand)
      if (court && nearEntry) {
        b.trim(x, top - 0.06, z + 0.043, win - 0.1, 0.066, 0.115, 0xffdea9, 'light')
        b.trim(x, lobby - 0.44, wall + 0.11, pitch - 0.63, 0.086, 0.21, 0xffdeb1, 'light')
      }
    }
    for (let i = 0; i <= n; i++) {
      const x = (i - n / 2) * pitch
      const corner = i === 0 || i === n
      const jamb = corner || Math.abs(i - n / 2) === 1.5
      const width = jamb ? 0.65 : 0.4
      b.post(x, (cap + lobby) / 2 - 0.14, z, width, cap - lobby - 0.28, jamb ? 0.64 : 0.43, stone, 'stone')
      b.post(x, lobby / 2, wall - 0.06, width, lobby, jamb ? 1.13 : 0.88, limestone, 'stone')
      if (jamb) b.post(x, (top + bottom) / 2, z + 0.64, 0.104, top - bottom, 0.033, alabaster)
      // One return block per corner avoids overlapping horizontal stone faces.
      if (corner) {
        if (side % 2) continue
        const u = x + Math.sign(x) * 0.275
        b.box(u, 0.374, wall + 0.45, 1.32, 0.63, 1.32, sandstone, 'stone')
        b.box(u, lobby - 0.454, wall + 0.45, 1.37, 0.23, 1.37, alabaster)
      } else {
        b.trim(x, 0.374, wall - 0.04, width + 0.12, 0.63, 1.15, sandstone, 'stone')
        if (jamb) b.trim(x, lobby - 0.454, wall, width + 0.12, 0.23, 1.141, alabaster)
      }
    }
  })
  b.box(0, lobby - 0.227, 0, w - 0.13, 0.29, d - 0.13, sandstone)
  b.box(0, lobby - 0.046, 0, w, 0.137, d, limestone)
  if (tower || !longWing) {
    b.box(0, top - level, 0, w - 0.09, 0.27, d - 0.09, limestone)
    b.box(0, top - level - 0.185, 0, w - 0.137, 0.102, d - 0.137, 0x947f5a)
  }
  eave(b, w - 0.81, d - 0.81, cap)
  if (!tower) {
    roofCourt(b, w, d, cap, longWing)
    return
  }

  // A narrow band of glazing under a second roof makes the stepped shoulder.
  const high = h - 0.54,
    low = cap + 0.22
  b.box(0, (low + high) / 2, 0, w - 2.1, high - low + 0.43, d - 1.06, graphite)
  elevations(b, w - 2.035, d - 1, (span, z, side) => {
    const n = Math.round(span / 2.63)
    b.panel(0, (low + high) / 2, z, span, high - low, 0xa4afb2, 'bays', [
      side * 16,
      floors + 1,
      side * 16 + n,
      floors + 2,
    ])
    for (let j = 0; j <= n; j++)
      b.post(span * (j / n - 0.5), (low + high) / 2, z, 0.11, high - low, 0.135, bronze)
    b.trim(0, high - 0.055, z + 0.03, span, 0.063, 0.23, 0xffd09c, 'light')
  })
  b.box(0, cap + 0.117, 0, w - 0.47, 0.19, d - 0.43, limestone)
  b.box(0, h - 0.383, 0, w - 0.21, 0.18, d - 0.21, 0x6a5741)
  b.box(0, h - 0.18, 0, w, 0.25, d, limestone)
  b.box(0, h - 0.042, 0, w - 0.46, 0.08, d - 0.46, 0xac9c86, 'stone')
}

// Alternating diagonal planting beds leave the centre and cross-axis open.
function gardenDeck(b, w, d, cap) {
  const beds = [],
    centerX = b.x,
    centerZ = b.z
  b.face(1)
  b.box(0, cap + 0.042, 0, d - 0.48, 0.082, w - 0.48, 0xd5ccba, 'stone')
  for (const sign of [-1, 1]) {
    const count = sign < 0 ? 6 : 8
    const pitch = (d - 9) / count,
      z = sign * w * 0.231
    for (let i = 0; i < count; i++) {
      const x = (i + 0.5 - count / 2) * pitch
      const width = pitch - (i === count / 2 || i === count / 2 - 1 ? 4.3 : 2.2)
      const depth = 5.81 + 1.16 * sin(i * 1.6)
      const left = x - width / 2,
        right = x + width / 2
      const edge = z + (sign * depth) / 2,
        inner = z - (sign * depth) / 2
      const corners = [
        [left + (i % 2 ? 0.24 : 0.275 * width), inner],
        [right - (i % 2 ? 0.275 * width : 0.24), inner],
        [right, edge],
        [left, edge - sign * 1.38],
      ]
      // Roofline helpers work in world coordinates. For face 1, +u is -Z.
      const plan = outline(corners.map(([u, v]) => [centerX + v, centerZ - u]))
      beds.push({ plan: rounded(plan, 2.4), color: i % 3 ? 0x607643 : 0x778949 })
      const hedge = z - sign * (depth / 2 - 0.62)
      const seat = x + (i % 2 ? -1 : 1) * width * 0.12
      b.box(seat, cap + 0.467, hedge, width * 0.53, 0.29, 0.75, 0x4c662e)
      for (let j = -1; j <= 1; j++) {
        const radius = 0.51 + 0.12 * cos(i + j)
        shrub(
          b,
          x + (i % 2 ? 1 : -1) * width * 0.176 + j * 1.21,
          cap + 0.32 + radius * 0.33,
          z + 0.45 * sin(j + i),
          radius,
          i + j + 3,
        )
      }
      b.box(seat, cap + 0.278, hedge - sign * 0.86, width * 0.46, 0.37, 0.51, 0x948470)
      b.box(seat, cap + 0.475, hedge - sign * 0.86, width * 0.5, 0.086, 0.56, 0xb1844c)
      const lip = hedge - sign * 1.13,
        reach = width * 0.3,
        floor = cap + 0.107
      b.box(seat, cap + 0.38, lip, width * 0.367, 0.058, 0.036, 0xffde9b, 'light')
      b.quad(
        'spill',
        0xd69b54,
        [seat - reach, floor, lip],
        [seat + reach, floor, lip],
        [seat + reach, floor, lip - sign * 1.17],
        [seat - reach, floor, lip - sign * 1.17],
        [-1, 0, 1, 1],
      )
    }
  }
  for (const { plan, color } of beds) {
    course(b, plan, [0.16, cap + 0.065], [0.16, cap + 0.335], limestone)
    course(b, plan, [0.16, cap + 0.335], [0, cap + 0.335], sand)
    deck(b, plan, cap + 0.335, color, 'trim')
  }
  b.x = centerX
  b.z = centerZ
}

// Behind the arcade the court-facing side has a high central doorway and
// two smaller entries. The short returns are set behind the end walls.
function galleryEntry(b, span, z, side, deck, shift = 0) {
  const back = side === 3,
    bays = back ? 27 : 3
  const pitch = (span - 1.26) / bays,
    top = deck - 0.56
  for (let i = 0; i < bays; i++) {
    const slot = i - (bays - 1) / 2,
      x = slot * pitch + shift
    const door = !slot || (back && Math.abs(slot) === 9)
    if (door) {
      entrance(b, x, z, pitch - 0.92, top - 0.27)
      b.trim(x, top - 0.21, z + 0.02, pitch - 0.46, 0.29, 0.44, sand)
      b.panel(x, top - 0.389, z + 0.26, pitch - 1.19, 0.06, 0xffdfa5, 'light')
    } else {
      const frame = back && (Math.abs(slot) % 9 === 1 || Math.abs(slot) === 13)
      const win = pitch * (frame ? 0.62 : 0.823)
      const id = side * 41 + i * 2
      b.panel(x, (top + 0.47) / 2, z, win, top - 0.47, frame ? 0xb7a789 : 0xd0d4d3, 'bays', [
        id,
        0,
        id + 2,
        1,
      ])
      b.trim(x, 0.44, z - 0.03, win + 0.23, 0.16, 0.45, limestone)
      b.trim(x, top, z - 0.03, win + 0.23, 0.18, 0.41, sand)
      b.trim(x, top * 0.71, z + 0.01, win, 0.115, 0.089, bronze)
      if (frame) {
        for (let j = 0; j < 5; j++) b.trim(x, top - 0.24 - j * 0.187, z + 0.035, win, 0.062, 0.21, bronze)
        planter(b, x, 0.032, z + 0.671, pitch - 0.72, i)
      }
    }
  }
  for (let i = 0; i <= bays; i++) {
    const x = (i - bays / 2) * pitch + shift,
      main = Math.abs(x - shift) < 1.62 * pitch
    b.post(
      x,
      (deck - 0.16) / 2,
      z - 0.035,
      main ? 0.72 : 0.44,
      deck - 0.16,
      main ? 0.96 : 0.55,
      limestone,
      'stone',
    )
    b.trim(x, 0.366, z - 0.02, main ? 0.85 : 0.52, 0.72, main ? 1 : 0.6, sandstone, 'stone')
  }
}

function lakeside(b, { w, d }, materials) {
  const { top: cap, deck } = arcade
  const depth = 5.9
  const front = w / 2 - 0.29,
    rear = -w / 2 + 1.26,
    length = d - 2.52
  const back = front - depth
  b.topStorey = 1
  b.face(1)
  b.box(0, (deck - 1.18) / 2, (back + rear) / 2, length, deck + 1.18, back - rear, limestone, 'stone')
  b.box(0, -0.28, 0, d, 0.56, w, 0xa1947f, 'stone')
  waitingRoom(b, length, front, deck, depth, materials)
  b.box(0, deck - 0.089, 0, d - 0.61, 0.21, w - 0.33, sand)
  b.box(0, deck + 0.055, 0, d, 0.127, w, 0xb1a487)
  b.box(0, deck + 0.184, 0, d - 0.16, 0.14, w - 0.16, graphite)
  b.face(3)
  galleryEntry(b, length, -rear + 0.032, 3, deck)
  for (const side of [0, 2]) {
    b.face(side)
    const sign = side === 0 ? 1 : -1
    const shift = (sign * (back + rear)) / 2
    galleryEntry(b, back - rear, length / 2 + 0.032, side, deck, shift)
  }
  b.face(0)
  const low = deck + 0.248,
    high = cap - 0.335,
    rise = high - low
  const middle = (low + high) / 2
  b.box(0, middle, 0, w - 1.01, rise, d - 1.01, dark)
  elevations(b, w - 0.935, d - 0.935, (span, z, side) => {
    const pieces = Math.round(span / 3.67)

    if (side === 1) {
      // Stop the original lakeside glazing at the shoulders of the new wing.
      const offset = b.z - arcade.centerZ
      for (const sign of [-1, 1]) {
        const a = offset + sign * (arcadeRoof.d / 2 - 0.43),
          c = (sign * span) / 2
        const x = (a + c) / 2,
          width = Math.abs(c - a)
        glazing(b, x, middle, z, width, rise, Math.round(width / 3.67), side, 0x365650)
        b.trim(x, high - 0.061, z + 0.021, width, 0.082, 0.154, 0xffefc7, 'light')
        b.trim(x, low + 0.077, z + 0.021, width - 0.185, 0.12, 0.131, 0x475147)
        roofRail(b, x, cap, z - 0.41, width - 0.42)
      }
      return
    }
    glazing(b, 0, middle, z, span, rise, pieces, side, 0x365650)
    for (const sign of [-1, 1]) b.post(sign * (span / 2 - 0.06), middle, z, 0.12, rise, 0.14, graphite)
    b.trim(0, high - 0.06, z + 0.021, span, 0.082, 0.154, 0xffefc7, 'light')
    b.trim(0, low + 0.077, z + 0.021, span - 0.24, 0.12, 0.131, 0x475147)
    if (side === 3) {
      for (let i = 0; i < pieces; i += 3) {
        const x = span * ((i + 0.5) / pieces - 0.5)
        b.post(x, middle, z + 0.026, 0.183, rise, 0.23, bronze)
      }
    }
    roofRail(b, 0, cap, z - 0.41, span - 0.82)
  })
  // A single bronze lip projects over the full ribbon of glass.
  b.box(0, cap - 0.247, 0, w - 0.09, 0.187, d - 0.09, 0x443c30)
  b.box(0, cap - 0.126, 0, w, 0.095, d, 0x92774f)
  b.box(0, cap - 0.036, 0, w - 0.07, 0.11, d - 0.07, 0x504d43)
  gardenDeck(b, w, d, cap)
  stationArcade(b)
}

function dial(b, centerY, z, radius) {
  const pt = (a, r, depth) => [sin(a) * r, centerY + cos(a) * r, z + depth]
  for (let i = 0; i < 60; i++) {
    const a = (i * PI) / 30,
      c = ((i + 1) * PI) / 30
    const origin = pt(a, 0, 0),
      edge = pt(a, radius, 0)
    b.quad('trim', 0x11191e, origin, pt(c, radius, 0), edge, edge)
    b.quad(
      'trim',
      gold,
      pt(a, radius, 0.026),
      pt(c, radius, 0.026),
      pt(c, radius * 1.07, 0.026),
      pt(a, radius * 1.07, 0.026),
    )
    b.quad(
      'trim',
      bronze,
      pt(a, radius * 1.07, 0.026),
      pt(c, radius * 1.07, 0.026),
      pt(c, radius * 1.07, -0.13),
      pt(a, radius * 1.07, -0.13),
    )
    if (i % 5 === 0) {
      const tip = pt(a, radius * 0.079, 0.206)
      b.quad('lit', gold, pt(a, 0, 0.206), pt(a + PI / 6, radius * 0.079, 0.206), tip, tip)
    }
    b.quad(
      'light',
      0xffdc97,
      pt(a, radius * 1.07, 0.015),
      pt(c, radius * 1.07, 0.015),
      pt(c, radius * 1.094, 0.015),
      pt(a, radius * 1.094, 0.015),
    )
    const large = i % 5 === 0,
      thick = large ? 0.033 : 0.009,
      low = large ? 0.716 : 0.889
    b.quad(
      'lit',
      large ? gold : sand,
      pt(a - thick, radius * low, 0.024),
      pt(a + thick, radius * low, 0.024),
      pt(a + thick, radius * 0.935, 0.024),
      pt(a - thick, radius * 0.935, 0.024),
    )
  }
}

function clockTower(b, building, clocks) {
  const { x, z, w, d, h } = building
  const podium = h * 0.393,
    crown = h - 8.88
  summitBlock(b, { ...building, h: podium })
  const tw = w * 0.802,
    td = d - 1.92
  const low = podium + 0.34,
    high = crown - 0.39
  const rise = high - low,
    middle = (high + low) / 2,
    floors = 9
  b.topStorey = floors
  b.box(0, middle, 0, tw, rise + 0.81, td, graphite)
  b.box(0, podium + 0.15, 0, tw + 0.94, 0.35, td + 0.94, sand)
  b.box(0, crown + 4.15, 0, tw + 0.17, 8.41, td + 0.17, limestone, 'stone')
  elevations(b, tw, td, (span, face, side) => {
    const bays = 7,
      pitch = (span - 0.53) / bays
    for (let i = 0; i < bays; i++) {
      const u = (i - 3) * pitch,
        id = side * bays + i
      b.panel(u, middle, face + 0.034, pitch - 0.19, rise, 0xe0ecf3, 'bays', [id, 1, id + 1, floors + 1])
      b.post(u, middle, face + 0.039, 0.059, rise, 0.096, 0x777975)
    }
    for (let i = 1; i < floors; i++) {
      b.panel(0, low + (rise * i) / floors, face + 0.091, span - 0.5, 0.103, 0x69675b)
    }
    // The vertical fins bridge the intermediate floors. Only the lower
    // third has a continuous light stone belt on all four elevations.
    for (let i = 0; i <= bays; i++) {
      const u = (i - bays / 2) * pitch
      const corner = i === 0 || i === bays
      b.post(u, middle, face - 0.026, corner ? 0.56 : pitch * 0.197, rise, 0.436, alabaster, 'stone')
      b.post(u - 0.067, middle, face + 0.41, 0.076, rise, 0.055, limestone)
      b.post(u + 0.091, middle, face + 0.41, 0.049, rise, 0.052, sandstone)
    }

    const center = crown + 4.095,
      r = 2.095
    const tablet = Math.max(span * 0.327, 6.64)
    const wing = (span - tablet) / 2,
      glassH = 6.59
    for (const sign of [-1, 1]) {
      const u = (sign * (span + tablet)) / 4
      const width = wing - 0.99
      b.panel(u, center, face + 0.113, width, glassH, 0x97a5ad, 'bays', [
        side * 8 + sign * 2,
        1,
        side * 8 + sign * 2 + 2,
        2,
      ])
      b.post(u, center, face + 0.096, 0.33, glassH, 0.365, alabaster, 'stone')
      for (const s of [-1, 1]) {
        b.post(u + (s * width) / 2, center, face + 0.093, 0.245, glassH, 0.351, limestone, 'stone')
        b.post(u + (s * width) / 4, center, face + 0.127, 0.085, glassH, 0.127, bronze)
      }
      b.trim(u, center - glassH / 2, face + 0.093, width + 0.28, 0.17, 0.37, sand)
      b.trim(u, center + glassH / 2, face + 0.093, width + 0.28, 0.165, 0.36, alabaster)
      b.trim(u, center + glassH / 2 - 0.138, face + 0.114, width, 0.076, 0.145, 0xffedba, 'light')
    }
    b.trim(0, center, face + 0.09, tablet, 7.785, 0.297, alabaster, 'stone')
    for (const sign of [-1, 1]) {
      b.post(sign * (tablet / 2 - 0.123), center, face + 0.34, 0.145, 7.72, 0.112, sand)
      b.trim(0, center + sign * 3.57, face + 0.345, tablet - 0.28, 0.165, 0.11, limestone)
    }
    dial(b, center, face + 0.512, r)
    b.panel(0, center, face + 0.428, 6.5, 6.5, 0xffb85a, 'spill', [-1, -1, 1, 1])
    clocks.push({ x, z, side, y: center + b.offsetY, r, depth: face + 0.586 })
  })
  b.box(0, low + rise / 3, 0, tw + 0.97, 0.414, td + 0.97, limestone)
  b.box(0, low + rise / 3 - 0.243, 0, tw + 0.99, 0.072, td + 0.99, sandstone)
  eave(b, tw + 0.72, td + 0.72, crown)
  // Keep the upper roof thin, with a dark soffit under the overhanging rim.
  b.box(0, h - 0.486, 0, tw + 0.96, 0.212, td + 0.96, 0x856f4d)
  b.box(0, h - 0.296, 0, tw + 2.57, 0.186, td + 1.9, alabaster)
  b.box(0, h - 0.179, 0, tw + 2.62, 0.068, td + 1.92, bronze)
  b.box(0, h - 0.074, 0, tw + 0.067, 0.148, td + 0.067, 0xb0a68c, 'stone')
}

// All four dials share a single batch. The hands move only once per minute,
// using the same UTC+8 wall clock as the shared world and leaderboard.
function clockwork(root, clocks) {
  const pointer = new T.Shape()
  pointer.moveTo(-0.28, -0.103)
  pointer.lineTo(-0.5, 0.128)
  pointer.lineTo(-0.29, 0.791)
  pointer.lineTo(0, 0.9)
  pointer.lineTo(0.29, 0.791)
  pointer.lineTo(0.5, 0.128)
  pointer.lineTo(0.28, -0.103)
  pointer.closePath()
  const geometry = new T.ExtrudeGeometry(pointer, { depth: 0.045, bevelEnabled: false }).translate(
    0,
    0,
    -0.0225,
  )
  const hands = new T.InstancedMesh(geometry, new T.MeshBasicMaterial({ color: 0xffdf8c }), clocks.length * 2)
  const part = new T.Object3D()
  hands.name = 'A9 · 北京时间'
  root.add(hands)
  let minute
  return (time) => {
    const now = Math.floor(time / 60000) + 8 * 60
    if (minute === now) return
    minute = now
    let i = 0
    for (const clock of clocks) {
      const { x, z, y, side, r, depth } = clock,
        rotation = (side * PI) / 2
      for (const hour of [true, false]) {
        const angle = -(hour ? (now % 720) / 720 : (now % 60) / 60) * 2 * PI
        part.position.set(x + sin(rotation) * depth, y, z + cos(rotation) * depth)
        part.rotation.set(0, rotation, angle, 'YXZ')
        part.scale.set(hour ? 0.19 : 0.131, r * (hour ? 0.74 : 0.99), 1)
        if (hour) part.translateZ(0.062)
        part.updateMatrix()
        hands.setMatrixAt(i++, part.matrix)
      }
    }
    hands.instanceMatrix.needsUpdate = true
    hands.computeBoundingSphere()
  }
}

export function buildPlateau(scene, buildings) {
  const root = new T.Group()
  root.name = '练秋湖 · 山顶聚落'
  const materials = {
    trim: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.61, side: T.DoubleSide }),
    stone: masonryFinish(),
    glass: exteriorGlass(),
    bays: bayMaterial(),
    light: trimLights(),
    spill: lamplight(),
    lit: new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
    balustrade: new T.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      roughness: 0.2,
    }),
  }
  const clocks = [],
    batches = new Map()
  for (const building of buildings) {
    const { x, z, style } = building
    if (style !== 'summit' && style !== 'arcade' && style !== 'a9') continue
    const key = style === 'summit' ? Math.floor(z / 105) : style
    if (!batches.has(key)) batches.set(key, new Block())
    const b = batches.get(key)
    b.offsetY = buildingLevel(building)
    b.lotIndex = building.index
    b.x = x
    b.z = z
    b.face(0)
    if (style === 'a9') clockTower(b, building, clocks)
    if (style === 'arcade') lakeside(b, building, materials)
    if (style === 'summit') summitBlock(b, building)
  }
  for (const b of batches.values()) b.addTo(root, materials)
  for (const mesh of root.children) {
    if (mesh.material.transparent || mesh.material.isMeshBasicMaterial)
      mesh.castShadow = mesh.receiveShadow = false
  }
  root.update = clocks.length ? clockwork(root, clocks) : () => {}
  root.update(Date.now())
  scene.add(root)
  return root
}

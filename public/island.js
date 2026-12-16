import * as T from 'three'
import { Block } from './architecture.js'
import { touches } from './footprints.js'
import { islandBanks, islandBridges, isIsland, isLake, isWater } from './lake.js'
import { trackGap } from './paths.js'
import { courtPaving } from './quay-paving.js'
import { lampPaper, lamplight } from './quay-lights.js'

const pi = Math.PI
const cedar = 0x926342,
  dark = 0x453933,
  brass = 0xd7ae6e,
  slate = 0x908c80

// One tile for the flat courtyard (running bond), one for the timber, both
// sampled in metres. Albedo doubles as a shallow, filtered surface relief.
function surface(timber) {
  const n = 256,
    data = new Uint8Array(n * n * 4)
  let seed = timber ? 852 : 605
  const noise = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296
  const fleck = Array.from({ length: n }, noise)
  for (let y = 0; y < n; y++) {
    const row = Math.floor(y / 32)
    for (let x = 0; x < n; x++) {
      let shade
      if (timber) {
        const a = (x * 2 * pi) / n
        const grain = y + 1.3 * Math.sin(a + 0.32 * y) + 0.75 * Math.cos(3 * a + y * 0.07)
        const pores = fleck[Math.round(grain) & 255]
        shade = 0.73 + 0.21 * pores + 0.07 * noise() + 0.07 * Math.sin(grain * 3)
      } else {
        const col = (x + 32 * (row % 2)) % n
        const joint = Math.min(col % 64, 63 - (col % 64), y % 32, 31 - (y % 32))
        const speckle = 0.085 * Math.sin(((3 * x + 5 * y) * pi) / 128) + (noise() - 0.5) * 0.23
        shade = 0.68 + 0.24 * fleck[row * 4 + Math.floor(col / 64)] + speckle
        if (joint === 0) shade *= 0.53
        if (joint === 1 && (y % 32 === 1 || col % 64 === 1)) shade *= 1.19
      }
      const k = (n * y + x) * 4
      data[k] = data[k + 1] = data[k + 2] = Math.min(255, Math.round(255 * shade))
      data[k + 3] = 255
    }
  }
  const map = new T.DataTexture(data, n, n)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return new T.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: timber ? 0.005 : 0.019,
    roughness: timber ? 0.59 : 0.82,
    side: T.DoubleSide,
    vertexColors: true,
  })
}

function peg(b, x, y, z, r, h, color, capped = true) {
  const edge = (i, yy) => [x + r * Math.sin((i * pi) / 4), yy, z + r * Math.cos((i * pi) / 4)]
  for (let i = 0; i < 8; i++) {
    const top = edge(i, y + h),
      next = edge(i + 1, y + h)
    b.quad('iron', color, edge(i, y), edge(i + 1, y), next, top)
    if (capped) b.quad('iron', color, [x, y + h, z], top, next, next)
  }
}

// Ribbed silk lantern hung just above a short, brass-banded mooring bollard.
function lantern(b, x, z) {
  peg(b, x, -0.14, z, 0.093, 0.79, dark, false)
  peg(b, x, 0.54, z, 0.113, 0.045, brass, false)
  peg(b, x, 0.63, z, 0.175, 0.038, dark)
  peg(b, x, 1.014, z, 0.168, 0.047, dark)
  peg(b, x, 1.06, z, 0.071, 0.065, brass)
  const section = [
    [0.66, 0.112],
    [0.73, 0.17],
    [0.84, 0.181],
    [0.965, 0.161],
    [1.02, 0.117],
  ]
  const point = ([y, r], i) => [x + r * Math.sin((i * pi) / 6), y, z + r * Math.cos((i * pi) / 6)]
  for (let j = 1; j < section.length; j++)
    for (let i = 0; i < 12; i++) {
      const lo = section[j - 1],
        hi = section[j]
      const color = j === 1 || j === 4 ? 0x925426 : i % 2 ? 0xe4ac4f : 0xf3c66d
      b.quad('light', color, point(lo, i), point(lo, i + 1), point(hi, i + 1), point(hi, i))
    }
}

function ivy(b, x, z, s, rand) {
  for (let k = 0; k < 5; k++) {
    const len = 4 + Math.floor(rand() * 10)
    const offset = z + (k - 2) * 0.114
    for (let j = 0; j < len; j++) {
      const y = 0.08 - j * 0.054
      const u = x + s * (0.105 + 0.12 * Math.sin((j / len) * pi) + 0.025 * k)
      const v = offset + 0.083 * Math.sin(0.65 * j + k)
      const tip = v + (j % 2 ? 1 : -1) * (0.053 + rand() * 0.078)
      const tint = [0x637328, 0x86963c, 0x546327, 0x90a43d][Math.floor(rand() * 4)]
      b.quad(
        'leaf',
        tint,
        [u, y, v],
        [u + s * 0.03, y + 0.012, tip],
        [u + s * 0.074, y - 0.05, tip],
        [u + s * 0.03, y - 0.085, v],
      )
    }
  }
}

function lilies(b, x, z, rand) {
  // Air gaps between the pads let the moving water and reflections show
  // through. Vary their heights slightly, just above the wave decals.
  for (let i = 0; i < 16; i++) {
    const angle = 2.4 * i,
      spread = Math.sqrt(i) * 0.36
    const px = x + Math.sin(angle) * spread,
      pz = z + Math.cos(angle) * spread
    if (!isWater(px, pz)) continue
    const y = -0.717 + rand() * 0.018
    const r = 0.13 + rand() * 0.135
    const col = [0x496c37, 0x7b953a, 0x727d29, 0x628433][Math.floor(rand() * 4)]
    const rim = (j) => [
      px + r * Math.sin(angle + j * 0.58),
      y + 0.009 * Math.sin(j * 1.8),
      pz + r * Math.cos(angle + j * 0.58),
    ]
    for (let j = 0; j < 10; j++) {
      const p = rim(j + 1)
      b.quad('leaf', col, [px, y - 0.01, pz], rim(j), p, p)
    }
    if (i % 7) continue
    const flower = (a, h, w) => [px + w * Math.sin(a), y + h, pz + w * Math.cos(a)]
    for (let j = 0; j < 11; j++) {
      const a = (2 * pi * j) / 11
      const tip = flower(a, j % 2 ? 0.08 : 0.115, j % 2 ? 0.12 : 0.085)
      b.quad(
        'leaf',
        j % 2 ? 0xe68d9b : 0xffdee2,
        flower(a, 0.018, 0.007),
        flower(a - 0.38, 0.06, 0.069),
        tip,
        flower(a + 0.38, 0.06, 0.069),
      )
    }
    peg(b, px, y, pz, 0.03, 0.066, 0xeda936)
  }
}

// Each bank station carries an inward unit normal. Use equal arc lengths
// on either side for the tangent so planks fan out gently at sharp bends.
function waterside() {
  const pts = islandBanks.map((p) => [p.left, p.z])
  for (const p of islandBanks.slice(1, -1).reverse()) pts.push([p.right, p.z])
  const get = (i) => pts[(i + pts.length) % pts.length]
  function along(i, step) {
    let remain = 4
    for (;;) {
      const [x, z] = get(i),
        [u, v] = get(i + step)
      const span = Math.hypot(x - u, z - v)
      if (remain <= span) return [x + ((u - x) * remain) / span, z + ((v - z) * remain) / span]
      remain -= span
      i += step
    }
  }
  return pts.map(([x, z], i) => {
    const [a, b] = along(i, -1),
      [c, d] = along(i, 1)
    const len = Math.hypot(d - b, c - a)
    return { x, z, nx: (d - b) / len, nz: (a - c) / len }
  })
}

// In this frame +X is inland, +Z follows the quay. Keep steps, mooring
// ropes and the entire skiff in that same frame, even on a diagonal bank.
function atBank(b, p) {
  b.x = p.x
  b.z = p.z
  b.axis = [p.nx, -p.nz]
}

function foundation(b, buildings, rand) {
  // Match every shoreline breakpoint in the collision surface, including
  // the two triangular caps. Only one elevation layer covers the island.
  for (let i = 1; i < islandBanks.length; i++) {
    const a = islandBanks[i - 1],
      c = islandBanks[i]
    const pts = [
      [a.left, 0, a.z],
      [c.left, 0, c.z],
      [c.right, 0, c.z],
      [a.right, 0, a.z],
    ]
    if (a.left === a.right) pts.pop()
    if (c.left === c.right) pts.splice(1, 1)
    const [p, q, r, t = r] = pts
    b.quad(
      'court',
      0xffffff,
      p,
      q,
      r,
      t,
      pts.flatMap(([x, , z]) => [x, z]),
    )
  }

  const bank = waterside(),
    landings = [-950, -902, -858]
  const boats = landings.map((z) => bank.find((p) => p.z === z))
  let length = 0,
    nextLamp = 3,
    bollard = 0
  for (let i = 0; i < bank.length; i++) {
    const a = bank[i],
      c = bank[(i + 1) % bank.length]
    const span = Math.hypot(c.x - a.x, c.z - a.z)
    const section = (p, w, y) => [p.x + p.nx * w, y, p.z + p.nz * w]
    // Carry the same running bond through the bends. Between the -0.75 m
    // waterline and the projecting coping are three 1.08 × 0.234 m courses.
    const u0 = length / 4.32,
      u1 = (length + span) / 4.32
    for (const [y, top, offset, color] of [
      [-1.36, -0.708, 0, 0x819889],
      [-0.708, -0.516, 0, 0xb1bbb4],
      [-0.516, -0.282, 0, 0xd9dad4],
      [-0.282, -0.048, 0, 0xe5e5df],
      [-0.048, 0.029, -0.078, 0xfffef4],
    ]) {
      const v0 = (y + 0.75) / 1.872,
        v1 = (top + 0.75) / 1.872
      b.quad(
        'stone',
        color,
        section(a, offset, y),
        section(a, offset, top),
        section(c, offset, top),
        section(c, offset, y),
        [u0, v0, u0, v1, u1, v1, u1, v0],
      )
    }
    b.quad(
      'iron',
      0x595f57,
      section(a, 0, -0.048),
      section(c, 0, -0.048),
      section(c, -0.078, -0.048),
      section(a, -0.078, -0.048),
    )
    b.quad(
      'iron',
      slate,
      section(a, -0.078, 0.029),
      section(c, -0.078, 0.029),
      section(c, 0.19, 0.029),
      section(a, 0.19, 0.029),
    )
    b.quad(
      'iron',
      dark,
      section(a, 1.78, 0.016),
      section(c, 1.78, 0.016),
      section(c, 1.89, 0.016),
      section(a, 1.89, 0.016),
    )
    const boards = Math.ceil(span / 0.26)
    const deck = (t, w) => [
      T.MathUtils.lerp(a.x + a.nx * w, c.x + c.nx * w, t),
      0.018,
      T.MathUtils.lerp(a.z + a.nz * w, c.z + c.nz * w, t),
    ]
    for (let j = 0; j < boards; j++) {
      const t0 = (j + 0.017) / boards,
        t1 = (j + 0.983) / boards,
        v = rand()
      const color = [0x987452, 0xaf8361, 0xa17b5a, 0xb7906d][Math.floor(rand() * 4)]
      b.quad('wood', color, deck(t0, 0.15), deck(t0, 1.79), deck(t1, 1.79), deck(t1, 0.15), [
        0,
        v,
        0.85,
        v + 0.23,
      ])
    }
    length += span
  }

  length = 0
  for (const [i, p] of bank.entries()) {
    const c = bank[(i + 1) % bank.length]
    length += Math.hypot(c.x - p.x, c.z - p.z)
    if (islandBridges.some((g) => Math.abs(g.x - p.x) < g.w / 2 + 2 && Math.abs(g.z - p.z) < g.d / 2 + 2.5))
      continue
    if (boats.some((q) => Math.hypot(p.x - q.x, p.z - q.z) < 4.1)) continue
    atBank(b, p)
    if (length >= nextLamp && !buildings.some((h) => touches(h.ring, p.x, p.z, 2.25))) {
      // Light every third mooring. Keep the spacing sequence independent
      // of the light count so the ivy, lilies and court planting stay put.
      if (bollard++ % 3 === 0) {
        lantern(b, 0.22, 0)
        b.quad(
          'spill',
          0xffbc58,
          [0.23, 0.036, -1.55],
          [1.84, 0.036, -1.55],
          [1.84, 0.036, 1.55],
          [0.23, 0.036, 1.55],
          [0, -1, 1, 1],
        )
      } else peg(b, 0.22, -0.14, 0, 0.093, 0.48, dark)
      nextLamp = length + 12 + 5 * rand()
    }
    if (rand() < 0.17) ivy(b, 0, 0, -1, rand)
  }
  for (const p of boats) {
    atBank(b, p)
    landing(b)
  }
  b.x = b.z = 0
  b.face(0)
}

// Short curved ropes are outside the walkable bridge, leaving the deck open.
function rope(b, x0, z0, x1, z1, h, sag) {
  function point(t, lift = 0) {
    return [x0 + (x1 - x0) * t, h + lift - sag * 4 * t * (1 - t), z0 + (z1 - z0) * t]
  }
  for (let i = 0; i < 6; i++) {
    const a = i / 6,
      d = (i + 1) / 6
    b.quad('iron', 0x8f7250, point(a), point(d), point(d, 0.03), point(a, 0.03))
  }
}

function crossings(b, rand) {
  for (const bridge of islandBridges) {
    // Planks and fittings share a local +X axis pointing to the mainland.
    const vertical = bridge.d > bridge.w
    b.x = bridge.x
    b.z = bridge.z
    b.face(vertical ? 1 : 0)
    const w = Math.max(bridge.w, bridge.d),
      d = Math.min(bridge.w, bridge.d),
      from = -w / 2,
      to = w / 2
    b.box(0, -0.092, 0, w, 0.226, d, dark)
    const planks = Math.ceil(w / 0.235)
    for (let i = 0; i < planks; i++) {
      const a = from + (w * (i + 0.021)) / planks,
        c = from + (w * (i + 0.979)) / planks
      const shade = [0x9b7050, 0x977354, 0xac805c, 0x986744][Math.floor(rand() * 4)]
      const v = rand()
      b.quad(
        'wood',
        shade,
        [a, 0.033, -d / 2],
        [a, 0.033, d / 2],
        [c, 0.033, d / 2],
        [c, 0.033, -d / 2],
        [0, v, d / 2.6, v + 0.18],
      )
    }
    // Both post lines need open water. Leave the timber deck level at
    // the landings and stop all raised fittings before the track.
    const open = (u) =>
      [-1, 1].every((side) => {
        const v = side * (d / 2 + 0.14)
        const x = b.x + (vertical ? v : u),
          z = b.z + (vertical ? -u : v)
        return isLake(x, z) && !isIsland(x, z) && trackGap(x, z) > 2.86
      })
    let a = from,
      c = to
    while (a < to && !open(a)) a += 0.125
    while (c > a && !open(c)) c -= 0.125
    a += 0.3
    c -= 0.18
    const spans = Math.max(1, Math.ceil((c - a) / 3.8))
    const pitch = (c - a) / spans
    for (let i = 1; i < spans; i += 2) {
      const px = a + i * pitch
      b.box(px, -0.31, 0, 0.29, 0.23, d + 0.56, dark, 'wood')
      b.box(px, 0.038, 0, 0.091, 0.011, d - 0.11, 0x73523c)
      for (const side of [-1, 1]) b.box(px, 0.046, side * (d / 2 - 0.48), 0.096, 0.009, 0.16, 0xc89c61)
    }
    for (const side of [-1, 1]) {
      const edge = side * (d / 2 + 0.122)
      b.box(0, -0.113, edge, w, 0.316, 0.275, cedar, 'wood')
      b.box(0, 0.045, edge, w, 0.012, 0.046, brass)
      b.box(0, -0.156, edge + 0.142 * side, w, 0.073, 0.021, dark)
      b.box(0, 0.036, edge - side * 0.6, w - 0.21, 0.005, 0.063, 0x593d2c)
      b.box(0, 0.036, edge - side * 0.66, w - 0.21, 0.005, 0.025, 0xd0a374)
      for (let i = 1; i < planks; i += 2) {
        const px = from + (w * (i + 0.5)) / planks,
          pz = edge - side * 0.16
        b.quad(
          'iron',
          0x332816,
          [px - 0.013, 0.036, pz - 0.013],
          [px - 0.013, 0.036, pz + 0.013],
          [px + 0.013, 0.036, pz + 0.013],
          [px + 0.013, 0.036, pz - 0.013],
        )
      }
      for (let i = 0; i <= spans; i++) {
        const px = a + i * pitch
        const lit = i === 0 || i === spans || (i % 4 === 0 && spans - i > 1)
        peg(b, px, -1.16, edge, 0.131, 1.8, dark, false)
        peg(b, px, 0.481, edge, 0.142, 0.044, brass, false)
        peg(b, px, 0.62, edge, 0.151, 0.046, lit ? dark : 0xb6935b)
        if (lit) {
          lantern(b, px, edge)
          b.quad(
            'spill',
            0xffae55,
            [px - 2, 0.057, edge],
            [px + 2, 0.057, edge],
            [px + 2, 0.057, edge - side * 2.32],
            [px - 2, 0.057, edge - side * 2.32],
            [-1, 0, 1, 1],
          )
        }
        if (i > 0) {
          rope(b, px - pitch, edge, px, edge, 0.548, 0.144)
          b.box(px - pitch / 2, 0.185, edge, pitch - 0.18, 0.084, 0.083, 0x7e5134, 'wood')
        }
      }
    }
    b.box(from + 0.05, 0.022, 0, 0.1, 0.048, d, brass)
    b.box(to - 0.05, 0.022, 0, 0.1, 0.048, d, brass)
  }
  b.x = b.z = 0
  b.face(0)
}

// Lacquered Jiangnan skiff with flared gunwales, bent bamboo ribs and two
// separate half-barrel covers. Its shallow draught keeps the hull on the lake.
function skiff(b, x, z) {
  const hull = (t, s, y, w) => [x + s * w * (1 - 0.94 * t ** 4), y + 0.19 * t ** 4, z + 3.15 * t]
  for (let i = -12; i < 12; i++) {
    const a = i / 12,
      c = (i + 1) / 12
    for (const s of [-1, 1]) {
      for (const [lo, hi, sw, tw, color] of [
        [-0.91, -0.54, 0.49, 0.69, 0x3e241c],
        [-0.54, -0.499, 0.69, 0.72, 0xb64023],
        [-0.499, -0.457, 0.72, 0.74, 0xc3955e],
        [-0.457, -0.384, 0.74, 0.73, 0x392d23],
      ]) {
        b.quad('iron', color, hull(a, s, lo, sw), hull(c, s, lo, sw), hull(c, s, hi, tw), hull(a, s, hi, tw))
      }
    }
    b.quad(
      'wood',
      0xc58c53,
      hull(a, -1, -0.419, 0.735),
      hull(c, -1, -0.419, 0.735),
      hull(c, 1, -0.419, 0.735),
      hull(a, 1, -0.419, 0.735),
    )
  }
  for (const dz of [-0.86, 0.86]) {
    const hood = (j, t, r) => [
      x + Math.cos((j * pi) / 14) * r,
      -0.39 + 0.91 * Math.sin((j * pi) / 14) * r,
      z + dz + t,
    ]
    for (let j = 0; j < 14; j++) {
      b.quad(
        'iron',
        j % 2 ? 0x514433 : 0x393834,
        hood(j, -0.69, 0.72),
        hood(j + 1, -0.69, 0.72),
        hood(j + 1, 0.69, 0.72),
        hood(j, 0.69, 0.72),
      )
      for (const t of [-0.68, -0.34, 0, 0.34, 0.68]) {
        b.quad(
          'iron',
          0xab8151,
          hood(j, t - 0.018, 0.738),
          hood(j + 1, t - 0.018, 0.738),
          hood(j + 1, t + 0.018, 0.738),
          hood(j, t + 0.018, 0.738),
        )
      }
    }
  }
  for (const k of [-1, 1]) {
    b.box(x, -0.313, z + k * 2.13, 1.1, 0.054, 0.27, cedar, 'wood')
    for (const side of [-1, 1]) b.box(x + side * 0.42, -0.38, z + k * 2.13, 0.064, 0.093, 0.205, dark)
    peg(b, x, -0.39, z + k * 2.58, 0.07, 0.247, brass)
    const join = hull(k, -1, -0.384, 0.73)
    b.quad('iron', dark, join, hull(k, 1, -0.384, 0.73), hull(k, 1, -0.91, 0.49), hull(k, -1, -0.91, 0.49))
  }
  // A small shaded light on the forward thwart picks out the mooring.
  peg(b, x + 0.29, -0.32, z - 2.13, 0.052, 0.405, dark, false)
  peg(b, x + 0.29, 0.062, z - 2.13, 0.117, 0.025, brass)
  for (let j = 0; j < 8; j++) {
    const rim = (i, y) => [
      x + 0.29 + 0.091 * Math.cos((i * pi) / 4),
      y,
      z - 2.13 + 0.091 * Math.sin((i * pi) / 4),
    ]
    b.quad(
      'light',
      j % 2 ? 0xf2ad56 : 0xffc16d,
      rim(j, 0.086),
      rim(j + 1, 0.086),
      rim(j + 1, 0.31),
      rim(j, 0.31),
    )
  }
  peg(b, x + 0.29, 0.31, z - 2.13, 0.117, 0.046, dark)
  b.box(x - 0.51, -0.32, z, 0.042, 0.044, 3.95, 0xcc8f48)
  b.box(x - 0.51, -0.32, z + 2.13, 0.135, 0.037, 0.42, 0xad763d)
}

function landing(b) {
  const edge = 0,
    z = 0
  for (let j = 0; j < 4; j++) {
    const x = edge - 0.13 - j * 0.23,
      y = -0.076 - j * 0.127
    b.box(x, y, z, 0.26, 0.18, 2.75, 0xbcb39d, 'stone')
  }
  for (const s of [-1, 1]) {
    const v = z + 1.47 * s
    peg(b, edge - 1, -1.28, v, 0.117, 1.56, dark)
    peg(b, edge - 1, 0.22, v, 0.127, 0.058, brass)
    rope(b, edge - 1, v, edge - 1.86, z + s * 2.58, -0.173, 0.195)
  }
  skiff(b, edge - 1.86, z)
}

export function buildIsland(scene, buildings) {
  const island = new T.Group()
  island.name = '水镇 · 石埠木桥'
  const b = new Block()
  b.x = 0
  b.z = 0
  b.face(0)
  let seed = 890
  const rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296
  foundation(b, buildings, rand)
  crossings(b, rand)
  for (const z of [-967, -937, -922, -910, -881, -866, -835]) {
    const bank = islandBanks.find((p) => p.z === z)
    lilies(b, bank.left - 1.71, z, rand)
    if (z < -835) lilies(b, bank.right + 1.84, z, rand)
  }
  const stone = surface(false)
  const court = courtPaving(b, buildings, stone.map, rand)
  b.addTo(island, {
    court,
    stone,
    wood: surface(true),
    iron: new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.63 }),
    leaf: new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
    light: lampPaper(),
    spill: lamplight(),
    trim: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.73 }),
  })
  for (const mesh of island.children) {
    mesh.name = mesh.name.replace('campus-', '水镇 · ')
    if (mesh.material.transparent) mesh.castShadow = mesh.receiveShadow = false
  }
  scene.add(island)
  return island
}

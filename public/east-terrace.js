import { align, course, deck, fascia, outline, setback } from './rooflines.js'
import { terrainAt } from './terrain.js'
import { lawnBand, lawnWidth, slopeBand, slopeWidth } from './east-site.js'

// A shallow blue inlay on a pale stone bed. Each cross-section follows the
// local grade. On the upper lawn the same detail sits on a horizontal plane.
function inlay(b, [[ax, az], [cx, cz]], width, level) {
  const dx = cx - ax,
    dz = cz - az,
    span = Math.hypot(dx, dz),
    n = Math.ceil(span / 1.55)
  const point = (i, s, dy) => {
    const x = ax + (dx * i) / n - (s * dz) / span,
      z = az + (dz * i) / n + (s * dx) / span
    const y = level ?? terrainAt(x, z) - b.offsetY
    return [x, y + dy, z]
  }
  function strip(material, color, i, j, left, right, h) {
    b.quad(material, color, point(i, left, h), point(i, right, h), point(j, right, h), point(j, left, h))
  }
  b.face(0)
  b.x = b.z = 0
  const r = width / 2
  for (let i = 0; i < n; i++) {
    strip('trim', 0xd6cfc0, i, i + 1, -r, r, 0.12)
    for (const s of [-1, 1]) {
      const outer = s * r
      b.quad(
        'metal',
        0x667277,
        point(i, outer, -0.07),
        point(i, outer, 0.12),
        point(i + 1, outer, 0.12),
        point(i + 1, outer, -0.07),
      )
      const begin = s < 0 ? -r + 0.16 : 0.045,
        end = s < 0 ? -0.045 : r - 0.16
      strip('roofGlass', (i + s) % 4 === 0 ? 0x547988 : 0x315b71, i + 0.03, i + 0.97, begin, end, 0.157)
    }
  }
  for (const i of [0, n])
    b.quad('metal', 0x817769, point(i, -r, -0.07), point(i, -r, 0.12), point(i, r, 0.12), point(i, r, -0.07))
}

export function gardenRoof(b, lot) {
  const plan = outline(lot.ring),
    h = lot.h
  // Retain the capsule outline. A battered stone toe gives way to two
  // courses of turf and a narrow coping below the blue strip.
  course(b, plan, [0, 0], [0, 0.32], 0x8e8274, 'stone', 2.4)
  course(b, plan, [0, 0.32], [-0.15, 0.47], 0xe6dcc6, 'stone')
  course(b, plan, [-0.15, 0.47], [-0.62, 1.68], 0xcab999, 'stone', 2.25)
  course(b, plan, [-0.62, 1.68], [-0.62, 1.87], 0x887965, 'stone')
  course(b, plan, [-0.62, 1.87], [-0.94, 1.95], 0xede4d0, 'stone')
  course(b, plan, [-0.94, 1.95], [-1.68, h - 0.68], 0x82ae5d, 'lawn', 4.2)
  course(b, plan, [-1.68, h - 0.68], [-1.68, h - 0.56], 0xcfc6b0, 'stone')
  course(b, plan, [-1.68, h - 0.56], [-2.3, h - 0.16], 0xb0d27e, 'lawn', 4.2)
  deck(b, outline(setback(plan, 2.3)), h - 0.16, 0x9cd574, 'lawn', 7.2)
  inlay(b, lawnBand, lawnWidth, h - 0.16)
  inlay(b, slopeBand, slopeWidth)
}

// The four exterior views show paired blue-grey strips at the parapet and
// low screened boxes behind them. Their spacing is a visual approximation.
function roofBand(b, x, y, z, count) {
  const pitch = 2.76,
    span = count * pitch
  for (const sign of [-1, 1]) {
    const v = z + sign * 1.04
    b.box(x, y + 0.08, v, span + 0.08, 0.19, 2.04, 0x656f70, 'metal')
    for (let i = 0; i < count; i++) {
      const u = x + (i - (count - 1) / 2) * pitch
      b.box(u, y + 0.21, v, pitch - 0.071, 0.11, 1.93, i % 4 === 0 ? 0x567180 : 0x354f63, 'roofGlass')
      b.box(u, y + 0.282, v, 0.042, 0.042, 1.96, 0xb5b8b2, 'metal')
    }
  }
}

function roofBox(b, x, y, z) {
  b.box(x, y + 0.12, z, 6.65, 0.32, 4.27, 0x767971, 'metal')
  b.box(x, y + 0.51, z, 6.34, 0.6, 4, 0xbcb9aa)
  b.box(x, y + 0.86, z, 6.44, 0.11, 4.15, 0xe4dfce)
  for (const side of [-1, 1]) {
    const u = x + side * 1.52
    const rim = (a, r) => [u + r * Math.sin(a), y + 0.94, z + r * Math.cos(a)]
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8,
        d = ((k + 1) * Math.PI) / 8
      const center = rim(a, 0)
      b.quad('metal', 0x394044, rim(a, 1.02), rim(d, 1.02), center, center)
      b.quad('metal', 0x918e85, rim(a, 1.02), rim(d, 1.02), rim(d, 1.14), rim(a, 1.14))
    }
    for (let j = -3; j <= 3; j++)
      b.box(u + 0.245 * j, y + 0.958, z, 0.048, 0.025, 2 * Math.sqrt(1 - 0.06 * j * j), 0x667070, 'metal')
  }
}

export function parkHall(b, lot) {
  const plan = outline(lot.ring)
  const h = lot.h,
    cap = h - 0.98,
    shoulder = 5.57
  // Keep the original terrain, including the road beyond the short wall.
  // The stone base rises with the bank, so a recessed window never starts
  // below the local ground and the shell is continuous under the grass.
  course(b, plan, [0, -0.15], [0, cap], 0xdfd1b6, 'stone', 3.15)
  for (const edge of plan.edges) {
    align(b, edge)
    const count = Math.max(2, Math.round(edge.length / 4.26))
    const pitch = edge.length / count
    const [c, s] = b.axis
    const ground = (u) => terrainAt(b.x + c * u, b.z - s * u) - b.offsetY
    for (let i = 0; i < count; i++) {
      const a = i * pitch - edge.length / 2,
        u = a + pitch / 2
      const sill = Math.max(ground(a), ground(u), ground(a + pitch)) + 0.34
      for (const [lo, high] of [
        [0.96, shoulder - 0.26],
        [shoulder + 0.19, cap - 0.34],
      ]) {
        const low = Math.max(lo, sill)
        if (high - low < 1.18) continue
        const mid = (low + high) / 2,
          width = pitch - 0.36
        b.panel(u, mid, 0.045, width, high - low, 0x425961, 'roofGlass')
        b.box(u, mid, 0.12, 0.084, high - low, 0.126, 0x998d75, 'metal')
        b.box(u, high - 0.71, 0.106, width, 0.087, 0.127, 0x998d75, 'metal')
        b.box(u, low - 0.05, 0.14, width + 0.13, 0.105, 0.29, 0xcfc4ac)
      }
      const height = cap - sill + 0.3
      b.post(
        a + 0.021,
        cap - height / 2,
        0.002,
        i % 3 === 0 ? 0.385 : 0.297,
        height,
        0.328,
        0xeee3cc,
        'stone',
      )
    }
  }
  fascia(b, plan, shoulder, 0.33, 0.39, 0xd4c6ab, 0xa59b86)
  fascia(b, plan, cap - 0.19, 0.36, 0.53, 0xefe2c8, 0x9a927f)
  course(b, plan, [0, cap], [0, cap + 0.56], 0xa99d85, 'stone')
  course(b, plan, [0, cap + 0.56], [-0.44, cap + 0.56], 0xeee4ce)
  course(b, plan, [-0.44, cap + 0.56], [-0.44, cap], 0x8d857b)
  deck(b, outline(setback(plan, 0.44)), cap, 0xadaea7, 'trim')
  align(b, plan.longest)
  roofBand(b, 0, cap, -6.15, 26)
  roofBand(b, 6, cap, -28.2, 8)
  for (const u of [-27, -9, 10, 28]) roofBox(b, u, cap, -17.2)
}

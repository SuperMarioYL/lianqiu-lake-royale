import * as T from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

export const sides = [-1, 1]
export const { smoothstep } = T.MathUtils
const { lerp } = T.MathUtils
const { PI, cos, sin } = Math
const spheres = new Map()
const rounded = (a, e) => Math.sign(a) * Math.pow(Math.abs(a), e)
const density = (b, n) => Math.max(6, Math.round((n * (b.fine ? 1 : b.medium ? 0.55 : 0.275)) / 2) * 2)

// Join the UV seam and both poles before computing normals on the
// assembled skin. Flattened eyes and cheeks need a continuous highlight.
export function oval(b, color, surface, center, radii, rotation = [], count = 20) {
  const n = density(b, count)
  if (!spheres.has(n)) {
    const sphere = new T.SphereGeometry(1, n, n / 2)
    spheres.set(n, mergeVertices(sphere.deleteAttribute('normal').deleteAttribute('uv')))
  }
  const [x = 0, y = 0, z = 0] = rotation
  b.shape(spheres.get(n), color, surface, ...center, ...radii, x, y, z)
}

// Section format [height, X radius, Z radius, Z offset, X offset].
// Interpolate each section with the same cubic parameter so the silhouette
// stays smooth across a shoulder, bulging waist or turned-up hem.
function section(rows, i, t) {
  const a = rows[Math.max(0, i - 1)],
    b = rows[i]
  const c = rows[i + 1],
    d = rows[Math.min(rows.length - 1, i + 2)]
  const out = []
  for (let j = 0; j < 5; j++) {
    const v = b[j] || 0,
      w = c[j] || 0
    const m = 0.5 * (w - (a[j] || 0)),
      n = 0.5 * ((d[j] || 0) - v)
    out[j] = lerp(v, w, t * t * (3 - 2 * t)) + t * (1 - t) * (m * (1 - t) - n * t)
  }
  return out
}

function sections(rows, steps) {
  const samples = []
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < steps; j++) samples.push(section(rows, i, j / steps))
  }
  samples.push(rows.at(-1))
  return samples
}

// Interpolate within the sampled profile instead of stretching the surface
// when a seam slopes down at the temples or changes direction at the chest.
function atHeight(profile, y) {
  const i = profile.findIndex((row) => row[0] >= y)
  if (i < 0) return profile.at(-1)
  const b = profile[i]
  if (!i || b[0] === y) return b
  const a = profile[i - 1]
  const t = (y - a[0]) / (b[0] - a[0])
  return [y, ...[1, 2, 3, 4].map((k) => lerp(a[k] || 0, b[k] || 0, t))]
}

// Fit facial features onto the curved front of a round section. A small
// lens can follow this surface without projecting like a separate sphere.
export function frontDepth(rows) {
  const samples = sections(rows, 4)
  return (x, y) => {
    const [, w, d, center = 0] = atHeight(samples, y)
    return center - d * Math.sqrt(Math.max(0, 1 - (x / w) ** 2))
  }
}

// A pleated hem is star-shaped but not convex. A fan starting at the rim
// would leave triangles sticking out between the folds.
export function closeRing(b, first, count, top) {
  const center = b.xyz.length / 3
  const p = new T.Vector3()
  for (let i = first * 3; i < (first + count) * 3; i += 3) {
    p.x += b.xyz[i]
    p.y += b.xyz[i + 1]
    p.z += b.xyz[i + 2]
  }
  b.vertex(p.x / count, p.y / count, p.z / count)
  // Keep the cap in the end joint's frame, including when the arm bends.
  for (const a of [b.skin, b.weights, b.finish]) a.copyWithin(4 * center, 4 * first, 4 * first + 4)
  b.colors.copyWithin(3 * center, 3 * first, 3 * first + 3)
  for (let j = 0; j < count; j++) {
    const i = first + j,
      next = first + ((j + 1) % count)
    if (top) b.index.push(center, i, next)
    else b.index.push(center, next, i)
  }
}

// Sample both sides of each colour boundary so the colours only blend
// across a narrow seam. Keep the order of the original folded sections.
function withSeams(samples, seams, gap, profile) {
  const source = profile ?? samples
  if (!seams?.length) return source
  const out = []
  for (let i = 0; i < samples.length; i++) {
    const current = samples[i]
    if (i) {
      for (const edge of seams) {
        if (samples[i - 1] >= edge || edge > current) continue
        for (const value of [edge - gap, edge + gap]) {
          out.push(profile ? atHeight(profile, value) : value)
        }
      }
    }
    if (seams.every((e) => Math.abs(current - e) > gap)) out.push(source[i])
  }
  return out
}

export function sculpt(b, color, surface, rows, options = {}) {
  const { count = 32, exponent = 1, shape, skin, seams, edges, height } = options
  const steps = b.fine ? (options.steps ?? 3) : b.medium ? 2 : 1
  const profile = sections(rows, steps)
  const rings = withSeams(
    profile.map((r) => r[0]),
    seams,
    0.00065,
    profile,
  )
  const divisions = density(b, count)
  const angles = withSeams(
    Array.from({ length: divisions }, (_, j) => (j * 2 * PI) / divisions),
    edges,
    0.003,
  )
  const n = angles.length
  const start = b.xyz.length / 3
  const p = new T.Vector3()
  b.paint(color, surface)
  for (const [i, row] of rings.entries()) {
    const level = row[0]
    for (let j = 0; j < n; j++) {
      const a = angles[j]
      const h = height ? height(level, a) : level
      const [y, w, d, z = 0, x = 0] = h === level ? row : atHeight(profile, h)
      p.set(x + w * rounded(sin(a), exponent), y, z + d * rounded(cos(a), exponent))
      const shade = shape?.(p, a, level) ?? 1
      b.vertex(p.x, p.y, p.z, shade)
      skin?.(p, a)
      if (i) {
        const v = start + (i - 1) * n + j
        const next = j === n - 1 ? v + 1 - n : v + 1
        b.index.push(v, next, v + n, next, next + n, v + n)
      }
    }
  }
  closeRing(b, start, n, false)
  closeRing(b, start + (rings.length - 1) * n, n, true)
}

// The radii of a swept strand vary along its length. Build perpendicular
// sections by transporting the initial frame down the spine.
export function sweep(b, color, surface, controls, count = 16, shade) {
  const curve = new T.CatmullRomCurve3(controls.map(([x, y, z]) => new T.Vector3(x, y, z)))
  const n = density(b, count)
  const steps = (controls.length - 1) * (b.fine ? 4 : b.medium ? 2 : 1)
  const p = new T.Vector3(),
    center = new T.Vector3()
  const tangent = curve.getTangent(0)
  const right = new T.Vector3(Math.abs(tangent.x) > 0.9 ? 0 : 1, Math.abs(tangent.x) > 0.9 ? 1 : 0, 0)
  const radial = new T.Vector3()
  const start = b.xyz.length / 3
  b.paint(color, surface)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      row = t * (controls.length - 1)
    const k = Math.min(controls.length - 2, Math.floor(row))
    const r = lerp(controls[k][3], controls[k + 1][3], row - k)
    curve.getPoint(t, center)
    curve.getTangent(t, tangent)
    radial.crossVectors(right, tangent).normalize()
    right.crossVectors(tangent, radial).normalize()
    for (let j = 0; j < n; j++) {
      const a = (j * 2 * PI) / n
      p.copy(center)
        .addScaledVector(right, sin(a) * r)
        .addScaledVector(radial, cos(a) * r)
      b.vertex(p.x, p.y, p.z, shade?.(t) ?? 1)
      if (i) {
        const u = start + (i - 1) * n + j,
          v = j === n - 1 ? u + 1 - n : u + 1
        b.index.push(u, v, u + n, v, v + n, u + n)
      }
    }
  }
  closeRing(b, start, n, false)
  closeRing(b, start + steps * n, n, true)
}

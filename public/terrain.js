// The height fields are immutable for the lifetime of a map. The server
// and worker run the exact same solver, including the flat building pads.
async function terrain() {
  if (typeof Worker === 'undefined' || typeof window === 'undefined') return import('./terrain-field.js')
  let worker
  try {
    worker = new Worker(new URL('./terrain-worker.js', import.meta.url), { type: 'module' })
    return await new Promise((resolve, reject) => {
      worker.onmessage = (e) => resolve(e.data)
      worker.onerror = reject
    })
  } catch {
    // Some embedded browsers block module workers.
    return import('./terrain-field.js')
  } finally {
    worker?.terminate()
  }
}

const { fields, levels } = await terrain()
export { fields }
const step = fields[0].step

export function buildingLevel(lot) {
  return levels[lot.index] || 0
}
export function terrainAt(x, z) {
  const f = z > 0 ? fields[0] : fields[1]
  if (x <= f.left || x >= f.right || z <= f.top || z >= f.bottom) return 0
  const u = (x - f.left) / step,
    v = (z - f.top) / step
  const i = Math.floor(u),
    j = Math.floor(v)
  const p = u - i,
    q = v - j,
    k = i + f.w * j,
    y = f.y
  if (p + q <= 1) return y[k] * (1 - p - q) + y[k + 1] * p + y[k + f.w] * q
  return y[k + 1] * (1 - q) + y[k + f.w] * (1 - p) + y[k + f.w + 1] * (p + q - 1)
}

// A straight segment is linear between its crossings with the three families
// of mesh edges (x, z and x+z). Interpolating the height difference across
// each interval gives exact camera clearance, including a grazing approach.
function nextEdge(v, rate) {
  if (Math.abs(rate) < 1e-10) return Infinity
  const cell = rate > 0 ? Math.floor(v / step) + 1 : Math.ceil(v / step) - 1
  return (step * cell - v) / rate
}
export function terrainLimit(x, y, z, dx, dy, dz, limit) {
  const u = x + dx * limit,
    v = z + dz * limit
  if (Math.min(y, y + dy * limit) > 13.5 || Math.max(y, y + dy * limit) < 0) return limit
  if (
    !fields.some(
      (f) =>
        Math.max(x, u) > f.left &&
        Math.min(x, u) < f.right &&
        Math.max(z, v) > f.top &&
        Math.min(z, v) < f.bottom,
    )
  )
    return limit
  const sx = step / Math.abs(dx),
    sz = step / Math.abs(dz),
    sd = step / Math.abs(dx + dz)
  let tx = nextEdge(x, dx),
    tz = nextEdge(z, dz),
    td = nextEdge(x + z, dx + dz)
  let from = 0,
    base = terrainAt(x, z),
    gap = y - base
  if (base > 0 && gap <= 0) return 0
  while (from < limit) {
    const to = Math.min(tx, tz, td, limit)
    const h = terrainAt(x + to * dx, z + to * dz)
    const next = y + to * dy - h
    if ((h > 0 || base > 0) && next <= 0 && gap > 0) return from + ((to - from) * gap) / (gap - next)
    if (to === tx) tx += sx
    if (to === tz) tz += sz
    if (to === td) td += sd
    gap = next
    base = h
    from = to
  }
  return limit
}

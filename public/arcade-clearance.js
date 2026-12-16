import { arcade, arcadeRoof, arcadeSoffit } from './arcade-site.js'

const left = arcadeRoof.x - arcadeRoof.w / 2
const right = arcadeRoof.x + arcadeRoof.w / 2
const near = arcadeRoof.z - arcadeRoof.d / 2
const far = arcadeRoof.z + arcadeRoof.d / 2

// The low outer arch changes with the distance to the nearest pier. Check
// the full width of a jumping runner, including the edge facing the lake.
export function arcadeHeadroom(x, z, r) {
  const u = Math.min(arcade.face, x + r)
  return Math.min(arcadeSoffit(u, z - r), arcadeSoffit(u, z + r))
}

// The gallery room spans the track. Only its supports belong to the
// obstacle grid at street level. Clip the camera against the vault as
// well, without placing a solid wall across the station's open ends.
export function arcadeLimit(x, y, z, dx, dy, dz, limit) {
  const ix = 1 / (dx || 1e-12),
    iz = 1 / (dz || 1e-12)
  const ax = (left - x) * ix,
    bx = (right - x) * ix
  const az = (near - z) * iz,
    bz = (far - z) * iz
  let start = Math.max(0, Math.min(ax, bx), Math.min(az, bz))
  let end = Math.min(limit, Math.max(ax, bx), Math.max(az, bz))
  if (start > end) return limit
  if (dy < 0) start = Math.max(start, (arcadeRoof.h - y) / dy)
  if (dy > 0) end = Math.min(end, (arcadeRoof.h - y) / dy)
  if (start > end || (dy === 0 && y > arcadeRoof.h)) return limit
  if (Math.max(y + dy * start, y + dy * end) < arcade.spring - 0.16) return limit
  const inside = (t) => y + dy * t >= arcadeSoffit(x + dx * t, z + dz * t)
  if (inside(start)) return start
  // Take at least two samples across the 0.13 m inner arch trim.
  while (start < end) {
    let next = Math.min(start + 0.045, end)
    if (inside(next)) {
      for (let i = 0; i < 7; i++) {
        const mid = (start + next) / 2
        if (inside(mid)) next = mid
        else start = mid
      }
      return next
    }
    start = next
  }
  return limit
}

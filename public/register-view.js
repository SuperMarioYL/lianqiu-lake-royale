import { slopeBand } from './east-site.js'
import { arcadeOutline } from './arcade-site.js'
import { buildings, bounds } from './footprints.js'
import { northOpening } from './north-arch.js'
import { pointAt, streets } from './paths.js'
import { buildingLevel } from './terrain.js'
import { moonOpening } from './viaduct.js'
import { carPoints, free, pavementY, propHeight, trace } from './world.js'
import { vehicleSpec } from './fleet.js'

// Four oblique views from SE, SW, NW and NE in the game's north-up plan.
const corners = [
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
]
export function lotView(index, size, side = 0) {
  const b = buildings[index]
  const extra = b.style === 'arcade' ? arcadeOutline : b.style === 'gardenroof' ? slopeBand : null
  const cornersToFit = extra ? b.ring.concat(extra) : b.ring
  const extent = extra ? bounds(cornersToFit) : b.extent
  const { x, z } = extent
  const base = buildingLevel(b)
  const height = b.h + 2
  const y = base + height / 2
  const [a, c] = corners[side].map((n) => n * Math.SQRT1_2)
  const fov = 44
  const half = Math.tan((fov * Math.PI) / 360)
  const aspect = size[0] / size[1]
  const vertical = Math.min(0.76, Math.max(0.54, 1 - 136 / size[1]))
  // Project both ends of every wall onto the camera axes. Account for the
  // perspective of the nearest corner, even on narrow portrait displays.
  for (const pitch of [36, 48, 60, 72, 82]) {
    const sin = Math.sin((pitch * Math.PI) / 180),
      cos = Math.cos((pitch * Math.PI) / 180)
    let range = 0
    for (const [px, pz] of cornersToFit) {
      const toward = a * (px - x) + c * (pz - z)
      const across = c * (px - x) - a * (pz - z)
      for (const h of [-height / 2, height / 2]) {
        const up = h * cos - toward * sin
        const depth = toward * cos + h * sin
        range = Math.max(
          range,
          depth + Math.max(Math.abs(across) / (aspect * 0.82), Math.abs(up) / vertical) / half,
        )
      }
    }
    const cx = x + range * a * cos,
      cy = y + range * sin,
      cz = z + range * c * cos
    // In a narrow court another building can hide the subject. Rise to
    // clear the roofline, keeping the selected side and the same framing.
    const roof = base + b.h + 0.2
    const blocked = ([u, v]) => {
      const d = Math.hypot(u - cx, roof - cy, v - cz)
      return trace(cx, cy, cz, (u - cx) / d, (roof - cy) / d, (v - cz) / d, d) < d
    }
    if (
      pitch < 82 &&
      (blocked([x, z]) ||
        cornersToFit.some(blocked) ||
        propHeight(cx, cz, Infinity, 2, pavementY(cx, cz)) > cy - 3)
    )
      continue
    return {
      pose: [cx, cy, cz, x, y, z, fov],
      size,
      fog: [Math.max(165, range + Math.hypot(extent.w, extent.d, height) / 2 + 20), range + 880],
    }
  }
}

function besideCar(x, z) {
  return carPoints.some((car, i) => {
    const dx = x - car.x,
      dz = z - car.z
    const c = Math.cos(car.yaw),
      s = Math.sin(car.yaw)
    const spec = vehicleSpec(i)
    return (
      Math.abs(dx * c + dz * s) < spec.width / 2 + 0.32 && Math.abs(dx * s - dz * c) < spec.length / 2 + 0.32
    )
  })
}

// A side path goes below the span. The boulevard keeps its upper deck.
function streetLevel(street, x, z) {
  if (street.kind !== 'boulevard' && northOpening(x, z)) return 0
  return moonOpening(x, z) ? 0 : pavementY(x, z)
}

// A parked car may straddle the path line. Move the eye sideways on the
// pavement before resorting to a nearby sample along the same path.
function eyePoint(street, s) {
  for (const offset of [0, 0.6, -0.6, 1.2, -1.2]) {
    const p = pointAt(street, s + offset)
    for (let step = 0; step <= street.width * 5; step++) {
      const t = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * 0.2
      const x = p.x - t * p.dz,
        z = p.z + t * p.dx
      const y = streetLevel(street, x, z) + 1.65
      if (free(x, z, 0.3, y) && !besideCar(x, z)) return [x, y, z]
    }
  }
  throw new RangeError('No open road view at ' + s)
}

export function roadView(index, size, fraction = 0.5, eye = false, reverse = false) {
  const street = streets[index]
  const s = street.length * fraction
  // Chord tangents keep the heading continuous at a bend and at each end.
  const p = pointAt(street, s - 3),
    q = pointAt(street, s + 3)
  const length = Math.hypot(q.x - p.x, q.z - p.z)
  const sign = reverse ? -1 : 1
  const dx = (sign * (q.x - p.x)) / length,
    dz = (sign * (q.z - p.z)) / length
  if (!eye) {
    const { x, z } = pointAt(street, s)
    const y = pavementY(x, z)
    const height = Math.max(17, Math.min(46, street.length * 0.5 + street.width))
    return { pose: [x, y + height, z, x, y, z, 52], up: [dx, 0, dz], size }
  }
  const [x, y, z] = eyePoint(street, s)
  const rise = (sign * (streetLevel(street, q.x, q.z) - streetLevel(street, p.x, p.z))) / length
  const slope = Math.max(-0.25, Math.min(0.25, rise))
  return { pose: [x, y, z, x + 8 * dx, y + 8 * (slope - 0.12), z + 8 * dz, 63], size }
}

import { PerspectiveCamera, Vector3 } from 'three'
import { alignCamera } from './match-camera.js'

// A one-dimensional measurement (e.g. a roof height) is perpendicular
// to the edge. Never invent the unmeasured component for a 2D error.
export function projectMarks(shot) {
  const camera = new PerspectiveCamera()
  alignCamera(camera, shot)
  const [w, h] = shot.size
  return (shot.marks || []).map(([name, u, v, x, y, z, role]) => {
    const p = new Vector3(x, y, z).project(camera)
    const a = ((1 + p.x) * w) / 2,
      b = ((1 - p.y) * h) / 2
    const left = u ?? a,
      top = v ?? b
    return {
      name,
      role,
      a,
      b,
      left,
      top,
      axis: u == null ? 'y' : v == null ? 'x' : 'xy',
      distance: Math.hypot(a - left, b - top),
    }
  })
}

export function residuals(marks) {
  return [0, 1].map((role) => {
    const total = marks.filter((m) => m.role === role)
    const xy = total.filter((m) => m.axis === 'xy')
    const rms = xy.length ? Math.sqrt(xy.reduce((s, m) => s + m.distance ** 2, 0) / xy.length) : null
    return { count: xy.length, rms, edges: total.length - xy.length }
  })
}

import { cobalt, orange, honey, lerp } from './ferry-mesh.js'

// Original single-line insignia, attached to the metal. Using the same
// indexed batch as the window trims keeps the lettering font-independent.
function pen(layer, at, color, width) {
  return (...points) => {
    for (let j = 2; j < points.length; j += 2) {
      const x = points[j - 2],
        y = points[j - 1],
        dx = points[j] - x,
        dy = points[j + 1] - y
      const r = (width * 0.5) / Math.hypot(dx, dy)
      const p = (u, v) =>
        at(
          x + u * dx + (v * dy + Math.sign(u - 0.5) * dx) * r,
          y + u * dy + (-v * dx + Math.sign(u - 0.5) * dy) * r,
        )
      layer.patch(color, p(0, -1), p(1, -1), p(1, 1), p(0, 1))
    }
  }
}

const glyphs = {
  L: [[0, 1, 0, 0, 0.62, 0]],
  I: [[0.16, 1, 0.16, 0]],
  A: [
    [0, 0, 0.33, 1, 0.415, 1, 0.74, 0],
    [0.126, 0.34, 0.615, 0.34],
  ],
  N: [[0, 0, 0, 1, 0.67, 0, 0.67, 1]],
  Q: [
    [0.16, 0, 0, 0.16, 0, 0.84, 0.16, 1, 0.52, 1, 0.68, 0.84, 0.68, 0.16, 0.52, 0, 0.16, 0],
    [0.43, 0.25, 0.7, -0.066],
  ],
  U: [[0, 1, 0, 0.16, 0.16, 0, 0.5, 0, 0.66, 0.16, 0.66, 1]],
  K: [
    [0, 1, 0, 0],
    [0, 0.39, 0.627, 1],
    [0.27, 0.65, 0.66, 0],
  ],
  E: [
    [0.63, 1, 0, 1, 0, 0, 0.63, 0],
    [0.02, 0.512, 0.505, 0.512],
  ],
}

function lake(layer, at) {
  // 练秋湖
  const stroke = pen(layer, at, cobalt, 0.075)
  stroke(0.255, 0.947, 0.067, 0.602, 0.286, 0.633, 0.073, 0.302, 0.32, 0.364)
  stroke(0.054, 0.075, 0.318, 0.179)
  stroke(0.404, 0.772, 0.953, 0.772)
  stroke(0.623, 0.946, 0.411, 0.485, 0.93, 0.485)
  stroke(0.68, 0.645, 0.68, 0.068, 0.598, 0.068)
  stroke(0.47, 0.318, 0.362, 0.13)
  stroke(0.847, 0.315, 0.954, 0.126)

  stroke(1.226, 0.806, 1.564, 0.931)
  stroke(1.39, 0.866, 1.39, 0.041)
  stroke(1.19, 0.619, 1.554, 0.619)
  stroke(1.365, 0.548, 1.176, 0.241)
  stroke(1.406, 0.55, 1.557, 0.373)
  stroke(1.632, 0.72, 1.66, 0.497)
  stroke(2.064, 0.758, 1.948, 0.525)
  stroke(1.83, 0.944, 1.83, 0.472, 1.706, 0.201, 1.542, 0.069)
  stroke(1.838, 0.462, 1.944, 0.227, 2.073, 0.072)

  stroke(2.31, 0.906, 2.436, 0.812)
  stroke(2.29, 0.626, 2.414, 0.531)
  stroke(2.305, 0.09, 2.473, 0.364)
  stroke(2.522, 0.699, 2.837, 0.699)
  stroke(2.679, 0.937, 2.679, 0.493)
  stroke(2.555, 0.173, 2.555, 0.459, 2.788, 0.459, 2.788, 0.173, 2.555, 0.173)
  stroke(2.817, 0.048, 2.929, 0.296, 2.929, 0.889, 3.198, 0.889, 3.198, 0.065, 3.094, 0.065)
  stroke(2.953, 0.621, 3.176, 0.621)
  stroke(2.953, 0.381, 3.176, 0.381)
}

export function livery(layer, side, nose) {
  lake(layer, (u, v) => {
    const z = -8.427 + side * (1.635 - u) * 0.449
    const j = nose.findIndex((a) => a[0] >= z)
    const lo = nose[j - 1],
      hi = nose[j]
    const x = lerp(lo[1], hi[1], (z - lo[0]) / (hi[0] - lo[0]))
    return [side * (x + 0.012), 1.305 + 0.446 * v, z]
  })
  const ink = (u, v) => [side * 1.92, 0.678 + 0.234 * v, -4.004 + side * (7.15 - u) * 0.243]
  let x = 1.946
  for (const letter of 'LIANQIU LAKE') {
    if (letter === ' ') {
      x += 0.568
      continue
    }
    const stroke = pen(layer, (u, v) => ink(x + u + 0.089 * v, v), cobalt, 0.132)
    for (const path of glyphs[letter]) stroke(...path)
    x += letter === 'I' ? 0.628 : 1.043
  }
  // Wing above two ripples.
  for (const [v, w, tone] of [
    [0, 0.85, cobalt],
    [0.352, 1.105, honey],
    [0.704, 1.435, orange],
  ]) {
    layer.patch(tone, ink(0.16, v), ink(w, v), ink(w + 0.409, v + 0.363), ink(0, v + 0.253))
  }
}

import {
  PI,
  sin,
  cos,
  lerp,
  sides,
  number07,
  ivory,
  cool,
  alloy,
  night,
  slate,
  orange,
  honey,
  cream,
  cobalt,
} from './ferry-mesh.js'

// The central load floor is flush with the boarding positions. The ramp
// tapers below it and the bracing rails slope down towards the outer lip.
function ramp({ paint, glow, detail, deck, exit }) {
  const stations = [
    [-7.39, 1.758, 0.194],
    [4.35, 1.76, 0.42],
    [6.39, 1.72, 0.318],
    [9.27, 1.494, 0.194],
    [9.6, 1.447, 0.194],
  ]
  for (let i = 1; i < stations.length; i++) {
    const at = (x, dip, t, below = false) => {
      const [z, w, h] = stations[i - 1].map((n, j) => lerp(n, stations[i][j], t))
      return [x * w, (below ? -h : 0) + dip, z]
    }
    const stripe = (layer, color, x0, x1, dip) =>
      layer.patch(color, at(x0, dip, 0), at(x1, dip, 0), at(x1, dip, 1), at(x0, dip, 1))
    stripe(deck, 0x4a6070, -1, 1, 0)
    paint.patch(cobalt, at(-1, 0, 0, true), at(1, 0, 0, true), at(1, 0, 1, true), at(-1, 0, 1, true))
    for (const s of sides) {
      paint.patch(cool, at(s, 0, 0), at(s, 0, 1), at(s, 0, 1, true), at(s, 0, 0, true))
      for (const [x0, x1, y, c] of [
        [0.54, 0.596, 0.009, night],
        [0.55, 0.578, 0.011, alloy],
        [0.684, 0.714, 0.009, honey],
        [0.962, 0.997, 0.009, slate],
      ]) {
        stripe(detail, c, s * x0, s * x1, y)
      }
      if (i >= 2) stripe(exit, ivory, s * 0.724, s * 0.753, 0.009)
      const n = i === 1 ? 30 : i === 4 ? 1 : 7
      for (let k = 0; k < n; k++) {
        const [x, y, z] = at(s * 0.565, 0.018, (k + 0.5) / n)
        detail.box(night, x, y, z, 0.084, 0.015, 0.178)
        detail.box(alloy, x, y + 0.007, z, 0.066, 0.019, 0.106)
      }
    }
  }
  paint.box(orange, 0, -0.101, 9.587, 2.914, 0.182, 0.065)
  for (const s of sides) {
    paint.rod(slate, [1.715 * s, 1.689, 6.536], [1.551 * s, 0.004, 8.438], 0.051)
    detail.rod(alloy, [1.715 * s, 1.689, 6.536], [1.592 * s, 0.557, 7.832], 0.067)
    detail.rod(cool, [1.643 * s, 2.753, 7.506], [1.338 * s, 0.002, 9.33], 0.015)
    for (const z of [6.26, 8.475, 9.33]) {
      const x = z === 6.26 ? 1.671 : z > 9 ? 1.341 : 1.542
      paint.box(slate, s * x, 0.027, z, 0.147, 0.119, 0.228)
      detail.rod(alloy, [s * x - 0.096, 0.077, z], [s * x + 0.096, 0.077, z], 0.05)
    }
    for (const z of [6.87, 7.5, 8.13]) {
      // Cabin-side chevrons point aft towards the open air.
      const start = 0.003
      exit.patch(
        cream,
        [0, start, z + 0.483],
        [s * 0.39, start, z],
        [s * 0.548, start, z],
        [0, start, z + 0.637],
      )
    }
  }
  for (const s of sides) {
    const rail = (t, y) => [s * lerp(1.641, 1.426, t), y, lerp(6.35, 9.31, t)]
    for (const x of [0.243, 0.828, 1.312]) {
      detail.rod(slate, [s * x, -0.328, 6.415], [s * x, -0.201, 9.264], 0.044)
    }
    for (let i = 0; i < 5; i++) {
      const z = 6.629 + i * 0.58,
        y = -0.317 + (z - 6.39) * 0.0431
      detail.box(slate, 0.778 * s, y, z, 1.55, 0.061, 0.048)
      detail.box(alloy, 1.216 * s, y - 0.029, z, 0.138, 0.029, 0.115)
    }
    glow.box(cream, 1.385 * s, -0.193, 9.471, 0.091, 0.058, 0.112)
    paint.patch(slate, rail(0, 0.18), rail(0, 0), rail(1, 0), rail(1, 0.024))
    detail.rod(honey, rail(0, 0.18), rail(1, 0.024), 0.021)
    for (let i = 0; i < 8; i++) {
      const t = i / 8,
        z = lerp(6.5, 9.21, t)
      const x = s * lerp(1.366, 1.167, t)
      detail.box(slate, x, 0.016, z, 0.188, 0.028, 0.163)
      detail.box(alloy, x, 0.03, z, 0.151, 0.013, 0.118)
      detail.box(night, x, 0.039, z, 0.099, 0.013, 0.061)
    }
  }
  for (let j = -4; j <= 4; j++) {
    const x = j * 0.288
    detail.patch(
      j % 2 ? honey : night,
      [x - 0.101, 0.01, 9.319],
      [x + 0.188, 0.01, 9.319],
      [x + 0.289, 0.01, 9.583],
      [x, 0.01, 9.583],
    )
  }
}

// Six paired seats are set against the window line. Keep the shoulder
// straps off the backrest, so they stay legible in a low-angle view.
function seating({ cabin, detail }, side, z) {
  const x = side * 1.395
  cabin.box(night, x, 0.245, z, 0.435, 0.406, 0.678)
  cabin.box(cobalt, x, 0.487, z, 0.61, 0.128, 0.786)
  cabin.box(slate, 1.625 * side, 0.894, z, 0.138, 0.729, 0.674, 0, 0, -side * 0.115)
  cabin.box(0x7fa1ac, 1.674 * side, 1.224, z, 0.147, 0.192, 0.538)
  cabin.box(orange, 1.629 * side, 1.294, z, 0.085, 0.03, 0.53)
  for (const s of sides) {
    detail.rod(
      alloy,
      [x - side * 0.232, 0.447, z + s * 0.303],
      [x - side * 0.109, 0.016, z + s * 0.299],
      0.025,
    )
    detail.box(night, 1.545 * side, 0.886, z + 0.156 * s, 0.061, 0.67, 0.078, 0, 0, -side * 0.115)
    detail.box(orange, 1.515 * side, 0.64, z + 0.156 * s, 0.064, 0.051, 0.083)
    detail.box(alloy, 1.513 * side, 0.737, z + 0.156 * s, 0.065, 0.062, 0.089)
    detail.rod(
      slate,
      [x + side * 0.136, 0.732, z + s * 0.373],
      [x - side * 0.269, 0.696, z + s * 0.373],
      0.033,
    )
  }
}

export function landingDeck(p) {
  const { cabin, paint, detail, glow, exit } = p
  ramp(p)
  const crown = (u, z, r) => [1.754 * r * sin(u), 2.068 + 1.046 * r * cos(u), z]
  cabin.sheet(0x637789, 18, 1, (u, v) => crown((u - 0.5) * PI, lerp(-6.77, 5.7, v), 1))
  cabin.sheet(slate, 18, 1, (u, v) => {
    const [x, y, z] = crown((u - 0.5) * PI, -6.646, 1)
    return [x, y * v, z]
  })
  detail.box(night, 0, 1.155, -6.612, 1.428, 2.315, 0.073)
  detail.box(cobalt, 0, 1.15, -6.567, 1.321, 2.233, 0.033)
  number07(detail, ivory, (u, v) => [(u - 0.725) * 0.62, 1.021 + v * 0.62, -6.519])
  glow.box(cream, 0, 2.037, -6.474, 0.708, 0.072, 0.093)
  for (let j = -5; j <= 6; j++) {
    const z = j * 1.01 - 0.205
    const hoop = (color, low, high, offset) =>
      cabin.sheet(color, 18, 1, (u, v) =>
        crown((u - 0.5) * PI, z + (v - 0.5) * 0.104 + offset, lerp(low, high, v)),
      )
    hoop(slate, 0.97, 0.97, 0)
    for (const s of sides) cabin.box(slate, 1.719 * s, 1.037, z, 0.083, 2.072, 0.111)
  }
  for (const s of sides) {
    cabin.box(night, 1.374 * s, 2.618, -0.548, 0.229, 0.14, 12.17)
    cabin.box(0x415367, 1.375 * s, 2.552, -0.548, 0.263, 0.083, 12.21)
    for (let i = 0; i < 8; i++) glow.box(cream, 1.374 * s, 2.505, -5.831 + 1.5 * i, 0.152, 0.046, 1.269)
    cabin.rod(honey, [1.53 * s, 2.327, -6.42], [1.53 * s, 2.327, 5.32], 0.034)
    for (let j = -3; j <= 2; j++) seating(p, s, j * 1.01 - 0.69)
    // A pair of folded safety handles frame the exit.
    cabin.box(slate, s * 1.703, 1.143, 5.008, 0.144, 2.012, 1.439)
    cabin.box(alloy, s * 1.61, 1.179, 5.123, 0.04, 1.745, 0.808)
    detail.box(cobalt, s * 1.58, 1.176, 5.12, 0.056, 1.615, 0.746)
    detail.box(orange, s * 1.526, 1.179, 5.021, 0.038, 1.434, 0.024)
    detail.rod(honey, [s * 1.509, 0.58, 5.49], [s * 1.509, 1.968, 5.49], 0.044)
    detail.rod(cool, [s * 1.671, 0.85, 5.49], [s * 1.507, 0.85, 5.49], 0.038)
    detail.rod(cool, [s * 1.671, 1.73, 5.49], [s * 1.507, 1.73, 5.49], 0.038)
    cabin.rod(slate, [s * 1.714, 0.121, 5.407], [s * 1.836, 2.14, 6.925], 0.114)
    cabin.rod(orange, [s * 1.744, 0.626, 5.742], [s * 1.81, 1.621, 6.484], 0.058)
    for (let k = 0; k < 5; k++) exit.box(cream, s * 1.536, 1.047 + 0.116 * k, 5.771, 0.071, 0.058, 0.062)
    paint.patch(
      cool,
      [s * 1.754, 2.069, 5.7],
      [s * 1.81, 1.63, 6.553],
      [s * 1.62, 2.88, 7.38],
      [s * 1.417, 2.79, 5.7],
    )
  }
  cabin.sheet(slate, 20, 1, (u, v) =>
    v ? [lerp(-1.627, 1.627, u), 2.878, 7.539] : crown((u - 0.5) * PI, 5.7, 1),
  )
  cabin.box(slate, 0, 2.992, 7.55, 3.265, 0.325, 0.139)
  // Geometry-only exit sign, visible from both the aisle and the trailing lens.
  detail.box(night, 0, 2.903, 7.55, 1.128, 0.247, 0.248)
  for (const s of sides) {
    glow.box(cream, s * 0.978, 2.918, 7.641, 0.428, 0.062, 0.074)
    for (const [x, y, w, h] of [
      [-0.119, 0.0, 0.018, 0.187],
      [-0.119, -0.079, 0.167, 0.017],
      [-0.119, 0.006, 0.145, 0.015],
      [-0.19, 0.049, 0.016, 0.086],
      [-0.048, 0.049, 0.016, 0.086],
      [-0.196, -0.051, 0.015, 0.065],
      [-0.042, -0.051, 0.015, 0.065],
      [0.121, 0.07, 0.164, 0.02],
      [0.121, -0.072, 0.164, 0.02],
      [0.047, 0.0, 0.019, 0.14],
      [0.194, 0.0, 0.019, 0.14],
    ])
      exit.box(cream, x * s, 2.903 + y, 7.55 + 0.131 * s, w, h, 0.007)
    for (const o of [-1, 1]) {
      exit.box(cream, 0.351 * o, 2.903, 7.55 + 0.131 * s, 0.13, 0.023, 0.008)
      exit.box(cream, 0.418 * o, 2.903, 7.55 + 0.131 * s, 0.02, 0.023, 0.008)
    }
  }
}

import * as T from 'three'

// Unwrap in airframe space once. The upper half of the atlas follows the
// fuselage, the lower half has room for a wing and a nacelle. Both sides
// share the metalwork, while their lettering is oriented independently.
const width = 1024,
  height = 512
const station = (z) => Math.round(512 + 42 * z)
export const shellUV = ({ x, y, z }) => [
  (512 + 42 * z) / width,
  (128 + 76 * Math.atan2(y - 1.155, Math.abs(x) + 0.02)) / height,
]
export const foilUV =
  (tail) =>
  ({ x, z }) => [(8 + 46.5 * Math.abs(x)) / width, (263 + 44 * (z + (tail ? -7.42 : 4.375))) / height]
export const podUV =
  (x0, y0) =>
  ({ x, y, z }) => [
    (932 + 37 * z) / width,
    (383 + 72 * Math.atan2(y - y0, Math.abs(x - x0) + 0.012)) / height,
  ]

function texture(data) {
  const map = new T.DataTexture(data, width, height)
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

export function enamel(material) {
  // Linear reflectance and a packed bump / roughness / metalness map.
  // A little variation in the rolled surfaces breaks up long reflections.
  const coat = new Uint8Array(width * height * 4)
  const relief = new Uint8Array(coat.length)
  let seed = 709
  for (let y = 0; y < height; y++) {
    const brush = 2.4 * Math.sin(0.591 * y) + 1.7 * Math.sin(0.23 * y)
    for (let x = 0; x < width; x++) {
      const i = 4 * (width * y + x)
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const grain = (seed >>> 27) - 16
      const wave = 2.6 * Math.sin(x * 0.157 + y * 0.017) + brush
      const shade = 241 + grain * 0.29 + wave
      coat[i] = shade - 4
      coat[i + 1] = shade - 1
      coat[i + 2] = shade
      relief[i] = 132 + grain * 0.31 + wave
      relief[i + 1] = 204 + grain * 0.9 + wave * 2
      const keel = y < 89
      const cowling = y > 256 && x > 704
      relief[i + 2] = (keel ? 228 : cowling ? 197 : 157) + grain * 0.44
      coat[i + 3] = relief[i + 3] = 255
    }
  }
  function panel(x, y, w, h, tone, gloss = 0) {
    for (let b = y; b < y + h; b++)
      for (let a = x; a < x + w; a++) {
        const i = 4 * (width * b + a)
        coat[i] *= tone
        coat[i + 1] *= tone
        coat[i + 2] *= tone
        relief[i + 1] += gloss
      }
  }
  // A shallow rolled lip either side of a recessed joint. Fasteners catch
  // the light at a different angle to the lacquer, even on the blue keel.
  function seam(x, y, length, vertical = false, pitch = 0, ink = 0.64) {
    const step = vertical ? width : 1,
      across = vertical ? 1 : width
    for (let j = 0; j < length; j++) {
      const i = 4 * (width * y + x + j * step)
      for (let c = 0; c < 3; c++) {
        coat[i + c] *= ink
        coat[i + c + 4 * across] *= 0.93
      }
      relief[i] = 57
      relief[i + 1] = 238
      relief[i - 4 * across] = 151
      relief[i + 4 * across] = 144
      if (pitch && j % pitch === 2) {
        const k = i - 8 * across
        relief[k] = 199
        relief[k + 1] = 120
        relief[k + 2] = 250
        for (let c = 0; c < 3; c++) coat[k + c] *= 0.67
      }
    }
  }
  function cover(x, y, w, h) {
    panel(x, y, w, h, 0.91, -12)
    for (const side of [0, 1]) {
      seam(x + 2, y + side * h, w - 3, false, 6)
      seam(x + side * w, y + 2, h - 3, true)
    }
    panel(x + 3, y + 3, Math.min(w - 4, 6), 2, 0.52, 21)
  }

  // Nose cone, pressure shell and the swept aft door. The shoulder seams
  // sit between the ten cabin windows rather than crossing their seals.
  const joints = [-10.8, -9.35, -7.37, -6.25, -4.23, -2.205, -0.188, 1.835, 3.854, 5.503, 7.539, 9.11]
  panel(5, 6, station(-10.8) - 5, 243, 0.87, 17)
  for (const [i, z] of joints.entries()) {
    const u = station(z)
    seam(u, 8, 240, true, i % 3 === 1 ? 5 : 0, i < 3 ? 0.54 : 0.69)
    if (i % 2) panel(station(joints[i - 1]) + 1, 8, u - station(joints[i - 1]) - 1, 240, 0.963, 7)
  }
  seam(65, 30, 613, false, 6)
  seam(79, 84, 568, false, 0, 0.78)
  seam(167, 156, 514, false, 5, 0.77)
  seam(212, 193, 493, false, 0, 0.82)
  seam(206, 231, 621, false, 7)
  cover(118, 109, 29, 16)
  cover(667, 96, 19, 13)
  cover(302, 11, 62, 17)
  cover(436, 11, 29, 15)
  cover(709, 171, 19, 21)
  for (let i = 0; i < 6; i++) panel(175 + 3 * i, 102, 1, 7, 0.45, 6)

  // Tapered wing panels, darker inboard walks and small inspection covers.
  for (const x of [115, 169, 264, 347, 471, 573, 632]) {
    seam(x, 273, 235, true, x === 115 || x === 347 ? 6 : 0)
  }
  panel(83, 273, 86, 235, 0.932, 9)
  panel(170, 273, 49, 235, 0.89, 13)
  panel(348, 273, 123, 235, 0.967, -7)
  for (const y of [321, 388, 449]) seam(83, y, 541, false, 0, 0.77)
  cover(130, 352, 21, 38)
  cover(289, 344, 25, 12)
  cover(392, 408, 17, 16)
  for (let j = 0; j < 5; j++) panel(108 + j * 9, 422, 6, 4, 0.51, 9)
  // Cowl joints, oil access and underside service panel.
  for (const x of [766, 795, 824, 865, 913, 955]) seam(x, 269, 229, true, x === 795 ? 5 : 0, 0.51)
  seam(767, 371, 176, false, 5)
  seam(768, 438, 177, false, 0, 0.69)
  seam(788, 295, 138, false, 6)
  panel(797, 297, 26, 73, 0.915, 9)
  panel(866, 270, 46, 223, 0.936, 11)
  cover(832, 381, 24, 36)
  cover(871, 315, 21, 31)
  cover(780, 274, 29, 13)
  material.map = texture(coat)
  material.bumpMap = material.roughnessMap = material.metalnessMap = texture(relief)
  material.bumpScale = 0.0035
}

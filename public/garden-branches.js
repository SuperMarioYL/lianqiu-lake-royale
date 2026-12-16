import * as T from 'three'

// Rasterise one fork at a time, working from the woody centre to the twigs.
// The clear gaps between forks survive looking up through several layers.
// Colours are linear multipliers for the existing species palette.
function branchImage(kind) {
  const n = 512
  const rgba = new Uint8ClampedArray(n * n * 4)
  const crown = kind === 'bough'
  const narrow = kind === 'willowCrown'
  let seed = crown ? 7741 : narrow ? 359 : 451
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  // Keep a leaf-coloured matte under zero alpha, including at the outer rim.
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 117
    rgba[i + 1] = 133
    rgba[i + 2] = 102
  }

  function stroke(x, y, a, length, width, light, leaf = false) {
    const ex = x + Math.cos(a) * length,
      ey = y + Math.sin(a) * length
    // Allow space for the end leaves to overshoot the tip of each twig.
    const footprint = crown ? 1.02 : 0.815
    x = 256 + footprint * (x - 256)
    y += 23
    const endX = 256 + footprint * (ex - 256),
      endY = ey + 23
    length = Math.hypot(endX - x, endY - y)
    const dx = (endX - x) / length,
      dy = (endY - y) / length
    const warmth = leaf ? 0.76 + rand() * 0.42 : 1.57
    const arch = (rand() - 0.5) * width * (leaf ? 1.43 : 2.12)
    const pad = width + Math.abs(arch) + 1
    const x0 = Math.max(1, Math.floor(Math.min(x, endX) - pad))
    const y0 = Math.max(1, Math.floor(Math.min(y, endY) - pad))
    const x1 = Math.min(n - 2, Math.ceil(Math.max(x, endX) + pad))
    const y1 = Math.min(n - 2, Math.ceil(Math.max(y, endY) + pad))
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const t = ((i - x) * dx + (j - y) * dy) / length
        if (t < 0 || t > 1) continue
        const swell = 4 * t * (1 - t)
        const u = (j - y) * dx - (i - x) * dy - swell * arch
        const r = leaf ? width * swell * (1.23 - 0.51 * t) : width * (1 - 0.54 * t)
        const coverage = Math.min(1, r - Math.abs(u) + 0.5)
        if (coverage <= 0) continue
        const rib = Math.max(0, 1 - Math.abs(u) * 1.48)
        const side = u > 0 ? 0.11 : -0.12
        const shade = light * (leaf ? 0.74 + 0.38 * t + side + rib * 0.28 : 0.82 + 0.21 * t + side)
        const k = 4 * (j * n + i)
        rgba[k] = shade * warmth
        rgba[k + 1] = shade
        rgba[k + 2] = shade * (1.48 - 0.61 * warmth)
        rgba[k + 3] = Math.max(rgba[k + 3], 255 * coverage)
      }
    }
    return [ex, ey]
  }

  const branches = crown ? 11 : 6
  for (let k = 0; k < branches; k++) {
    const angle = crown ? k * 2.4 + 0.4 * rand() : 0.52 + k * 0.42 + rand() * 0.22
    const spread = crown ? 109 + rand() * 69 : 245 + 76 * Math.sin(angle) + rand() * 36
    let x = 256,
      y = crown ? 221 : 49
    const tone = (crown ? 85 : 115) + rand() * 62 + Math.sin(angle) * 16
    for (let j = 0; j < 7; j++) {
      const heading = angle + (rand() - 0.5) * 0.36
      const length = spread * (0.101 + 0.068 * rand())
      const end = stroke(x, y, heading, length, (2.9 - 0.32 * j) * (crown ? 0.68 : 1), 61)
      if (j && (!crown || j > 2)) {
        const sign = (j + k) % 2 ? 1 : -1
        const fork = heading + sign * (0.48 + rand() * 0.88)
        const span = (crown ? 38 : 59) + rand() * (crown ? 36 : 44)
        const weight = tone * (0.74 + 0.047 * j + rand() * 0.28)
        let u = x,
          v = y
        for (let m = 0; m < 4; m++) {
          const direction = fork + (rand() - 0.5) * 0.45
          const tip = stroke(u, v, direction, span * 0.25, 1.47 - 0.22 * m, 73)
          const a = direction + (m % 2 ? -1 : 1) * (0.49 + rand() * 0.63)
          const size = (crown ? 17 : 24) + rand() * 18
          stroke(u, v, a, size, 0.97, 77)
          for (let l = 0; l < 6; l++) {
            const t = (l + 1) / 6
            const b = a + (l % 2 ? 1 : -1) * (0.38 + rand() * 0.86)
            const reach = (crown ? 10 : 12) + rand() * (crown ? 11 : 15)
            const leafWidth = reach * (narrow ? 0.105 : 0.205)
            stroke(
              u + Math.cos(a) * size * t,
              v + Math.sin(a) * size * t,
              b,
              reach,
              leafWidth,
              weight * (0.78 + 0.46 * rand() + 0.16 * t),
              true,
            )
          }
          u = tip[0]
          v = tip[1]
        }
      }
      x = end[0]
      y = end[1]
    }
  }
  return { data: new Uint8Array(rgba.buffer), width: n, height: n }
}

// Blend the finer layers into the original, dense canopy mip chain. The
// renderer interpolates between levels, including in the sun shadow pass.
// There is no frame-dependent random sampling or second texture lookup.
function half(image) {
  const n = image.width / 2,
    src = image.data
  const data = new Uint8Array(n * n * 4)
  const stride = image.width * 4
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const a = y * 2 * stride + x * 8,
        b = 4 * (y * n + x)
      for (let c = 0; c < 4; c++) {
        const i = a + c
        data[b + c] = (src[i] + src[i + 4] + src[i + stride] + src[i + stride + 4] + 2) >> 2
      }
    }
  }
  return { width: n, height: n, data }
}

export function branchDetail(map, kind) {
  let distant = map.image,
    near = branchImage(kind)
  const levels = []
  while (true) {
    if (near.width < distant.width) distant = half(distant)
    const width = near.width
    // The bough must be dense again by the time the close sprays disappear.
    const blend =
      kind === 'bough'
        ? 1 - T.MathUtils.smoothstep(Math.log2(width), 4, 6.7)
        : 1 - T.MathUtils.smoothstep(Math.log2(width), 2, 4.5)
    if (blend > 0) {
      const a = near.data,
        b = distant.data
      for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i] + (b[i] - a[i]) * blend)
    }
    levels.push(near)
    if (width === 1) break
    near = half(near)
  }
  map.image = levels[0]
  map.mipmaps = levels
  map.generateMipmaps = false
  map.anisotropy = 2
  map.needsUpdate = true
}

// The forks meet at the bottom of the visible stem. Independent inclines
// prevent an edge-on spray from reading as a single, broad, flat leaf.
export function splitSpray() {
  const xyz = [],
    uv = [],
    index = []
  function fork(across, reach) {
    const base = xyz.length / 3
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const p = (i) => (u - 0.5) * across[i] + (v - 0.14) * reach[i]
      xyz.push(p(0), p(1) - 0.275, p(2))
      uv.push(u, v)
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  fork([0.4, 0.31, 0.23], [-0.46, 0.57, 0.17])
  fork([0.56, -0.04, 0.31], [0.04, 0.84, -0.28])
  fork([0.24, -0.18, -0.5], [0.47, 0.5, 0.18])
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

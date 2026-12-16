import * as T from 'three'
import { plot } from './forecourt.js'
import { isLake } from './lake.js'
import { terrainAt } from './terrain.js'
import { canopy } from './garden-canopy.js'
import { finishes } from './surfaces.js'
import { Kit, Skin } from './shore-parts.js'

// In the station frame the shore bends away from the rails on the approach
// to the timber bridge. Leave the walk and the level crossing between beds.
// Each tree has a station offset, lateral offset, height, spread, trunk lean
// and optional overhang above the pedestrian approach.
const pines = [
  [-40.36, -14.27, 2.81, 1.18, 0.69],
  [-36.51, -13.43, 2.48, 1.09, 0.87],
  [-33.32, -12.62, 2.12, 0.89, 0.58],
  [-31.45, -5.27, 1.78, 0.64, -0.14],
  [-38.23, -6.69, 2.32, 0.83, -0.38],
  [-42.1, -7.46, 2.74, 0.94, -0.61],
  [-4.72, -11.54, 1.74, 0.78, 0.196],
  [2.48, -11.36, 2.36, 1.01, 0.23],
  [6.52, -6.13, 2.78, 1.07, 0.105],
  [12.6, -5.68, 2.08, 0.91, -0.23],
  [18.4, -6.9, 2.32, 1.04, -0.24],
  [-34.88, -12.58, 2.69, 0.86, 0.11, 1.48],
  [-34.62, -5.98, 1.9, 0.72, -0.08],
]
const shade = [0x29482b, 0x274527, 0x335126, 0x375632, 0x3b5d31]
const gold = [0x97a43d, 0xb1b549, 0xa5af38, 0x949f32]
const leaf = [0x608039, 0x4a6e2e, 0x608139, 0x527a39]
const chalk = [0xb7b5a3, 0xb9b6a8, 0xd3d0bc, 0x8a877c, 0xd7d2c1]

function site(u, v, h) {
  const [x, z] = plot(u, v)
  return { x, y: terrainAt(x, z) + h, z }
}

// Flatten the underside and scallop the rims of the clipped foliage.
// A smaller opaque core remains behind the individual translucent sprays.
function mass(stone) {
  const geo = new T.IcosahedronGeometry(1, stone ? 1 : 0)
  const p = geo.attributes.position,
    colors = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const r = 1 + 0.096 * Math.sin(9 * x + 7 * z) + 0.064 * Math.sin(6 * y + 5 * x - 3 * z)
    if (stone) {
      const t = Math.max(0, y + 0.21 * x)
      p.setXYZ(i, (x + 0.18 * y) * r, Math.tanh(1.4 * y) * r + 0.14 * x, z * r)
      const moss = Math.max(0, Math.sin(5 * x + 3 * z) + 0.21) * t
      const wet = 0.76 + 0.3 * y
      colors.push(wet - 0.36 * moss, wet - 0.2 * moss, wet - 0.5 * moss)
    } else {
      p.setXYZ(i, x * r, (y > 0 ? y : y * 0.46) * r, z * r)
      const l = 0.62 + 0.31 * y
      colors.push(l, l * 1.02, l * 0.85)
    }
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  return geo
}

function niwaki(parts, rand, [u, v, height, width, lean, overhang = 0]) {
  const azimuth = rand() * 6.28
  const bark = 0x837866
  const limb = (a, b, w, color = bark) => parts.beam(color, a, b, w, w, 'branch')
  const joints = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8
    const bend = lean * t ** 2.8 + 0.07 * Math.cos(t * 8) + overhang * Math.max(0, 4 * t - 3)
    return site(u + 0.11 * Math.sin(t * 5 + azimuth) + 0.16 * t, v + bend, height * t)
  })
  const stem = (t) => {
    const i = Math.min(7, Math.floor(t * 8)),
      f = t * 8 - i
    const a = joints[i],
      b = joints[i + 1]
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f }
  }
  for (let i = 0; i < 8; i++) {
    const t = i / 8,
      thickness = 0.131 * (1 - 0.73 * t)
    limb(stem(t), stem(t + 0.125), thickness)
  }
  // The main branches alternate around a curved trunk. A short rising
  // elbow, then an outward fork, holds a distinct pad of evergreen foliage.
  for (let i = 0; i < 16; i++) {
    const tier = (i + rand() * 0.52) / 16
    const angle = azimuth + 2.4 * i + 0.23 * rand()
    const lift = 0.24 + 0.642 * tier
    const a = stem(lift),
      b = stem(lift + 0.074)
    const radius = width * (0.71 - 0.39 * tier) * (0.73 + rand() * 0.44)
    let dx = Math.cos(angle) * radius,
      dz = Math.sin(angle) * radius
    // Prune low limbs parallel to the bridge approach, letting the upper
    // sprays reach over the path only once they clear the walking height.
    if (u < -27 && b.y < 2.12) {
      const across = (dx * 0.789 + dz * 0.614) * 0.66
      dx -= across * 0.789
      dz -= across * 0.614
    }
    const elbow = { x: a.x + dx * 0.45, y: b.y - 0.024, z: a.z + dz * 0.45 }
    const tip = { x: b.x + dx, y: b.y + 0.038, z: b.z + dz }
    limb(a, elbow, 0.059 - 0.022 * tier)
    limb(elbow, tip, 0.043 - 0.016 * tier, 0x988a76)
    for (const dir of [-1, 1]) {
      limb(tip, { x: tip.x - dir * dz * 0.32, y: tip.y + 0.09, z: tip.z + dir * dx * 0.32 }, 0.023)
    }
    const tint = shade[Math.floor(rand() * shade.length)]
    const spread = width * (0.324 + rand() * 0.18) * (1 - 0.24 * tier)
    const h = 0.086 + rand() * 0.059
    parts.piece('pad', tint, tip.x, tip.y + 0.091, tip.z, spread, h, spread * 0.87, 0, angle)
    for (let j = 0; j < 6; j++) {
      const phase = angle + j * 1.047,
        reach = j ? spread * 0.65 : 0
      const x = tip.x + reach * Math.cos(phase),
        z = tip.z + reach * Math.sin(phase)
      const y = tip.y + (j ? 0.105 : 0.141) + 0.02 * rand()
      parts.piece(
        'spray',
        tint,
        x,
        y,
        z,
        spread * 0.71,
        h,
        spread * 0.66,
        0.11 * rand(),
        phase,
        0.06 * rand(),
      )
    }
  }
}

function softBanks(group) {
  // Small turfed berms taper to the existing grade on both sides of the walk.
  const turf = new Skin()
  for (const [start, end, across, width, rise] of [
    [-44.9, -31.98, (u) => 0.235 * (u + 40) - 13.9, 0.7, 0.179],
    [-43.75, -30.15, (u) => 0.224 * (u + 38) - 7.05, 0.51, 0.137],
    [-9.2, 20, (u) => -11.76 - 0.0021 * u * u, 0.71, 0.16],
    [-16, 24, (u) => -5.43 - 0.0021 * u * u, 1.51, 0.149],
  ]) {
    const count = Math.ceil((end - start) * 2)
    const path = Array.from({ length: count + 1 }, (_, i) => start + ((end - start) * i) / count)
    turf.sheet(
      path,
      8,
      (u, t) => {
        const a = (u - start) / (end - start),
          v = across(u) + 0.105 * Math.sin(0.93 * u)
        const f = 0.78 + 0.17 * Math.cos(0.63 * u) + 0.07 * Math.sin(2 * u + 0.71)
        const cap = Math.min(1, Math.min(a, 1 - a) * 9)
        return site(u, v + (2 * t - 1) * width * f, rise * 4 * t * (1 - t) * f * cap - 0.012)
      },
      0x829943,
    )
  }
  const grass = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.91 })
  grass.onBeforeCompile = (shader) => {
    shader.uniforms.lawn = { value: finishes.grass?.albedo }
    shader.vertexShader =
      'varying vec2 vBerm;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBerm=position.xz;')
    shader.fragmentShader =
      'varying vec2 vBerm; uniform sampler2D lawn;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        vec3 turf=texture2D(lawn,vBerm*.112).rgb;
        diffuseColor.rgb*=.48+3.6*turf;
      `,
      )
  }
  turf.finish(group, '春笋站 · 滨水草坡', grass, false)
}

function lowerPlanting(parts, rand) {
  const pick = (colors) => colors[Math.floor(rand() * colors.length)]
  function shrub(u, v, r, colors, h) {
    const top = site(u, v, h)
    const tint = pick(colors)
    if (colors === leaf && Math.sin(u * 3 + v) > 0.05) {
      // Clusters follow the rounded outer surface instead of forming a
      // horizontal band through the centre of the shrub.
      const color = u < 0 ? 0xf0e6ce : 0xf2cfc1
      for (let i = 0; i < 7; i++) {
        const a = u + 2.4 * i,
          reach = r * Math.sqrt((i + 0.4) / 7) * 0.88
        const y = top.y + 0.86 * Math.sqrt(r * r - reach * reach)
        parts.piece(
          'detail',
          color,
          top.x + reach * Math.cos(a),
          y,
          top.z + reach * Math.sin(a),
          0.048,
          0.031,
          0.042,
        )
      }
    }
    parts.piece('pad', tint, top.x, top.y, top.z, r, r * 0.76, r * 0.87, 0, rand() * 6.28)
    for (let i = 0; i < 8; i++) {
      const a = i * 2.399,
        k = r * Math.sqrt(i / 8) * 0.86
      parts.piece(
        'spray',
        pick(colors),
        top.x + k * Math.cos(a),
        top.y + r * (0.54 - i * 0.072),
        top.z + k * Math.sin(a),
        r * 0.78,
        r * 0.72,
        r * 0.79,
        rand() * 0.31,
        a,
      )
    }
  }
  for (const [u, v, , w] of pines) {
    for (let j = 0; j < 3; j++) {
      const q = u + (j - 1) * 0.61 * w
      const a = v + 0.28 * (rand() - 0.5)
      if (j !== 1) shrub(q, a, w * (0.31 + 0.19 * rand()), leaf, 0.156)
      const p = site(q + 0.23, a - 0.18, 0.09)
      const r = 0.23 + 0.22 * rand()
      parts.piece('stone', pick(chalk), p.x, p.y, p.z, r, 0.53 * r, r * 0.83, 0.2 * rand(), 6.28 * rand())
    }
  }
  // Short ribbons of golden privet, with open grass between the groups.
  for (const [u, v, n, tilt] of [
    [-43.1, -7.64, 7, 0.215],
    [-38.2, -13.44, 8, 0.215],
    [-34.2, -5.75, 5, 0.2],
    [-13.2, -5.73, 9, 0.035],
    [-3, -5.2, 7, -0.04],
    [8, -5.73, 8, -0.044],
    [15, -6.07, 6, -0.057],
  ]) {
    for (let j = 0; j < n; j++) {
      const dist = 0.43 * j
      shrub(
        u + dist,
        v + dist * tilt + 0.086 * Math.sin(j),
        0.368 + 0.056 * rand(),
        gold,
        0.186 + 0.037 * rand(),
      )
    }
  }
  for (const [u, v] of [
    [-18, -11.9],
    [-7, -11.35],
    [-1.76, -11.68],
    [4.5, -6.19],
    [10.9, -12.12],
    [18.2, -6.3],
  ]) {
    const p = site(u, v, 0.143)
    const r = 0.42 + 0.19 * rand()
    parts.piece('stone', 0xe2dfca, p.x, p.y, p.z, r * 1.31, r, r * 0.93, 0.18, rand() * 6.28, 0.12)
    for (let j = 0; j < 3; j++)
      shrub(u + 0.53 * Math.cos(j * 2.1), v + 0.42 * Math.sin(j * 2.1), 0.32 + 0.18 * rand(), leaf, 0.094)
  }
}

// Follow the actual edge of the lake as it curves past the station. The
// low pebbles sit between the reeds and the larger, partly immersed rocks.
function shoreGravel(parts, rand) {
  for (let i = 0; i < 97; i++) {
    const u = -17 + i * 0.39
    let wet = -18,
      dry = -8
    for (let j = 0; j < 9; j++) {
      const mid = (wet + dry) / 2
      if (isLake(...plot(u, mid))) wet = mid
      else dry = mid
    }
    const count = 3 + Math.floor(1.9 * Math.sin(0.67 * u) + 1.15 * Math.cos(1.21 * u))
    for (let j = 0; j < count; j++) {
      const reach = rand() * 0.93 - 0.61
      const r = 0.043 + 0.122 * rand() ** 1.4
      const q = site(u + (rand() - 0.5) * 0.39, dry + reach, Math.min(0, reach * 0.405) - 0.024)
      const color = chalk[Math.floor(rand() * chalk.length)]
      parts.piece('detail', color, q.x, q.y, q.z, r, 0.61 * r, r * 0.87, 0.23 * rand(), 6.28 * rand())
    }
  }
}

export function springPlanting(parent) {
  let seed = 6371
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const parts = new Kit('春笋站 · 罗汉松与石景')
  for (const tree of pines) niwaki(parts, rand, tree)
  lowerPlanting(parts, rand)
  shoreGravel(parts, rand)
  const foliage = canopy(rand)
  const group = parts.finish(parent, {
    branch: {
      geometry: new T.CylinderGeometry(0.391, 0.5, 1, 6, 1, true).rotateZ(-Math.PI / 2),
      material: new T.MeshStandardMaterial({ roughness: 0.84 }),
    },
    spray: { geometry: foliage.geometry, material: foliage.material, castShadow: false },
    pad: { geometry: mass(false), material: new T.MeshLambertMaterial({ vertexColors: true }) },
    stone: {
      geometry: mass(true),
      material: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
    },
    detail: {
      geometry: new T.IcosahedronGeometry(1, 0),
      material: new T.MeshLambertMaterial(),
      castShadow: false,
    },
  })
  softBanks(group)
}

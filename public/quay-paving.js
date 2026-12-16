import * as T from 'three'
import { islandBanks, islandBridges, isIsland } from './lake.js'
import { finishes } from './surfaces.js'
import { quayTrees } from './quay-trees.js'

// The central lane winds between the two rows. The first gangway approaches
// along -Z, the remaining two cross the channel along +X.
const lane = [
  [17.2, -962],
  [28, -961.8],
  [38, -958],
  [46, -956.8],
  [57, -955.4],
  [68, -954],
  [78, -952.85],
  [90, -950.8],
  [99, -950.6],
  [106, -950],
  [118, -945.55],
  [131, -940.6],
  [141, -934],
  [149, -928],
  [155, -920],
  [163, -914],
  [169.5, -906.5],
  [177.5, -896],
  [181.9, -885],
  [184.3, -874],
  [185.6, -865],
  [184.1, -857],
  [183.25, -847],
  [182.8, -840],
  [181.8, -831],
  [180.5, -823],
  [180, -816],
]
const sideLanes = [
  [
    [73.6, -959.2],
    [74, -953.25],
  ],
  [
    [186, -892],
    [179, -892],
  ],
  [[183, -844]],
]

// The short timber link between the two courts sits on the walking surface.
// It changes the finish of this path without opening another water crossing.
const link = [
  [161.4, -884.8],
  [145.8, -895.3],
]
function layBoards(b) {
  const [[x, z], [u, v]] = link
  const dx = u - x,
    dz = v - z,
    length = Math.hypot(dx, dz)
  const point = (t, w) => [x + dx * t - (dz * w) / length, 0.018, z + dz * t + (dx * w) / length]
  const n = Math.ceil(length / 0.235)
  for (let i = 0; i < n; i++) {
    const a = (i + 0.02) / n,
      c = (i + 0.98) / n
    const tone = [0xa17b5a, 0xb7906d, 0x987452][i % 3]
    b.quad('wood', tone, point(a, -0.85), point(a, 0.85), point(c, 0.85), point(c, -0.85), [0, 0, 0.85, 0.12])
  }
}

// Store distances to paving, building, water and trunk in one small local
// texture. At 25 cm spacing even the 10 cm double stone edging can be
// reconstructed by filtering the distances before applying the thresholds.
const left = 12,
  top = -984,
  width = 816,
  height = 712,
  scale = 4
const index = (x, z) => (Math.floor((z - top) * scale) * width + Math.floor((x - left) * scale)) * 4
function segment(field, [x, z], [u, v], channel, radius = 0) {
  const dx = u - x,
    dz = v - z,
    inv = 1 / (dx * dx + dz * dz || 1)
  const margin = channel === 0 ? radius + 2.4 : 5.4
  const i0 = Math.max(0, Math.floor((Math.min(x, u) - left - margin) * scale))
  const i1 = Math.min(width, Math.ceil((Math.max(x, u) - left + margin) * scale))
  const j0 = Math.max(0, Math.floor((Math.min(z, v) - top - margin) * scale))
  const j1 = Math.min(height, Math.ceil((Math.max(z, v) - top + margin) * scale))
  for (let j = j0; j < j1; j++) {
    const b = top + (j + 0.5) / scale - z
    for (let i = i0; i < i1; i++) {
      const a = left + (i + 0.5) / scale - x
      const t = Math.min(1, Math.max(0, (a * dx + b * dz) * inv))
      const d = Math.sqrt((a - dx * t) ** 2 + (b - dz * t) ** 2)
      const k = (j * width + i) * 4 + channel
      field[k] = Math.min(field[k], Math.round((d - radius + (channel === 0 ? 2 : 0)) * 48))
    }
  }
}

function pavingField(houses) {
  const field = new Uint8Array(width * height * 4).fill(255)
  const path = (line, radius) => {
    for (let i = 1; i < line.length; i++) segment(field, line[i - 1], line[i], 0, radius)
  }
  path(lane, 1.7)
  path([[180.7, -889], [176, -888.7], [168.5, -886.5], ...link, [136, -895.8], [126, -895]], 0.94)
  path(
    [
      [180.5, -823],
      [170, -825.5],
      [156, -832],
      [151.5, -841],
      [151, -854],
      [151, -868],
      [149, -880],
      link[1],
    ],
    1.06,
  )
  path(
    [
      link[1],
      [129, -903],
      [112, -909],
      [95, -920],
      [85, -925.5],
      [76, -929],
      [67, -932],
      [67, -936],
      [68, -943],
      [68.8, -954],
    ],
    1.06,
  )
  path(
    [
      [28, -961.8],
      [30, -965.5],
      [35, -970],
      [37, -976],
    ],
    0.94,
  )
  islandBridges.forEach(({ x, z, w, d }, i) => {
    const landing = d > w ? [x, z + d / 2 - 2] : [x - w / 2 + 2, z]
    path([landing, ...sideLanes[i]], 1.46)
  })
  const bank = islandBanks
    .map((p) => [p.left, p.z])
    .concat(islandBanks.toReversed().map((p) => [p.right, p.z]))
  for (let i = 1; i < bank.length; i++) segment(field, bank[i - 1], bank[i], 2)
  for (const { x, z } of quayTrees) segment(field, [x, z], [x, z], 3)
  for (const { x, z, ring, yaw, w, style } of houses) {
    for (let i = 0; i < ring.length; i++) segment(field, ring[i], ring[(i + 1) % ring.length], 1)
    // Two narrow walks from each threshold meet the public lane or the
    // waterside promenade. This also leaves grass between adjacent courts.
    for (const side of [-1, 1]) {
      const dx = Math.cos(yaw) * side,
        dz = -Math.sin(yaw) * side
      const at = (r) => [x + r * dx, z + r * dz]
      const start = w / 2
      let r = start + 1
      for (; r < start + 16; r += 0.25) {
        const p = at(r),
          k = index(...p)
        if (!isIsland(...p) || field[k] < 64 || field[k + 2] < 68) break
      }
      segment(field, at(start), at(r), 0, style === 'teahouse' ? 1.35 : 1.03)
    }
  }
  return field
}

function flagstones(field, stone) {
  const plan = new T.DataTexture(field, width, height)
  plan.needsUpdate = true
  plan.minFilter = plan.magFilter = T.LinearFilter
  const mat = new T.MeshStandardMaterial({ map: stone, roughness: 0.77, side: T.DoubleSide })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.quay = { value: plan }
    shader.uniforms.meadow = { value: finishes.grass?.albedo }
    shader.uniforms.granite = { value: finishes.stone?.albedo }
    shader.fragmentShader =
      `
      uniform sampler2D quay, meadow, granite;
    ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      vec2 p = vMapUv;
      vec2 atlasUV = (p - vec2(${left}., ${top}.)) / vec2(${width / scale}., ${height / scale}.);
      vec4 distances = texture2D(quay, atlasUV) * (255. / 48.);
      float lane = distances.r - 2., house = distances.g, bank = distances.b, tree = distances.a;
      float aa = clamp(length(fwidth(p)) * .52, .015, .42);
      vec3 lawn = texture2D(meadow, p * .19).rgb;
      vec3 grain = texture2D(granite, p * .28).rgb;
      vec3 ashlar = texture2D(map, mat2(.8,.6,-.6,.8) * p / 2.6).rgb;
      vec3 setts = texture2D(map, p / vec2(1.54, 1.42)).rgb;
      float wave = sin(p.x * .57 + p.y * .13) + sin(p.y * .82 - p.x * .17);
      float apron = min(house - 1.62, bank - 2.09);
      float edge = min(apron, lane);
      float turf = smoothstep(.19-aa, .19+aa, edge - .05*wave);
      turf = max(turf, 1. - smoothstep(1.12-aa, 1.12+aa, tree));
      vec3 slate = setts * vec3(.24, .258, .25) * (.80 + .9 * grain);
      vec3 walk = ashlar * vec3(.565, .576, .53) * (.78 + .71 * grain);
      vec3 rock = mix(walk, slate, smoothstep(-aa, aa, lane));
      float seam = min(abs(lane + .095), abs(edge - .115));
      float rim = 1. - smoothstep(.045-aa,.045+aa,seam);
      rock *= 1. - .65 * rim * min(1., .074 / aa);
      lawn *= vec3(.74,1.78,.88) * (1.07 + .14*wave);
      lawn *= .6 + .4 * smoothstep(.04, .6, edge);
      // Two small arrival courts have inset river-pebble rosettes. Reflect
      // the motif into eight sectors to retain smooth, antialiased curves.
      vec2 q = p.x < 80. ? p - vec2(30.,-966.) : p - vec2(156.,-832.);
      float size = p.x < 80. ? 4.31 : 3.24;
      float radius = length(q);
      float court = 1.-smoothstep(size-aa, size+aa, radius);
      vec2 sector = vec2(max(abs(q.x),abs(q.y)),min(abs(q.x),abs(q.y)));
      float petal = min(length(sector-vec2(.94,.0)),length(sector-vec2(.665)));
      float ring = min(abs(radius - size + .32),abs(radius - 1.84));
      float band = min(ring,abs(petal - .754));
      float ink = 1.-smoothstep(.065-aa,.065+aa,band);
      vec3 inlay = mix(walk,slate*.73,ink * min(1.,.11/aa));
      rock = mix(rock,inlay,court);
      turf *= 1. - court;
      float ao = (.47 + .53*smoothstep(.0,2.4,house)) * (.41 + .59*smoothstep(.0,3.6,tree));
      diffuseColor.rgb = mix(rock, lawn, turf) * ao;
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
      float roughnessFactor = mix(.56 + .11 * ashlar.g, .91, turf);
    `,
        )
  }
  mat.customProgramCacheKey = () => 'quay-flagstones'
  return mat
}

// Short arching leaves, seed heads and a few low flowering clumps, all in
// one batch. Keep the middle of the grass courts open and below knee level.
function garden(b, field, houses, rand) {
  const greens = [0x587331, 0x94a636, 0x3a682d, 0x688633, 0x547c48]
  const bloom = [0xf4ddb3, 0xf2a069, 0xdc7990, 0xffefd4]
  for (let i = 0; i < 6800; i++) {
    const x = left + rand() * (width / scale),
      z = top + rand() * (height / scale)
    if (!isIsland(x, z) || Math.hypot(x - 30, z + 966) < 4.85 || Math.hypot(x - 156, z + 832) < 3.8) continue
    const k = index(x, z)
    if (field[k] < 132 || field[k + 1] < 106 || field[k + 2] < 132) continue
    if (houses.some((h) => Math.abs(x - h.x) < h.extent.w / 2 && Math.abs(z - h.z) < h.extent.d / 2)) continue
    const shade = field[k + 3] < 117
    if (!shade && field[k + 2] > 220 && field[k] > 160 && rand() < 0.64) continue
    const h = 0.18 + rand() * (shade ? 0.34 : 0.21)
    const tint = greens[Math.floor(rand() * greens.length)]
    const flowers = rand() < 0.22
    for (let j = 0; j < 11; j++) {
      const a = j * 2.4 + x,
        dx = Math.cos(a),
        dz = Math.sin(a)
      const r = 0.13 + 0.28 * rand(),
        y = h * (0.56 + rand() * 0.6)
      const leaf = (t, d, lift) => [x + dx * t * r - dz * d, lift, z + dz * t * r + dx * d]
      b.quad(
        'leaf',
        j % 3 ? tint : greens[(j + 1) % greens.length],
        leaf(0.1, 0, 0),
        leaf(0.53, 0.088, y * 0.86),
        leaf(1, 0, y),
        leaf(0.55, -0.083, y * 0.68),
      )
      if (!flowers || j % 3) continue
      b.quad(
        'leaf',
        bloom[j % 4],
        leaf(0.85, 0, y - 0.03),
        leaf(0.94, 0.048, y + 0.021),
        leaf(1.13, 0, y + 0.064),
        leaf(0.99, -0.053, y + 0.036),
      )
    }
  }
}

export function courtPaving(b, buildings, stone, rand) {
  const houses = buildings.filter((h) => h.group === 'B15')
  const field = pavingField(houses)
  layBoards(b)
  garden(b, field, houses, rand)
  return flagstones(field, stone)
}

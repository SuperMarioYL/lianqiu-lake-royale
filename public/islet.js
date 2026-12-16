import * as T from 'three'
import { Block } from './architecture.js'
import { bayMaterial, trimLights } from './terraces.js'
import { dusk } from './daylight.js'
import { finishes } from './surfaces.js'
import { islet, poolEdge } from './islet-site.js'

const { bays, pitch, plinth, gallery, hall, eaves, ridge, pool } = islet
const length = bays * pitch
const pier = 0.84,
  spring = 4.78,
  radius = (pitch - pier) / 2,
  lintel = 7.32
const pearl = 0xfff7e8,
  ivory = 0xede2cf,
  sandstone = 0xd5c4aa,
  shade = 0xad9c85
const bronze = 0x694833,
  brass = 0xc49359,
  timber = 0x835437,
  ink = 0x283134
const sides = [-1, 1]

function frame(block, x, z, face = 0) {
  block.x = x
  block.z = z
  block.face(face)
}

function column(shell, detail, x, z) {
  shell.box(x, lintel / 2, z, pier, lintel, pier, ivory)
  shell.box(x, 0.19, z, plinth - 0.04, 0.38, plinth - 0.04, sandstone)
  shell.box(x, spring - 0.125, z, 1.17, 0.25, 1.17, pearl)
  for (const [y, w, h, color] of [
    [0.06, plinth, 0.12, shade],
    [0.424, 1.07, 0.088, pearl],
    [0.53, 0.96, 0.13, sandstone],
    [0.645, 1.01, 0.1, ivory],
    [0.736, 0.92, 0.082, pearl],
    [spring - 0.645, 0.945, 0.083, sandstone],
    [spring - 0.52, 0.905, 0.166, ivory],
    [spring - 0.39, 0.997, 0.103, pearl],
    [spring - 0.295, 1.067, 0.09, sandstone],
  ])
    detail.box(x, y, z, w, h, w, color)
}

// Build the spandrel and the curved underside independently of its applied
// stonework, so the open bays stay hollow even at the farthest LOD.
function arch(shell, detail, x, glazed) {
  const front = pier / 2,
    back = glazed ? -0.14 : -front
  const point = (t, r, z) => [x + r * Math.cos(t), spring + r * Math.sin(t), z]
  const segments = 18
  for (let i = 0; i < segments; i++) {
    const a = (i * Math.PI) / segments,
      b = ((i + 1) * Math.PI) / segments
    const p = point(a, radius, front),
      q = point(b, radius, front)
    const u = point(a, radius, back),
      v = point(b, radius, back)
    shell.quad('trim', ivory, q, p, [p[0], lintel, front], [q[0], lintel, front])
    shell.quad('trim', sandstone, p, q, v, u)
    if (!glazed) shell.quad('trim', ivory, u, v, [v[0], lintel, back], [u[0], lintel, back])
  }
  for (const s of glazed ? [1] : sides) {
    // Alternate voussoirs, with a proud central key and a receding inner bead.
    const band = (a, b, ri, ro, zi, zo, color) => {
      const at = (t, r, d) => point(t, r, s * (front + d))
      detail.quad('trim', color, at(a, ri, zi), at(a, ro, zo), at(b, ro, zo), at(b, ri, zi))
    }
    for (let i = 0; i < 17; i++) {
      const a = (i * Math.PI) / 17 + 0.0025,
        b = ((i + 1) * Math.PI) / 17 - 0.0025
      const key = i === 8,
        r = radius + (key ? 0.46 : 0.305),
        depth = key ? 0.192 : 0.122
      band(a, b, radius - 0.021, radius + 0.045, 0, 0.086, sandstone)
      band(a, b, radius + 0.045, radius + 0.092, 0.086, 0.056, pearl)
      band(a, b, radius + 0.092, r, 0.056, depth, i % 3 ? pearl : 0xf2e6ce)
      band(a, b, r, r + 0.036, depth, 0, sandstone)
    }
  }
}

// A complete glazing panel sits behind the masonry, with a bronze sunburst
// in front of the fanlight. The campus room shader supplies depth and light.
function windowBay(shell, detail, x, index) {
  const h = spring + radius
  shell.panel(x, h / 2, -0.14, 2 * radius, h, 0xc5deeb, 'bays', [index, 0, index + 1, 0.998])
  shell.trim(x, 0.195, -0.16, 2 * radius, 0.39, 0.685, sandstone)
  shell.trim(x, spring - 0.07, -0.14, 2 * radius, 0.14, 0.128, bronze)
  for (let i = -2; i <= 2; i++) {
    const pos = x + (i * (radius - 0.047)) / 2
    detail.trim(pos, spring / 2, -0.135, 0.081, spring, 0.078, ink)
    detail.trim(pos, spring / 2, -0.056, 0.027, spring, 0.026, brass)
  }
  detail.trim(x, 2.91, -0.136, 2 * radius, 0.103, 0.102, bronze)
  detail.trim(x, 0.455, -0.12, 2 * radius, 0.087, 0.71, pearl)
  for (let i = 1; i < 8; i++) {
    const t = (i * Math.PI) / 8,
      c = Math.cos(t),
      s = Math.sin(t)
    const spoke = (r, d) => [x + r * c - d * s, spring + r * s + d * c, -0.04]
    detail.quad('trim', bronze, spoke(0, -0.03), spoke(radius, -0.03), spoke(radius, 0.03), spoke(0, 0.03))
  }
}

function sconce(shell, detail, x) {
  const z = pier / 2
  detail.trim(x, 2.72, z, 0.184, 0.9, 0.085, bronze)
  detail.trim(x, 2.99, z, 0.084, 0.084, 0.38, brass)
  detail.box(x, 2.89, z + 0.3, 0.328, 0.102, 0.328, bronze)
  shell.box(x, 2.58, z + 0.3, 0.232, 0.548, 0.232, 0xffddab, 'light')
  detail.box(x, 2.273, z + 0.3, 0.277, 0.074, 0.277, bronze)
  for (const s of sides)
    for (const t of sides) {
      detail.box(x + 0.118 * s, 2.58, z + 0.3 + 0.118 * t, 0.027, 0.55, 0.027, bronze)
    }
}

function building(shell, detail, center, rows) {
  const glazed = center === hall,
    depth = rows * pitch
  for (const b of [shell, detail]) frame(b, 0, center)
  for (let i = 0; i <= bays; i++) {
    for (let j = 0; j <= rows; j++) {
      if (j === 0 || j === rows || i === 0 || i === bays) {
        column(shell, detail, i * pitch - length / 2, j * pitch - depth / 2)
      }
    }
  }
  // The entablature follows all four sides. Only the hall has a closed roof.
  for (let face = 0; face < 4; face++) {
    const count = face % 2 ? rows : bays,
      width = count * pitch
    const [dx, dz] = [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
    ][face]
    const reach = (face % 2 ? length : depth) / 2
    for (const b of [shell, detail]) frame(b, dx * reach, center + dz * reach, face)
    for (let i = 0; i < count; i++) {
      const x = (i + 0.5) * pitch - width / 2
      arch(shell, detail, x, glazed)
      if (glazed) windowBay(shell, detail, x, i + face * bays)
    }
    if (face % 2 === 0) {
      for (let i = 0; i <= count; i++) sconce(shell, detail, i * pitch - width / 2)
    }
    // The short beams end at the inner face of each long beam.
    function course(b, y, height, w, color) {
      b.box(0, y, 0, width + (face % 2 ? -w : w), height, w, color)
    }
    course(shell, 7.58, 0.52, 1.11, ivory)
    course(shell, eaves - 0.14, 0.28, 1.46, pearl)
    course(detail, 7.357, 0.074, 1.25, sandstone)
    course(detail, 7.704, 0.104, 1.29, pearl)
    course(detail, 7.798, 0.084, 1.36, shade)
    course(detail, 8.055, 0.053, 1.55, sandstone)
    for (let j = 0; j < count * 9; j++) {
      detail.box(((j + 0.5) * pitch) / 9 - width / 2, 7.596, 0.61, 0.18, 0.154, 0.136, pearl)
    }
  }
}

// Courses run parallel to the eaves. Stop each raised barrel tile at the
// diagonal hip, then cover the junction with a larger rounded ridge tile.
function roof(shell, detail) {
  const run = pitch + 1,
    half = length / 2 + 1
  const base = eaves + 0.15,
    top = ridge - 0.175
  const clay = [0xc05a35, 0xcf6944, 0xbd502e, 0xd9774c, 0xc8643b]
  for (const b of [shell, detail]) frame(b, 0, hall)
  shell.box(0, eaves + 0.075, 0, 2 * half, 0.15, 2 * run, timber)
  for (let side = 0; side < 4; side++) {
    for (const b of [shell, detail]) frame(b, 0, hall, side)
    const w = side % 2 ? run : half,
      reach = side % 2 ? half : run
    const at = (x, t, y = 0) => [x, base + ((top - base) * t) / run + y, reach - t]
    const crest = at(w - run, run)
    shell.quad('trim', 0xbf5735, at(-w, 0), at(w, 0), crest, side % 2 ? crest : at(run - w, run))
    for (let i = 1; i < 14; i++) {
      const t = (run * i) / 14
      detail.quad(
        'trim',
        0x8b3c24,
        at(t - w, t, 0.003),
        at(w - t, t, 0.003),
        at(w - t, t, 0.029),
        at(t - w, t, 0.029),
      )
    }
    const count = Math.round((2 * w) / 0.258)
    for (let i = 0; i < count; i++) {
      const x = (2 * w * (i + 0.5)) / count - w,
        end = Math.min(run, w - Math.abs(x))
      const color = clay[(i * 7 + side + Math.floor(i / 9)) % clay.length]
      const roll = (j, t) =>
        at(x + 0.081 * Math.cos((j * Math.PI) / 3), t, 0.078 * Math.sin((j * Math.PI) / 3))
      for (let j = 0; j < 3; j++) {
        detail.quad('trim', color, roll(j + 1, -0.044), roll(j, -0.044), roll(j, end), roll(j + 1, end))
      }
      detail.quad('trim', 0x773521, roll(0, -0.044), roll(1, -0.044), roll(2, -0.044), roll(3, -0.044))
    }
  }
  frame(shell, 0, hall)
  function cap(a, b) {
    const angle = Math.atan2(b[2] - a[2], b[0] - a[0])
    const at = ([x, y, z], j) => {
      const r = 0.175 * Math.cos((j * Math.PI) / 8)
      return [x + r * Math.sin(angle), y + 0.175 * Math.sin((j * Math.PI) / 8), z - r * Math.cos(angle)]
    }
    for (let j = 0; j < 8; j++) shell.quad('trim', 0xe08753, at(a, j), at(b, j), at(b, j + 1), at(a, j + 1))
  }
  cap([run - half, top, 0], [half - run, top, 0])
  for (const i of sides) for (const j of sides) cap([i * half, base, j * run], [i * (half - run), top, 0])
}

function pergola(shell, detail) {
  for (const b of [shell, detail]) frame(b, 0, gallery)
  for (let i = 0; i <= bays; i++) {
    const x = i * pitch - length / 2
    if (i > 0 && i < bays) {
      shell.box(x, 7.76, 0, 0.29, 0.44, pitch - 1.1, timber)
      detail.box(x, 7.58, 0, 0.37, 0.08, pitch - 1.1, bronze)
    }
    if (i === bays) continue
    for (let j = 1; j <= 5; j++) {
      detail.box(x + (pitch * j) / 6, 8, 0, 0.115, 0.216, pitch - 1.2, timber)
    }
  }
}

function court(shell, detail) {
  for (const b of [shell, detail]) frame(b, 0, 0)
  // Match the top of the paving all the way to the lawn on the outside.
  const edge = [
    [-17.4, -16.75],
    [17.4, -16.75],
    [17.4, 17.7],
    [-17.4, 17.7],
  ]
  for (let i = 0; i < 4; i++) {
    const [x, z] = edge[i],
      [u, v] = edge[(i + 1) % 4]
    shell.quad('trim', shade, [x, 0, z], [u, 0, v], [u, 0.045, v], [x, 0.045, z])
  }
  const slab = (l, r, a, b, type = 'stone') => {
    const y = 0.045,
      scale = type === 'stone' ? 4.5 : 2.4
    shell.quad(
      type,
      0xffffff,
      [l, y, b],
      [r, y, b],
      [r, y, a],
      [l, y, a],
      [l / scale, -b / scale, r / scale, -a / scale],
    )
  }
  slab(-17.4, 17.4, -16.75, -5.25)
  slab(-17.4, 17.4, 2.25, 17.7)
  slab(-7.5, 7.5, -5.25, 2.25)
  for (const s of sides) {
    const x = s * 11.1
    slab(x - 3.6, x + 3.6, -5.25, 2.25, 'lawn')
    slab(16.05 * s - 1.35, 16.05 * s + 1.35, -5.25, 2.25)
    for (const t of sides) {
      shell.box(x + 3.6 * t, 0.047, pool.z, 0.23, 0.094, 7.5, sandstone)
      shell.box(x, 0.047, pool.z + 3.75 * t, 7.43, 0.094, 0.23, sandstone)
      detail.box(x + 3.84 * t, 0.035, pool.z, 0.12, 0.07, 8.02, bronze)
      detail.box(x, 0.035, pool.z + 3.99 * t, 7.6, 0.07, 0.12, bronze)
    }
    detail.box(16.92 * s, 0.038, 0.475, 0.114, 0.076, 33.72, shade)
    detail.box(0, 0.038, gallery + 1.52 * s, 33.7, 0.076, 0.127, bronze)
  }
  // The lip and collision share the same ellipse. A shallow, still mirror
  // with two recessed courses keeps the view across the garden clear.
  for (let i = 0; i < pool.sides; i++) {
    const p = (j, inset, y) => {
      const [x, z] = poolEdge(j, inset)
      return [x, y, z]
    }
    const band = (u, a, v, b, color) => {
      shell.quad('trim', color, p(i, u, a), p(i + 1, u, a), p(i + 1, v, b), p(i, v, b))
    }
    band(0.072, 0, 0.072, 0.225, shade)
    band(0.072, 0.225, 0, 0.272, sandstone)
    band(0, 0.272, 0, pool.h, ivory)
    band(0, pool.h, 0.35, pool.h, i % 3 ? pearl : ivory)
    band(0.35, pool.h, 0.35, 0.24, sandstone)
    const hub = [0, 0.24, pool.z]
    shell.quad('water', 0x4e9994, p(i + 1, 0.35, 0.24), p(i, 0.35, 0.24), hub, hub)
  }
}

// A local wash around each bronze fixture, driven by the same dusk value as
// the windows. No extra light sources or per-frame scene traversal.
function masonry() {
  const material = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.79 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.isletNight = dusk
    shader.uniforms.isletGrid = { value: new T.Vector3(pitch, gallery, hall) }
    shader.uniforms.isletStone = { value: finishes.stone.albedo }
    shader.vertexShader =
      'varying vec3 stonePosition;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nstonePosition=position;',
      )
    shader.fragmentShader =
      `varying vec3 stonePosition;
      uniform vec3 isletGrid;
      uniform float isletNight;
      uniform sampler2D isletStone;
    ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      // Continuous courses around each corner. Keep the wood and clay clean.
      vec2 stoneUV = vec2(stonePosition.x+stonePosition.z,stonePosition.y)/3.6;
      float fleck = texture2D(isletStone,stoneUV).r;
      float pale = smoothstep(.28,.62,diffuseColor.b);
      diffuseColor.rgb *= mix(1.,clamp(.79+fleck,.84,1.12),pale);
    `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      vec3 p = stonePosition;
      float stepX = isletGrid.x;
      float dx = mod(p.x,stepX)-stepX*.5;
      float dz = min(abs(abs(p.z-isletGrid.y)-stepX*.5-.72),
                     abs(abs(p.z-isletGrid.z)-stepX-.72));
      vec3 fromLamp = vec3(dx,(p.y-2.58)*.61,dz);
      float power = .55/(1.+5.*dot(fromLamp,fromLamp));
      outgoingLight += isletNight * vec3(1.,.48,.16) * diffuseColor.rgb * power;
      #include <opaque_fragment>`,
        )
  }
  return material
}

function paving(surface, gain) {
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.89,
    map: surface.albedo,
    normalMap: surface.normal,
  })
  m.normalScale.set(0.44, 0.44)
  m.color.setScalar(gain)
  return m
}

export function buildIslet(scene) {
  const shell = new Block(),
    detail = new Block()
  shell.lotIndex = 184
  shell.topStorey = 1
  building(shell, detail, gallery, 1)
  building(shell, detail, hall, 2)
  roof(shell, detail)
  pergola(shell, detail)
  court(shell, detail)

  const site = new T.Group()
  site.name = '西湖 · 石拱花园'
  site.position.set(islet.x, 0, islet.z)
  site.rotation.y = Math.PI / 2
  const materials = {
    trim: masonry(),
    light: trimLights(),
    bays: bayMaterial(),
    stone: paving(finishes.stone, 3.3),
    lawn: paving(finishes.grass, 1.64),
    water: new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.38, roughness: 0.13 }),
  }
  shell.addTo(site, materials)
  const near = new T.Group(),
    lod = new T.LOD()
  detail.addTo(near, materials)
  lod.addLevel(near, 0)
  lod.addLevel(new T.Group(), 165, 0.09)
  site.add(lod)
  scene.add(site)
  return site
}

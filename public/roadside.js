import * as T from 'three'
import { onNorthDeck } from './north-arch.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { streets, ringRoad, insert, keyAt, edgeDistance2, trackGap } from './paths.js'
import {
  deckBounds,
  bridges,
  bridgeZ,
  roadBridges,
  boardwalks,
  islandBridges,
  isLake,
  bankDistance,
} from './lake.js'
import { free } from './world.js'
import { finishes } from './surfaces.js'
import { wetness } from './rainlight.js'
import { Skin, detailRange } from './shore-parts.js'
import { Batch } from './garden-batch.js'

// Distance outwards from the asphalt, elevation and tint of the next face.
// Leave the paint at -0.32 m exposed. The low channel falls towards the toe.
const section = [
  [-0.224, -0.006, 0x685f54],
  [-0.202, 0.012, 0x95999c],
  [-0.018, 0.007, 0x55575a],
  [0.003, 0.007, 0x858884],
  [0.006, 0.034, 0xc8c8c3],
  [0.01, 0.091, 0xfffdf7],
  [0.031, 0.111, 0xefefed],
  [0.211, 0.109, 0xeceae3],
  [0.225, 0.096, 0xb6b7b2],
  [0.229, 0.016, 0x787873],
  [0.289, 0.009, 0x5c5c58],
  [0.295, -0.006],
]

function stoneFinish() {
  const stone = finishes.stone
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    color: new T.Color(2.91, 3.51, 4.19),
    map: stone?.albedo ?? null,
    normalMap: stone?.normal ?? null,
    normalScale: new T.Vector2(0.68, 0.68),
    roughnessMap: stone?.arm ?? null,
    roughness: 0.55,
  })
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      #include <roughnessmap_fragment>
      #ifdef USE_MAP
      // The sheltered foot stays wet longer than the exposed crown.
      float course = floor(vMapUv.x * 3.);
      float stain = fract(sin(course * 27.19 + 5.4) * 415.37);
      float film = 1. - smoothstep(.10, .24, vMapUv.y + stain * .045);
      roughnessFactor *= .97 - .53 * film + .18 * stain;
      diffuseColor.rgb *= 1.02 - .19 * film - .12 * stain;
      #endif
    `,
    )
  }
  return material
}

// Local X follows the road. Slots between the bars expose a recessed liner.
function plate(color, x, y, z, w, h, d, roll = 0) {
  const g = new T.BoxGeometry(w, h, d).rotateZ(roll).translate(x, y, z)
  const c = new T.Color(color)
  const rgb = new Float32Array(g.attributes.position.count * 3)
  for (let k = 0; k < rgb.length; k += 3) c.toArray(rgb, k)
  g.setAttribute('color', new T.BufferAttribute(rgb, 3))
  return g
}

function drain() {
  const parts = [plate(0x181c1b, 0, 0.008, 0, 0.67, 0.012, 0.198)]
  for (const side of [-1, 1]) {
    parts.push(plate(0x625e55, 0, 0.017, side * 0.09, 0.66, 0.012, 0.018))
    parts.push(plate(0x676058, side * 0.318, 0.017, 0, 0.024, 0.012, 0.162))
  }
  parts.push(plate(0x484947, 0, 0.016, 0, 0.612, 0.009, 0.014))
  for (let i = -6; i <= 6; i++)
    parts.push(plate(i % 3 ? 0x646767 : 0x706e66, i * 0.045, 0.018, 0, 0.019, 0.011, 0.162))
  return mergeGeometries(parts)
}

function stud() {
  const parts = [
    plate(0x53504b, 0, 0.012, 0, 0.148, 0.014, 0.12),
    plate(0xc0b9a5, 0, 0.026, 0, 0.079, 0.023, 0.112),
  ]
  for (const side of [-1, 1]) {
    parts.push(plate(0x8e897b, side * 0.051, 0.022, 0, 0.041, 0.012, 0.112, -side * 0.55))
    parts.push(plate(0xffce72, side * 0.054, 0.029, 0, 0.029, 0.005, 0.083, -side * 0.55))
  }
  return mergeGeometries(parts)
}

// Test one entire stone at a time. Its enclosing radius also leaves room at
// oblique junctions for the lowered end course on each side of the opening.
function clearance(route) {
  const branches = new Map()
  for (const path of streets)
    if (path !== route)
      for (const e of path.segments) {
        const r = e.r + 1
        insert(
          branches,
          e,
          Math.min(e.x, e.x2) - r,
          Math.min(e.z, e.z2) - r,
          Math.max(e.x, e.x2) + r,
          Math.max(e.z, e.z2) + r,
        )
      }
  const walks = [...boardwalks, ...islandBridges]
  return (x, z, s, edge) => {
    if (!free(x, z, 1) || trackGap(x, z) < 3.15 || isLake(x, z) || bankDistance(x, z) < 1) return false
    if (route === ringRoad && roadBridges.some((b) => s > b.from - 1 && s < b.to + 1)) return false
    if (onNorthDeck(x, z, 1.3)) return false
    if (
      bridges.some(
        (b) =>
          x > deckBounds(b).from - 1.5 &&
          x < deckBounds(b).to + 1.5 &&
          Math.abs(z - bridgeZ(b, x)) < b.d / 2 + 2,
      )
    )
      return false
    if (walks.some((b) => Math.abs(x - b.x) < b.w / 2 + 1 && Math.abs(z - b.z) < b.d / 2 + 1)) return false
    return !branches.get(keyAt(x, z))?.some((e) => {
      if (edgeDistance2(e, x, z) >= (e.r + 1) ** 2) return false
      // Some long sidewalks share the edge of the road. Keep the kerb
      // along them unless the walk turns into or across the carriageway.
      if (e.kind !== 'walk' || Math.abs(edge.dx * e.dz - edge.dz * e.dx) > 0.03) return true
      const offset = (a, b) => (a - x) * edge.dz - (b - z) * edge.dx
      return offset(e.x, e.z) * offset(e.x2, e.z2) <= 0
    })
  }
}

// Intersect the two offset lines at every survey vertex. Both neighbouring
// sections use exactly the same joint, including the closure of the ring.
function joint(a, b, side) {
  return (side * (a.dx * b.dz - a.dz * b.dx)) / (1 + a.dx * b.dx + a.dz * b.dz)
}

function courses(route, side, clear) {
  const stones = [],
    edges = route.segments
  const loop = route === ringRoad
  for (const [i, e] of edges.entries()) {
    const start = joint(edges[i - 1] ?? (loop ? edges.at(-1) : e), e, side)
    const end = joint(e, edges[i + 1] ?? (loop ? edges[0] : e), side)
    const length = e.length - e.r * (start + end)
    const count = Math.round(length / 1.12)
    const spacing = length / count
    const base = stones.length
    const nx = -side * e.dz,
      nz = side * e.dx
    function sample(j) {
      const s = e.r * start + j * spacing
      const m = j === 0 ? start : j === count ? -end : 0
      return {
        x: e.x + e.dx * s + e.r * nx,
        z: e.z + e.dz * s + e.r * nz,
        nx: nx + m * e.dx,
        nz: nz + m * e.dz,
        u: (base + j) / 3,
      }
    }
    let a = sample(0)
    for (let j = 0; j < count; j++) {
      const b = sample(j + 1)
      const x = (a.x + b.x) / 2,
        z = (a.z + b.z) / 2
      const s = e.along + e.r * start + (j + 0.5) * spacing
      stones.push({ a, b, e, x, z, nx, nz, clear: clear(x, z, s, e) })
      a = b
    }
  }
  return stones
}

function strip(tiles, side, a, b) {
  const ends = side > 0 ? [a, b] : [b, a]
  const key = Math.floor((a.x + b.x) / 192) * 256 + Math.floor((a.z + b.z) / 192)
  if (!tiles.has(key)) tiles.set(key, { skin: new Skin(), uv: [] })
  const { skin, uv } = tiles.get(key)
  let v = 0.068
  for (let i = 1; i < section.length; i++) {
    const [d, h, tint] = section[i - 1],
      [d2, h2] = section[i]
    const next = v + Math.hypot(d2 - d, h2 - h) / 3.36
    skin.sheet(
      ends,
      1,
      (p, j) => {
        const offset = j ? d2 : d
        uv.push(p.u, j ? next : v)
        return { x: p.x + p.nx * offset, y: p.lower ? -0.003 : j ? h2 : h, z: p.z + p.nz * offset }
      },
      tint,
    )
    v = next
  }
}

export function buildRoadside(scene) {
  const tiles = new Map(),
    range = detailRange()
  const stone = stoneFinish()
  const iron = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.54, roughness: 0.38 })
  const enamel = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.24, roughness: 0.22 })
  const drains = new Batch(drain(), iron, 'drains', { reach: 58 })
  const studs = new Batch(stud(), enamel, 'studs', { reach: 85 })
  const up = new T.Vector3(0, 1, 0),
    size = new T.Vector3(1, 1, 1)
  for (const route of [ringRoad, streets.find((p) => p.kind === 'boulevard')]) {
    const clear = clearance(route)
    for (const side of [-1, 1]) {
      const stones = courses(route, side, clear)
      const loop = route === ringRoad
      let first
      for (const [i, p] of stones.entries()) {
        if (!p.clear) continue
        const prev = stones[i - 1] ?? (loop ? stones.at(-1) : null)
        const next = stones[i + 1] ?? (loop ? stones[0] : null)
        if (!prev?.clear && !next?.clear) continue
        p.a.lower = !prev?.clear
        p.b.lower = !next?.clear
        first ??= p.a
        // Joint lines come from the three columns of the granite scan.
        // Straight runs only need extra vertices at tapers and tile cuts.
        if (p.b.lower && first !== p.a) {
          strip(tiles, side, first, p.a)
          first = p.a
        }
        if (p.a.lower || p.b.lower || next.e !== p.e || i % 24 === 0) {
          strip(tiles, side, first, p.b)
          first = undefined
        }
        if (p.a.lower || p.b.lower) continue
        const fixture = i % 24 === 12 ? drains : i % 8 === 0 ? studs : null
        if (!fixture) continue
        const pos = new T.Vector3(p.x - 0.11 * p.nx, 0, p.z - 0.11 * p.nz)
        const rot = new T.Quaternion().setFromAxisAngle(up, Math.atan2(-p.e.dz, p.e.dx))
        fixture.add(pos, size, 0xffffff, rot)
      }
    }
  }
  for (const { skin, uv } of tiles.values()) {
    const group = new T.Group()
    const mesh = skin.finish(group, '道路 · 花岗岩路缘', stone, false)
    mesh.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    scene.add(group)
    range.add(group, 132)
  }
  const fittings = [drains.mount(scene), studs.mount(scene)]
  return {
    update(camera) {
      const wet = wetness.value
      stone.roughness = 0.6 - 0.36 * wet
      stone.normalScale.setScalar(0.78 - 0.39 * wet)
      iron.roughness = 0.41 - 0.22 * wet
      enamel.roughness = 0.26 - 0.13 * wet
      range.update(camera.position, 'medium')
      for (const draw of fittings) draw(camera.position)
    },
  }
}

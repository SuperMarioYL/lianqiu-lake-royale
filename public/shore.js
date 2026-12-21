import * as T from 'three'
import { addWaterfront } from './waterside.js'
import { bridges, shores, bridgeZ, boardwalks, islandBridges, isLake } from './lake.js'
import { onRoad, trackGap, stations } from './paths.js'
import { touches } from './footprints.js'
import { finishes } from './surfaces.js'
import { dusk } from './daylight.js'
import { Kit, detailRange } from './shore-parts.js'
import { buildTram } from './tram-coach.js'
import { addStops } from './tram-stops.js'
import { addCrossings } from './shore-crossings.js'

const stone = 0xd5c6af

// Uneven facets with smoothed transitions at the long weathered edges.
// Use the undeformed direction to keep duplicate seam vertices together.
function boulder() {
  const g = new T.IcosahedronGeometry(1, 1)
  const p = g.attributes.position
  const old = g.attributes.normal.clone()
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const r =
      1 +
      0.12 * Math.sin(x * 5.4 + z * 2.2 + y) * Math.cos(y * 4.6 - z * 3.5) +
      0.055 * Math.sin(7 * y + 3 * x + 5 * z)
    p.setXYZ(i, (x + 0.11 * y) * r, Math.tanh(y * 1.56) * r + 0.07 * x, z * r)
  }
  g.computeVertexNormals()
  const n = g.attributes.normal
  const a = new T.Vector3(),
    b = new T.Vector3()
  for (let i = 0; i < n.count; i++) {
    a.fromBufferAttribute(n, i).lerp(b.fromBufferAttribute(old, i), 0.57).normalize()
    n.setXYZ(i, a.x, a.y, a.z)
  }
  return g
}

// Material coordinates are in metres, so a two-metre slab and a small river
// stone share a believable grain scale without repeating their stains.
function weathered({ grain, aggregate }, vertexColors = false) {
  const mat = new T.MeshStandardMaterial({
    vertexColors,
    side: vertexColors ? T.DoubleSide : T.FrontSide,
    roughness: 0.75,
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRelief = { value: aggregate }
    shader.uniforms.uBankGrass = { value: finishes.grass?.albedo }
    shader.uniforms.uStain = { value: grain }
    shader.vertexShader =
      'varying vec3 vMasonry;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec4 masonryPos=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        masonryPos=instanceMatrix*masonryPos;
      #endif
      vMasonry=(modelMatrix*masonryPos).xyz;
      `,
      )
    shader.fragmentShader =
      'varying vec3 vMasonry; uniform sampler2D uRelief, uStain, uBankGrass;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      vec3 pt=vMasonry;
      vec2 rockUV=pt.xz+pt.y*vec2(.57,-.81);
      vec2 cliff=vec2(pt.x-.39*pt.z,pt.y+.041*pt.x);
      vec4 mottling=texture2D(uStain,rockUV*.21);
      vec4 stratification=texture2D(uStain,cliff*vec2(.095,.42)+.03*mottling.rg);
      vec4 runoff=texture2D(uStain,cliff*vec2(.28,.036));
      vec4 mineral=texture2D(uRelief,rockUV*.74);
      vec4 coarse=texture2D(uRelief,cliff*.264);
      float relief=.26*(mineral.r-.47)+.17*(coarse.r-.47)+.15*(mottling.b-.5);
      float stratum = stratification.r*.46+mottling.g*.30+stratification.b*.24;
      float fault = smoothstep(.54,.8,coarse.a+.29*mineral.a+.22*stratum);
      float saline = 1.-smoothstep(-.69,-.42,pt.y+stratum*.17-.065);
      float tide = 1.-smoothstep(-.60,.14,pt.y+.22*mottling.g-.1);
      float lichen = smoothstep(.53,.72,.60*mottling.r+.4*stratification.g+.16*relief)*tide;
      float chalk = smoothstep(.75,.95,mineral.r+.18*coarse.b);
      float wash = smoothstep(.27,.71,runoff.g*.62+runoff.b*.27+runoff.r*.11);
      float sediment = 1.-smoothstep(.02,.61,abs(pt.y)+.15*(mottling.r-.5));
      float turf = smoothstep(.015,.073,diffuseColor.g-diffuseColor.r);
      float slab = smoothstep(.12,.34,min(diffuseColor.r,diffuseColor.g));
      float grime = runoff.r*.21+.28*wash+.30*sediment;
      float damp = clamp(.29*wash+.35*tide+.5*saline,.0,1.);
      // Mineral bands, salt freckles, and dark moss at the splash line.
      float shade = 1.07+.41*(stratum-.5)+relief-.52*grime-.46*fault;
      diffuseColor.rgb *= max(.13,shade)*mix(1.,.54,damp);
      diffuseColor.rgb += vec3(.086,.077,.061)*chalk;
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.063,.082,.027)*(.44+stratum),lichen*.70);
      // The steel rail and darker inserts oxidise unevenly in the grooves.
      float patina=(1.-slab)*smoothstep(.675,.87,.37*runoff.g+.36*mottling.g+.27*mineral.r);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.176,.066,.022),patina*.58);
      if (turf>.001) {
        vec3 blades=texture2D(uBankGrass,rockUV*.164).rgb;
        vec3 undergrowth=vec3(.048,.114,.019)+blades*vec3(.98,1.35,.84);
        diffuseColor.rgb=mix(diffuseColor.rgb,undergrowth*(.59+.52*stratum),turf*.77);
      }
      vec3 abrasion = vec3(mineral.g-.5,coarse.b-.5,mineral.b-.5)*.29;
      abrasion += .15*(mottling.gbr-.5);
      float stonesRough = mix(.58,.818,slab)+relief*.24-.48*damp;
    `,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(stonesRough,.15,.96);')
        .replace(
          '#include <normal_fragment_maps>',
          `
      normal=normalize(normal+mat3(viewMatrix)*abrasion*(1.-.52*damp));
    `,
        )
  }
  return mat
}

function reedCluster(time) {
  const pos = [],
    colors = [],
    uv = [],
    indices = []
  function vertex(x, y, z, u, v, light) {
    pos.push(x, y, z)
    colors.push(light * 0.91, light, light * 0.76)
    uv.push(u, v)
  }
  // Staggered, bending leaves. Several lengths turn back towards the water.
  for (let i = 0; i < 8; i++) {
    const a = i * 2.38,
      x = Math.cos(a),
      z = Math.sin(a)
    const h = 1 - i * 0.056 + 0.066 * Math.sin(i * 4.5),
      tip = 0.09 + 0.095 * i
    const width = 0.008 + 0.012 * (1 + Math.cos(i * 1.8)) * 0.5
    const k = pos.length / 3
    for (let j = 0; j < 3; j++) {
      const t = j * 0.37
      const offset = 0.085 + tip * t * t
      const y = h * t * (1.33 - 0.23 * t)
      const w = width * (j === 2 ? 0.52 : 1)
      const turn = a + 0.85 * t + 0.31 * i
      const tx = Math.cos(turn) * w,
        tz = Math.sin(turn) * w
      vertex(x * offset - tx, y, z * offset - tz, 0, t, 0.24 + 0.84 * t)
      vertex(x * offset + tx, y, z * offset + tz, 1, t, 0.29 + 0.98 * t)
      const m = k + j * 2
      if (j > 0) indices.push(m - 2, m - 1, m, m - 1, m + 1, m)
    }
    vertex((0.088 + tip) * x, h * (1.09 - 0.32 * tip), (0.088 + tip) * z, 0.5, 1, 1.19)
    indices.push(k + 4, k + 5, k + 6)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uReedTime = time
    shader.vertexShader =
      'varying vec2 vLeaf; uniform float uReedTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec2 place=instanceMatrix[3].xz;
      float bend=sin(dot(place,vec2(.87,.48))-uReedTime*1.87);
      float turn=sin(dot(place,vec2(.362,-1.87))+position.x*4.63);
      transformed.y*=.94+.18*turn;
      transformed.xz+=position.y*position.y*vec2(.07*bend+.16*turn,.045*bend);
      vLeaf=uv;
      `,
      )
    shader.fragmentShader =
      'varying vec2 vLeaf;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      float midrib = 1.-smoothstep(.0,.13,abs(vLeaf.x-.5));
      diffuseColor.rgb += vec3(.074,.065,.019)*midrib*vLeaf.y;
      diffuseColor.rgb *= mix(vec3(1.),vec3(1.42,.904,.611),smoothstep(.66,1.,vLeaf.y));
      `,
        )
        .replace(
          '#include <normal_fragment_begin>',
          `
      #include <normal_fragment_begin>
      normal=normalize(normal*.55+mat3(viewMatrix)*vec3(.0,.77,.0));
      `,
        )
  }
  return { geometry: g, material }
}

// Several small blooms share one clump. Offset the petal planes and lean
// the stems so the heads remain visible from the path as well as from above.
function wildflowers() {
  const xyz = [],
    rgb = []
  const tint = new T.Color()
  function triangle(a, b, c, color) {
    xyz.push(...a, ...b, ...c)
    tint.set(color)
    for (let i = 0; i < 3; i++) rgb.push(tint.r, tint.g, tint.b)
  }
  for (let i = 0; i < 4; i++) {
    const theta = i * 2.4,
      x = 0.19 * Math.cos(theta),
      z = 0.19 * Math.sin(theta)
    const y = 0.28 + 0.077 * Math.sin(i * 4.5)
    triangle([x * 0.36 - 0.011, 0, z * 0.41], [x * 0.36 + 0.011, 0, z * 0.41], [x, y, z], 0x638329)
    triangle(
      [x * 0.78, y * 0.5, z * 0.78 - 0.012],
      [x * 0.78, y * 0.6, z * 0.78 + 0.012],
      [x * 1.36, y * 0.88, z * 1.36],
      0x90a733,
    )
    const edge = (a, r, h) => [
      x + r * Math.cos(a),
      y + h + 0.57 * r * Math.sin(a + theta),
      z + r * Math.sin(a),
    ]
    for (let j = 0; j < 6; j++) {
      const a = (j * Math.PI) / 3 + theta
      const left = edge(a - 0.55, 0.017, 0),
        right = edge(a + 0.55, 0.017, 0),
        tip = edge(a, 0.057, 0.018)
      triangle([x, y + 0.009, z], right, left, 0xf9b23c)
      triangle(edge(a - 0.4, 0.036, 0.008), tip, right, 0xfff7d3)
      triangle(left, edge(a - 0.4, 0.036, 0.008), right, 0xf5efd5)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.computeVertexNormals()
  return {
    geometry: g,
    material: new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
    castShadow: false,
  }
}

// Vary the bank profile along the waterline. Vertical masonry around the
// landings transitions to a planted, boulder-lined slope on each reach.
async function revetment(scene, water, shoreline, details, buildings, checkpoint) {
  const stoneSurface = weathered(water)
  let edge
  const finishEdge = () => {
    if (edge && Object.keys(edge.parts).length) {
      const group = edge.finish(scene, {
        box: { material: stoneSurface, castShadow: false },
        fence: { castShadow: false },
      })
      details.add(group, 215)
    }
  }
  const assets = {
    rock: { geometry: boulder(), material: stoneSurface, castShadow: false },
    reed: reedCluster(water.time),
    bloom: wildflowers(),
    gravel: { geometry: new T.IcosahedronGeometry(1, 0), material: stoneSurface, castShadow: false },
  }
  const walks = [...boardwalks, ...islandBridges]
  const spring = stations.find((p) => p.name === '春笋站')
  let parts
  const pos = [],
    rgb = [],
    idx = []
  const tint = new T.Color()
  const limestone = [0x8e8574, 0xb0a287, 0xb4ae9b, 0x7b7862, 0x958e79]
  const leaves = [0x78963c, 0x9ca74c, 0x688428, 0xc1ad59, 0x5e853b]
  let seed = 282101
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const choose = (colors) => colors[Math.floor(rand() * colors.length)]
  const at = (i) => shoreline[(i + shoreline.length) % shoreline.length]
  for (let i = 0; i < shoreline.length; i++) {
    if (i % 56 === 0) {
      await checkpoint()
      finishEdge()
      edge = new Kit('练秋湖 · 水边石台与栏杆')
    }
    if (i % 14 === 0) {
      if (parts) details.add(parts.finish(scene, assets), 72)
      parts = new Kit('滨水花园 · 芦苇与岩岸')
    }
    const [x, z] = at(i),
      [prevX, prevZ] = at(i - 1),
      [endX, endZ] = at(i + 1)
    const dx = endX - x,
      dz = endZ - z
    const len = Math.max(0.0001, Math.hypot(dx, dz)),
      rot = Math.atan2(-dz, dx)
    const scale = Math.hypot(endX - prevX, endZ - prevZ)
    const nx = -(endZ - prevZ) / scale,
      nz = (endX - prevX) / scale
    const gap = Math.min(
      ...bridges.map((b) => Math.max(Math.abs(x - b.x) - b.w / 2, Math.abs(z - bridgeZ(b, x)) - b.d / 2)),
    )
    const landing =
      gap < 3 || walks.some((w) => Math.abs(x - w.x) < w.w / 2 + 4 && Math.abs(z - w.z) < w.d / 2 + 4)
    const clear = !landing && !onRoad(x, z, 6) && trackGap(x, z) > 5
    const terrace =
      clear &&
      buildings.some((b) => {
        const t = b.extent
        return (
          Math.abs(x - t.x) < t.w / 2 + 12 && Math.abs(z - t.z) < t.d / 2 + 12 && touches(b.ring, x, z, 12)
        )
      })
    const east = !terrace && z < -585 && x > -96
    const meadow = !terrace && z > 320
    const flowers = meadow && Math.hypot(spring.x - x, spring.z - z) < 76
    const formal = terrace || (!east && (gap < 8 || (z < 128 && z > -590) || (x < -90 && z < -700)))
    const lip = east
      ? 2.38 + 0.51 * Math.sin(z * 0.11 - x * 0.14)
      : formal
        ? 0.43
        : 1.24 + 0.36 * Math.sin(z * 0.19 + x * 0.07)
    const s = i * 4,
      n = ((i + 1) % shoreline.length) * 4
    for (const [offset, y, color] of [
      [0, 0.008, formal ? 0xb8a78d : east ? 0xaa9f80 : 0x739632],
      [-lip * 0.51, -0.23, east ? 0xb3a080 : meadow ? 0x739039 : 0x6c7039],
      [-lip, -0.56, east ? 0x9e9575 : 0x706954],
      [-lip * 1.21, -1.15, 0x3e4e43],
    ]) {
      pos.push(x + nx * offset, y, z + nz * offset)
      tint.set(color).multiplyScalar(0.69 + rand() * 0.57)
      rgb.push(tint.r, tint.g, tint.b)
    }
    for (let r = 0; r < 3; r++) idx.push(s + r, n + r, s + r + 1, s + r + 1, n + r, n + r + 1)
    // The edge of the capsule and the shell rests directly on the coping.
    const glassEdge = buildings.some(
      (b) =>
        (b.style === 'pearl' || b.style === 'shell') &&
        Math.abs(b.x - x) < 44 &&
        Math.abs(b.z - z) < 44 &&
        touches(b.ring, x, z, 4.6),
    )
    const rail =
      !glassEdge &&
      clear &&
      formal &&
      !onRoad(endX, endZ, 6) &&
      (terrace || Math.cos(x * 0.056 - z * 0.036) > 0.4)
    if (rail) {
      const panels = Math.ceil(len / 1.9)
      const fence = (t, h, w, d, c, y) => {
        const gap = terrace ? -0.51 : 0.016
        edge.piece(
          'fence',
          c,
          x + t * dx - (dz / len) * gap,
          y,
          z + t * dz + (dx / len) * gap,
          w,
          h,
          d,
          0,
          rot,
        )
      }
      for (let j = 0; j <= panels; j++) {
        fence(j / panels, 0.94, 0.085, 0.092, 0xecece5, 0.516)
        fence(j / panels, 0.126, 0.153, 0.162, 0xafa48f, 0.12)
        if (j === panels) break
        for (const h of [0.25, 0.49, 0.73, 1]) {
          const top = h === 1
          fence(
            (j + 0.5) / panels,
            top ? 0.071 : 0.036,
            len / panels + 0.018,
            top ? 0.105 : 0.049,
            top ? 0xf8f6eb : 0xd5d7ce,
            h,
          )
        }
      }
    }
    const segments = Math.ceil(len / 1.16)
    for (let k = 0; k < segments; k++) {
      const u = (k + 0.5) / segments
      const across = (offset, t = u) => [x + t * dx - (dz / len) * offset, z + t * dz + (dx / len) * offset]
      if (!clear && !formal) continue
      if (east) {
        // A low, sandy shelf with isolated gravel bars instead of the
        // retaining wall and tall stems used on the narrower canal.
        const cluster = 0.48 + 0.3 * Math.sin(x * 0.51 + z * 0.22) + 0.22 * Math.sin(z * 0.58 - x * 0.13)
        for (let j = 0; j < Math.floor(cluster * 5.7); j++) {
          const reach = rand() ** 1.38 * 1.78
          const [px, pz] = across(reach, (k + rand()) / segments)
          const r = (0.062 + rand() * 0.215) * (1.16 - 0.42 * reach)
          parts.piece(
            'gravel',
            choose(limestone),
            px,
            -r * 0.068,
            pz,
            r,
            r * 0.47,
            r * 0.89,
            rand() * 0.31,
            rand() * Math.PI,
            rand() * 0.23,
          )
        }
        continue
      }
      if (formal) {
        const width = terrace ? 0.98 : 0.41
        const [a, b] = across(0.16 - width / 2)
        const size = len / segments
        edge.box(choose(limestone), a, -0.44, b, size - 0.011, 0.851, width - 0.073, 0, rot)
        if (clear) edge.box(stone, a, 0.012, b, size - 0.008, 0.11, width, 0, rot)
        if (terrace) {
          const [rx, rz] = across(-width + 0.19)
          edge.box(0xb9ad94, rx, -0.23, rz, size + 0.006, 0.076, 0.174, 0, rot)
          if (!k) edge.box(0x908469, rx, -0.48, rz, 0.33, 0.95, 0.24, 0, rot)
        }
        continue
      }
      const colony = 0.5 + 0.26 * Math.sin(z * 0.65 + x * 0.125) + 0.24 * Math.cos(z * 0.27 - x * 0.49)
      const [a, b] = across(-lip * (0.14 + rand() * 0.99), (k + rand()) / segments)
      const size = 0.32 + rand() * (meadow ? 0.78 : 0.57)
      if (rand() < (meadow ? 0.54 + colony * 0.34 : 0.89))
        parts.piece(
          'rock',
          choose(limestone),
          a,
          -0.433 - rand() * 0.19,
          b,
          size,
          0.35 + rand() * 0.32,
          0.31 + rand() * 0.38,
          rand() * 0.43,
          rot + rand() * 0.82,
          rand() * 0.24,
        )
      if (rand() < 0.5) {
        const [rx, rz] = across(-lip - 0.24, (k + rand()) / segments)
        parts.piece(
          'rock',
          choose(limestone),
          rx,
          -0.76,
          rz,
          0.28 + rand() * 0.61,
          0.225 + rand() * 0.29,
          0.52,
          rand() * 0.5,
          rand() * 3,
          rand() * 0.6,
        )
      }
      if (flowers) {
        // The paved path begins roughly 1.9 metres back from the crest.
        // Gradually thicken the planting by the station, leaving gaps for
        // small views of the gravel and the water between the colonies.
        const patch = 0.53 + 0.32 * Math.sin(x * 0.51 - z * 0.29) + 0.15 * Math.sin(z * 0.93)
        for (let j = 0; j < 3 + patch * 8; j++) {
          const inset = rand() * 1.94 - 0.46
          const [px, pz] = across(inset, (k + rand()) / segments)
          const y = Math.min(0, inset * 0.42) - 0.026
          const size = 0.55 + rand() * 0.69
          parts.piece(
            'reed',
            choose(leaves),
            px,
            y,
            pz,
            0.53 * size,
            (0.25 + 0.28 * patch) * size,
            0.53 * size,
            0,
            rand() * 6.28,
          )
          if (inset > 0 && rand() < patch * 0.72)
            parts.piece(
              'bloom',
              choose([0xffdd89, 0xfff1df, 0xf3c6ce, 0xffefaf]),
              px,
              y,
              pz,
              size,
              1.47 * size,
              size,
              0,
              rand() * 6.28,
            )
        }
      }
      for (let j = 0; j < 1 + colony * 4; j++) {
        const reeds = j % 2 === 1
        const [rx, rz] = across(reeds ? -lip - rand() * 0.87 : rand() * 1.18, (k + rand()) / segments)
        const h = 0.23 + rand() * 0.38 + colony * 0.47
        const width = 0.51 + rand() * 0.76
        parts.piece(
          'reed',
          choose(leaves),
          rx,
          reeds ? -0.83 : -0.043,
          rz,
          width,
          h,
          width,
          0,
          rand() * Math.PI * 2,
        )
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  const slope = new T.Mesh(g, weathered(water, true))
  slope.name = '练秋湖 · 驳岸'
  slope.receiveShadow = true
  scene.add(slope)
  if (parts) details.add(parts.finish(scene, assets), 72)
  finishEdge()
}

export async function buildShore(scene, { quality, buildings, paving, checkpoint, own }) {
  const water = addWaterfront(scene, buildings, paving)
  own(water.lake)
  water.setQuality(quality)
  await checkpoint()
  const details = detailRange()
  const lamps = new T.MeshBasicMaterial({ side: T.DoubleSide })
  const amber = new T.Color(0xffcf91)
  // Island and mainland loops can share the same winding. Orient the bank
  // toward the water locally without changing the shared lake outline.
  for (const loop of shores) {
    const outline = []
    for (let i = 0; i < loop.length; i++) {
      const [x, z] = loop[i],
        [u, v] = loop[(i + 1) % loop.length]
      const n = Math.ceil(Math.hypot(u - x, v - z) / 3.5)
      for (let j = 0; j < n; j++) outline.push([x + ((u - x) * j) / n, z + ((v - z) * j) / n])
    }
    const [x, z] = outline[0],
      [u, v] = outline[1]
    if (isLake((x + u) / 2 - (v - z) * 0.05, (z + v) / 2 + (u - x) * 0.05)) outline.reverse()
    await revetment(scene, water, outline, details, buildings, checkpoint)
  }
  addStops(scene, lamps)
  addCrossings(scene, details, lamps)
  const moveTrain = buildTram(scene)
  return {
    land: water.land,
    lake: water.lake,
    excludeRain: water.excludeRain,
    update(time, camera, players) {
      details.update(camera.position, quality)
      lamps.color.copy(amber).multiplyScalar(0.65 + 4.15 * dusk.value)
      moveTrain(time, camera, quality)
      water.update(time, players)
    },
    setQuality(next) {
      quality = next
      water.setQuality(next)
    },
  }
}

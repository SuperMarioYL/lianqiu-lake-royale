import * as THREE from 'three'
import { placeAt } from './world.js'
import { bankDistance } from './lake.js'
import { terrainAt } from './terrain.js'
import { groundShadows } from './garden-shadows.js'
import { trackGap, onRoad } from './paths.js'
import { Batch } from './garden-batch.js'
import { canopy, leafLight } from './garden-canopy.js'
import { streetLamps } from './garden-lamps.js'
import { floodplain } from './floodplain.js'
import { finishes } from './surfaces.js'
import { understory } from './understory.js'

const TAU = Math.PI * 2
const up = new THREE.Vector3(0, 1, 0)
const vec = (x, y, z) => new THREE.Vector3(x, y, z)
const tint = (color, light) => new THREE.Color(color).multiplyScalar(light)
const offset = (p, angle, r, dy) => vec(p.x + Math.cos(angle) * r, p.y + dy, p.z + Math.sin(angle) * r)

function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}

function texture(size, paint) {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const [value, alpha] = paint(x / size, y / size)
      data[i] = data[i + 1] = data[i + 2] = value
      data[i + 3] = alpha
    }
  }
  const map = new THREE.DataTexture(data, size, size)
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

// A blade has a curved midrib, differently lit halves and a translucent
// tip. Bake them once in linear colour, leaving matching RGB under zero
// alpha so hardware-filtered edges never sample a white or black matte.
function foliageMap(kind) {
  const hanging = kind === 'trailing'
  const width = 512,
    height = hanging ? 1024 : 512
  const rgba = new Uint8ClampedArray(width * height * 4)
  const rand = random(hanging ? 813 : 183)
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 139
    rgba[i + 1] = 151
    rgba[i + 2] = 119
  }

  function stroke(x, y, dx, dy, radius, arc, tone, leaf = false) {
    const len = Math.hypot(dx, dy)
    const c = dx / len,
      s = dy / len
    const pad = Math.abs(arc) + radius + 1
    const left = Math.max(1, Math.floor(Math.min(x, x + dx) - pad))
    const right = Math.min(width - 2, Math.max(x, x + dx) + pad)
    const bottom = Math.max(1, Math.floor(Math.min(y, y + dy) - pad))
    const top = Math.min(height - 2, Math.max(y, y + dy) + pad)
    const warmth = leaf ? 0.72 + rand() * 0.5 : 1.65
    for (let py = bottom; py <= top; py++) {
      for (let px = left; px <= right; px++) {
        const t = ((px - x) * c + (py - y) * s) / len
        if (t < 0 || t > 1) continue
        const arch = 4 * t * (1 - t)
        const across = (py - y) * c - (px - x) * s - arc * arch
        const side = Math.abs(across)
        const half = radius * (leaf ? arch * (1.22 - 0.46 * t) : 1 - t * 0.41)
        const coverage = Math.min(1, half - side + 0.5)
        if (coverage <= 0) continue
        let light = tone
        if (leaf) {
          const vein = Math.max(0, 1 - side * 1.36)
          const fold = Math.abs(((t * 6 + 1 - (side / (half + 1)) * 0.68) % 1) - 0.5)
          const gloss = across > 0 ? 0.22 : -0.075
          light *= 0.66 + 0.31 * t + gloss + 0.35 * vein + 0.12 * Math.max(0, 1 - fold * 9)
        }
        const i = (py * width + px) * 4
        rgba[i] = light * warmth
        rgba[i + 1] = light
        rgba[i + 2] = light * (1.53 - 0.6 * warmth)
        rgba[i + 3] = Math.max(rgba[i + 3], 255 * coverage)
      }
    }
  }

  if (hanging) {
    // Stagger the ends of the pendulous stems. Some run bare for a short
    // stretch before their first leaf or reach below the surrounding sprays.
    for (let i = 0; i < 9; i++) {
      const length = 413 + rand() * 548
      const dx = (i - 4) * 49
      const drift = rand() * 39 - 19
      const phase = TAU * rand()
      const span = (u) =>
        256 + Math.sqrt(u) * (dx * 0.92 + drift * Math.sin(6 * u + phase) + 7 * Math.sin(16 * u + phase))
      const shade = 118 + rand() * 100
      let next = 13 + rand() * 85
      for (let y = 0; y < length; y += 8) {
        const u = y / length
        const x = span(u)
        stroke(x, height - y - 7, span((y + 8) / length) - x, -8.5, 1.9 - u, 0, 74)
        if (y < next) continue
        const sign = rand() < 0.5 ? -1 : 1
        const reach = 32 + 39 * rand()
        stroke(
          x,
          height - y - 7,
          sign * (0.21 + rand() * 0.54) * reach,
          -reach,
          3.3 + rand() * 3.4,
          sign * (5 + rand() * 7),
          shade * (0.71 + 0.47 * u + 0.24 * rand()),
          true,
        )
        next += 10 + 18 * rand()
      }
    }
  } else {
    const narrow = kind === 'willow'
    for (let n = 0; n < 7; n++) {
      const x = 244 + rand() * 40,
        y = 53 + rand() * 98
      const dx = (n - 3) * 61
      const dy = Math.min(height - y - 66, 272 - Math.abs(dx) * 0.71 + rand() * 108)
      const angle = Math.atan2(dy, dx)
      stroke(256, 48, x - 256, y - 48, 2.9, 0, 59)
      stroke(x, y, dx, dy, 3.2, 0, 63)
      for (let k = 1; k <= 7; k++) {
        const a = angle + (k % 2 ? 1 : -1) * (0.57 + rand() * 0.55)
        const u = (k + rand() * 0.46) / 8
        const sx = x + dx * u,
          sy = y + dy * u
        const len = 45 + rand() * 88
        // Leave space for the last blade instead of clipping its tip to a
        // straight, repeating line along the edge of the texture.
        const vx = THREE.MathUtils.clamp(sx + Math.cos(a) * len, 58, width - 58) - sx
        const vy = THREE.MathUtils.clamp(sy + Math.sin(a) * len, 58, height - 58) - sy
        stroke(sx, sy, vx, vy, 1.62, 0, 79)
        const brightness = 109 + rand() * 129
        for (let j = 0; j < 12; j++) {
          const t = 0.05 + j * 0.077
          const b = a + (j % 2 ? 1 : -1) * (0.53 + 0.87 * rand())
          const reach = (narrow ? 26 : 19) + rand() * 26
          stroke(
            sx + t * vx,
            sy + t * vy,
            Math.cos(b) * reach,
            Math.sin(b) * reach,
            (narrow ? 0.087 : 0.19) * reach,
            rand() * 9 - 4.5,
            brightness * (0.75 + rand() * 0.51),
            true,
          )
        }
      }
    }
  }
  const map = new THREE.DataTexture(new Uint8Array(rgba.buffer), width, height)
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.anisotropy = 2
  map.needsUpdate = true
  return map
}

function canopyMaterial(time, kind = 'broad') {
  // Cut above the mean coverage of the last mip. In the distance even a
  // heavily minified spray must not turn into an opaque rectangular card.
  const cutoff = { broad: 0.38, willow: 0.34, trailing: 0.29 }
  const material = new THREE.MeshLambertMaterial({
    map: foliageMap(kind),
    alphaTest: cutoff[kind],
    side: THREE.DoubleSide,
    alphaToCoverage: true,
  })
  if (kind === 'trailing') material.defines = { TRAILING: 1 }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = time
    // The cards are angled to give the crown volume. Shade them by their
    // outward direction, keeping the front and back of each spray consistent.
    shader.vertexShader =
      'uniform float uWindTime; attribute vec3 crownNormal;\n' +
      shader.vertexShader
        .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalMatrix * crownNormal;')
        .replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          vec3 p = instanceMatrix[3].xyz;
          float bend = sin(p.x * .65 + p.z * .39 + uWindTime * 1.7) * .038
                     + sin(p.y * 4.9 + uWindTime * 3.1) * .014;
          #ifdef TRAILING
            float t = 1. - uv.y;
            float lean = sin(p.z * 13.6 - p.x * 15.1 + p.y);
            float swing = sin(p.z * .94 + p.x * .35 + uWindTime * 1.26 - t * 2.);
            transformed.x += lean * t * .21 + t * t * (bend * 2.1 + swing * .14);
            transformed.z += t * (.27 + swing * .17 + t * bend * 1.8);
            transformed.y += t * t * (swing * .018 + lean * position.x * .19);
          #else
            transformed.x += bend * (.38 + uv.y);
          #endif
          transformed *= 1. - smoothstep(83., 115., distance(cameraPosition,p));
        `,
        )
    leafLight(shader)
  }
  return material
}

function flowerMesh() {
  const geometry = new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2)
  const verts = geometry.attributes.position
  const colors = [1, 0.55, 0.09]
  for (let i = 1; i < verts.count; i++) {
    const scale = i % 2 ? 1 : 0.48
    verts.setXYZ(i, verts.getX(i) * scale, scale * 0.63, verts.getZ(i) * scale)
    colors.push(1, 1, 1)
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return new Batch(
    geometry,
    new THREE.MeshLambertMaterial({
      side: THREE.DoubleSide,
      vertexColors: true,
    }),
    'flowers',
    { reach: 76 },
  )
}

function scholarRock() {
  // A weathered limestone arch. Warp both the rim and cross-section, with
  // mineral streaks and darker undercuts on the inside of the stone.
  const geo = new THREE.TorusGeometry(0.56, 0.36, 7, 15)
  const pos = geo.attributes.position
  const color = []
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const vein = Math.sin(15 * y + x * 4.8 + z * 7)
    const ridge = Math.sin(x * 17 + 6 * z) * 0.099 + vein * 0.068
    pos.setXYZ(i, x * (0.78 + y * 0.26 + ridge) + y * 0.23, y + 0.47 + ridge, z * 1.25 + 0.15 * x)
    const light = Math.min(1, 0.42 + 0.62 * Math.hypot(x, y) + vein * 0.11)
    color.push(light, light * 0.95, light * 0.87)
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  geo.computeVertexNormals()
  return new Batch(geo, new THREE.MeshLambertMaterial({ vertexColors: true }), 'limestone', { reach: 98 })
}

function batches(time) {
  const surface = new THREE.MeshLambertMaterial()
  const bark = finishes.bark
  const shade = texture(128, (u, v) => [0, 220 * Math.max(0, 1 - (2 * u - 1) ** 2 - (2 * v - 1) ** 2) ** 2])
  const leafMaterial = canopyMaterial(time)
  const crowns = new Batch(new THREE.PlaneGeometry(), leafMaterial, 'leaves', { reach: 118, normals: true })
  const boughs = canopy(random(417))
  const willowCrown = new Batch(new THREE.PlaneGeometry(), canopyMaterial(time, 'willow'), 'willowCrown', {
    reach: 118,
    normals: true,
  })
  const trailers = new Batch(
    new THREE.PlaneGeometry(1, 1, 1, 5),
    canopyMaterial(time, 'trailing'),
    'willow',
    { reach: 118, normals: true },
  )
  const solids = new Batch(new THREE.BoxGeometry(), surface, 'street', { reach: 212, casts: true })
  const poles = new Batch(new THREE.CylinderGeometry(1, 1, 1, 6), surface, 'metal', { reach: 82 })
  const lamps = streetLamps()
  const rocks = scholarRock()
  const barkMaterial = new THREE.MeshStandardMaterial({
    map: bark.albedo,
    normalMap: bark.normal,
    normalScale: new THREE.Vector2(0.63, 0.63),
    roughness: 0.85,
  })
  const trunk = new THREE.CylinderGeometry(0.77, 1, 1, 8, 1, true)
  // Repeat both PBR channels together along long, upright trunk sections.
  const uv = trunk.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 1.82)
  const trunks = new Batch(trunk, barkMaterial, 'bark', { reach: 352, casts: true })
  const twigs = new Batch(new THREE.CylinderGeometry(0.47, 1, 1, 4, 1, true), barkMaterial, 'twigs', {
    reach: 124,
  })
  const flowers = flowerMesh()
  const shadows = groundShadows(shade)
  const diamond = new THREE.PlaneGeometry(Math.SQRT2, Math.SQRT2).rotateZ(Math.PI / 4).rotateX(-Math.PI / 2)
  const fallen = new Batch(diamond, surface, 'litter', { reach: 34 })

  return {
    solids,
    poles,
    lamps,
    rocks,
    flowers,
    fallen,
    boughs,
    bark: barkMaterial,
    shadow: shadows.add,
    branch(a, b, radius, color) {
      const diff = b.clone().sub(a)
      const size = vec(radius, diff.length(), radius)
      const rotation = new THREE.Quaternion().setFromUnitVectors(up, diff.normalize())
      const batch = radius > 0.155 && b.y > a.y ? trunks : twigs
      batch.add(a.clone().lerp(b, 0.5), size, color, rotation)
    },
    spray(p, size, angle, slope, normal, color, narrow = false) {
      const cards = narrow ? willowCrown : crowns
      const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(slope, angle, angle * 2.7, 'YXZ'))
      cards.add(p, vec(size, size, 1), color, rotation, { normal })
    },
    willow(top, length, width, angle, color) {
      const center = vec(top.x, top.y - length / 2, top.z)
      const normal = vec(Math.sin(angle), 0.47, Math.cos(angle)).normalize()
      trailers.add(center, vec(width, length, 1), color, new THREE.Quaternion().setFromAxisAngle(up, angle), {
        normal,
      })
    },
    mount(scene) {
      const layers = [
        solids,
        poles,
        lamps,
        rocks,
        trunks,
        shadows,
        willowCrown,
        trailers,
        crowns,
        boughs,
        twigs,
        flowers,
        fallen,
      ]
      const ranges = layers.map((batch) => batch.mount(scene)).filter(Boolean)
      return (camera) => {
        if (camera) for (const cull of ranges) cull(camera.position)
      }
    },
  }
}

const canopyColors = [0x5b822d, 0x6b8a3c, 0x92ad46, 0x657e35, 0x789841, 0x436d30, 0x477949]
const ginkgoColors = [0xe5b12e, 0xcdad29, 0xda9f28, 0xb4a62a, 0xaebb32]
const mapleColors = [0xdf8427, 0xd76826, 0xd44f25, 0xaa4a22, 0xc9942e]

function species(x, z, rand) {
  const district = placeAt(x, z)
  const byWater = bankDistance(x, z) < 12
  if (byWater && (rand() < 0.78 || z === 79)) return 'willow'
  if (district.startsWith('F ') && rand() < 0.65) return 'ginkgo'
  if (district.startsWith('E ') && rand() < 0.38) return 'cedar'
  if (rand() < 0.09) return 'maple'
  return rand() < 0.19 ? 'cedar' : 'camphor'
}

function tree(parts, ground, obstacle, rand) {
  const { x, z, w } = obstacle
  const type = obstacle.species || species(x, z, rand)
  const quay = !!obstacle.species
  const besideTrack = trackGap(x, z) < 13
  const willow = type === 'willow',
    tall = type === 'cedar',
    fan = type === 'ginkgo'
  const palette = willow
    ? [0x709b48, 0x95b64b, 0x87a53d, 0x739341]
    : tall
      ? [0x466f3e, 0x426f33, 0x427252]
      : fan
        ? ginkgoColors
        : type === 'maple'
          ? mapleColors
          : canopyColors
  const color = palette[Math.floor(rand() * palette.length)]
  const bark = tint(tall ? 0xc4987b : 0xd1b491, 0.73 + rand() * 0.64)
  const maturity = obstacle.grove ? 0.69 + (w - 0.36) * 1.37 : 1
  const height = obstacle.height ?? (willow ? 8.1 : tall ? 11.6 : 8.5) * maturity + rand() * 4
  const spread = obstacle.spread ?? (willow ? 3.4 : tall ? 1.7 : fan ? 2.5 : 2.87) * maturity + rand() * 1.32
  const base = vec(x, obstacle.base, z)
  const angle = rand() * TAU
  const fork = offset(base, angle, 0.13, tall ? 1.98 : 2.51 + rand() * 0.72)
  const bend = offset(fork, angle + 0.9, tall ? 0.16 : 0.64, (height + base.y - fork.y) * 0.44)
  const top = offset(bend, angle - 0.3, tall ? 0.08 : 0.52, height + base.y - bend.y - 1.24)
  parts.branch(base, fork, w * 0.55, bark)
  parts.branch(fork, bend, w * 0.42, bark)
  parts.branch(bend, top, w * 0.29, bark)
  for (let j = 0; j < 4; j++) {
    const root = offset(base, angle + j * 1.57, 0.36 + rand() * 0.2, -0.052)
    parts.branch(offset(base, angle, 0.04, 0.46), root, w * 0.29, bark)
  }

  if (!quay && rand() < (willow ? 0.54 : 0.16)) {
    const collar = base.clone().lerp(fork, 1.51 / (fork.y - base.y))
    parts.poles.add(collar, vec(w * 0.52, 0.135, w * 0.52), 0x393631)
    for (let leg = 0; leg < 3; leg++) {
      const direction = angle + (leg * TAU) / 3
      const foot = offset(base, direction, 0.91, -0.027)
      const anchor = offset(collar, direction, w * 0.43, 0.045)
      const diff = anchor.clone().sub(foot)
      parts.poles.add(
        foot.clone().lerp(anchor, 0.5),
        vec(0.039, diff.length(), 0.039),
        0xbe905d,
        new THREE.Quaternion().setFromUnitVectors(up, diff.normalize()),
      )
    }
  }

  // Each species has a distinct branching habit. Low willows arch back
  // toward the water, cedars taper, and ginkgo branches reach up and out.
  const count = tall ? 10 : willow ? 9 : 8
  const sizeScale = Math.min(1, height / 8.2)
  // A terminal tuft covers the leader even from directly overhead.
  const leader = tall ? 0.89 : spread * 0.68
  parts.boughs.add(
    top,
    vec(leader, 1.78 * sizeScale, leader * 0.96),
    tint(color, 1.21),
    new THREE.Quaternion().setFromAxisAngle(up, angle),
  )
  for (let branch = 0; branch < count; branch++) {
    const a = angle + branch * 2.4 + rand() * 0.5
    const t = branch / count
    const crown = tall ? 1.05 - 0.92 * t : fan ? 0.5 + 0.54 * Math.sin(t * 2.25) : Math.sqrt(1 - t * t)
    const r = spread * (0.68 + rand() * 0.49) * crown
    const start = t < 0.5 ? fork.clone().lerp(bend, t * 2) : bend.clone().lerp(top, t * 2 - 1)
    const rise = tall ? 0.12 + rand() * 0.37 : willow ? 1.4 + rand() * 0.69 : 0.59 + rand() * 1.28
    const joint = offset(start, a, r * 0.6, rise)
    if (besideTrack && trackGap(joint.x, joint.z) < 2.6) continue
    const width = (tall ? 1.22 - 0.46 * t : 2.06 + 0.73 * rand()) * sizeScale
    const leaf = offset(joint, a, r * 0.23, willow ? 0.23 : fan ? 1.26 : 0.61)
    const reach = besideTrack ? Math.min(width, trackGap(leaf.x, leaf.z) - 2.1) : width
    if (reach > 0.52) {
      const scale = vec(reach * 1.24, (tall ? 1.57 : fan ? 2.33 : 1.91) * sizeScale, reach * 0.91)
      const turn = new THREE.Quaternion().setFromAxisAngle(up, -a)
      parts.boughs.add(leaf, scale, tint(color, 0.68 + 0.38 * t + rand() * 0.39), turn)
    }
    parts.branch(start, joint, (tall ? 0.085 : 0.13) * (1 - t * 0.56), bark)
    for (const side of [-1, 1]) {
      const p = offset(
        joint,
        a + side * (0.23 + 0.71 * rand()),
        r * 0.48,
        (willow ? -0.53 : tall ? -0.16 : fan ? 1.08 : 0.27) + rand() * 0.8,
      )
      if (besideTrack && trackGap(p.x, p.z) < 2.45) continue
      parts.branch(joint, p, 0.064, bark)
      const hue = tint(color, 0.67 + 0.35 * t + rand() * 0.62)
      if (willow) hue.lerp(new THREE.Color(side < 0 ? 0xb1bf5b : 0x467c48), rand() * 0.44)
      const width =
        sizeScale * (tall ? 0.69 + 0.25 * (1 - t) : willow ? 0.8 + rand() * 0.29 : 0.92 + rand() * 0.34)
      const sprays = tall ? 3 : willow ? 5 : obstacle.grove ? 3 : 4
      for (let k = 0; k < sprays; k++) {
        const phi = a + k * 2.4 + rand() * 0.44
        const y = (k / (sprays - 1) - 0.5) * (willow ? 0.94 : 1.27)
        const q = offset(p, phi, width * (0.35 + rand() * 0.56), y + rand() * 0.45)
        const size = Math.min(width * (1.74 + rand()), besideTrack ? (trackGap(q.x, q.z) - 2.1) * 1.25 : 4)
        if (size < 0.25) continue
        const normal = vec(
          q.x - p.x + 0.33 * Math.cos(a),
          y + 0.48,
          q.z - p.z + 0.33 * Math.sin(a),
        ).normalize()
        parts.spray(
          q,
          size,
          phi,
          0.4 * rand() + y * 1.23,
          normal,
          tint(hue, 0.87 + 0.26 * y + rand() * 0.43),
          willow,
        )
        if (k === 1 && size > 1.2) {
          const breadth = willow ? width * 0.7 : width
          ground.twigs.add(q.x, q.y, q.z, phi, breadth, willow ? 1.47 : 0.93, breadth, hue)
        }
      }
      if (willow && trackGap(p.x, p.z) > 3.45) {
        const hanging = t < 0.65 ? 3 : 2
        for (let k = 0; k < hanging; k++) {
          const phi = a + side * (k * 1.27 + rand() * 0.63)
          const out = offset(p, phi, 0.48 + rand() * 0.57, 0.19 - rand() * 0.63)
          if (besideTrack && trackGap(out.x, out.z) < 3.48) continue
          parts.branch(p, out, 0.024, bark)
          const clear = quay || onRoad(out.x, out.z, 5.8) ? 3.13 : 1.69 + rand() * 0.64
          const drop = Math.min(out.y - base.y - clear, 1.57 + rand() * 3.05)
          if (drop < 0.42) continue
          parts.willow(out, drop, 0.85 + rand() * 0.38, phi, tint(hue, 0.92 + rand() * 0.51))
        }
      }
    }
  }
  parts.shadow(x, z, 2.1, 2.1)
  parts.shadow(x + 0.52, z - 0.45, spread * 3, spread * 2.6)
  if (quay) return
  for (let k = 0; k < 8; k++) {
    const pos = offset(base, rand() * TAU, 0.35 + rand() ** 2 * 2.5, 0)
    pos.y = terrainAt(pos.x, pos.z) + 0.031 + rand() * 0.006
    const rot = new THREE.Quaternion().setFromAxisAngle(up, rand() * TAU)
    parts.fallen.add(
      pos,
      vec(0.055 + rand() * 0.048, 1, 0.038),
      tint(k % 3 ? color : 0xc77828, 0.36 + rand() * 0.64),
      rot,
    )
  }
  const patches = obstacle.grove ? 1 : 2
  for (let k = 0; k < patches; k++) {
    const p = offset(base, angle + k * 2.3, 0.88 + rand() * 2.41, 0)
    if (ground.meadow(p.x, p.z)) groundCover(parts, ground, p, rand)
  }
}

function groundCover(parts, ground, p, rand) {
  p.y = terrainAt(p.x, p.z)
  const size = 0.46 + rand() * 0.65
  const color = [0x87a743, 0x477836, 0x5f8223, 0x51682a, 0x829142][Math.floor(rand() * 5)]
  const roses = rand() < 0.17
  const stone = !roses && rand() < 0.091
  if (stone) {
    parts.rocks.add(
      p,
      vec(0.82 * size, 0.83 * size, size),
      0xb4afa2,
      new THREE.Quaternion().setFromAxisAngle(up, rand() * TAU),
    )
  }
  parts.shadow(p.x, p.z, size * 2.6, size * 2.31)
  parts.boughs.add(
    offset(p, 0, 0, size * 0.31),
    vec(size * 0.86, size * 0.56, size * 0.84),
    color,
    new THREE.Quaternion().setFromAxisAngle(up, rand() * TAU),
  )
  for (let k = 0; k < 7; k++) {
    const a = k * 2.4
    const pos = offset(p, a, 0.49 * size * (1 - k / 14), size * (0.2 + k * 0.031))
    const normal = vec(Math.cos(a), 0.55 + k / 9, Math.sin(a)).normalize()
    if (stone) {
      pos.y = p.y + (pos.y - p.y) * 0.58
      pos.x += 0.34 * size
    }
    if (roses && k > 1) {
      const rose = offset(pos, a, size * 0.21, size * 0.22)
      const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand() - 0.45, a, rand() - 0.65))
      parts.flowers.add(rose, vec(0.11, 0.107, 0.11), k % 3 ? 0xe2283c : 0xfe5364, spin)
      parts.flowers.add(offset(rose, a, 0.037, 0.04), vec(0.072, 0.065, 0.072), 0xda1a3a, spin)
    }
    parts.spray(
      pos,
      size * (0.78 + rand() * 0.45),
      a,
      rand() * 1.35,
      normal,
      tint(color, 0.79 + rand() * 0.4),
    )
    if (k % 2 === 0 && ground.meadow(pos.x, pos.z)) {
      ground.grass.add(
        pos.x,
        terrainAt(pos.x, pos.z) - 0.005,
        pos.z,
        a,
        0.51,
        0.39 + rand() * 0.33,
        0.47,
        color,
      )
    }
    if (k % 3 === 0) {
      const pebble = offset(p, a, size * 0.65 + rand() * 0.52, 0)
      const r = 0.043 + rand() ** 3 * 0.17
      if (ground.meadow(pebble.x, pebble.z)) {
        ground.gravel.add(
          pebble.x,
          terrainAt(pebble.x, pebble.z) + 0.014,
          pebble.z,
          a,
          r,
          0.65 * r,
          r * 0.79,
          tint(0x968d73, 0.64 + rand() * 0.63),
        )
      }
    }
  }
}

// Author rectangular props along their local long axis.
function frame(parts, { x, z, w, d, h, base }) {
  const turned = d > w
  const at = (u, y, v) => (turned ? vec(x - v, base + y, z + u) : vec(x + u, base + y, z + v))
  return {
    length: Math.max(w, d),
    depth: Math.min(w, d),
    h,
    at,
    box(u, y, v, l, height, width, color) {
      const size = turned ? vec(width, height, l) : vec(l, height, width)
      parts.solids.add(at(u, y, v), size, color)
    },
  }
}

function shrub(parts, object, rand) {
  const { length: l, depth: d, h, box, at } = frame(parts, object)
  const planter = object.kind === 'planter'
  if (planter) {
    box(0, 0.33 * h, 0, l * 0.96, h * 0.62, 0.94 * d, 0xae947b)
    box(0, 0.08 * h, 0, l, h * 0.16, d, 0x856b58)
    box(0, 0.63 * h, 0, l, h * 0.12, d, 0xe8d9b9)
    box(0, 0.7 * h, 0, l - 0.13, 0.045, d - 0.13, 0x483827)
  } else {
    box(0, h * 0.45, 0, l - 0.12, h * 0.9, d - 0.12, 0x3e5a2c)
  }
  const tone = planter ? 0x639334 : rand() < 0.5 ? 0x668830 : 0x4e7a3c
  const petal = [0xffeaae, 0xff6e71, 0xe26dbe, 0xffb92c][Math.floor(rand() * 4)]
  const nx = Math.ceil(l / 0.28),
    nz = Math.ceil(d / 0.28)
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const u = ((i + rand()) / nx - 0.5) * (l - 0.12)
      const v = ((j + rand()) / nz - 0.5) * (d - 0.12)
      const pos = at(u, h * (planter ? 0.82 : 0.93) + rand() * 0.07, v)
      parts.spray(pos, 0.56, rand() * TAU, 0.65 + rand(), up, tint(tone, 0.64 + rand() * 0.67))
      if (planter && rand() < 0.65) {
        const flower = vec(pos.x, pos.y + 0.205, pos.z)
        const spin = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(rand() - 0.5, rand() * TAU, rand() - 0.5),
        )
        parts.flowers.add(flower, vec(0.115, 0.077, 0.107), tint(petal, 0.8 + rand() * 0.6), spin)
      }
    }
  }
  if (!planter) {
    for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const nx = Math.sin(angle),
        nz = Math.cos(angle)
      const length = Math.abs(nx) > 0.5 ? object.d : object.w
      const side = Math.abs(nx) > 0.5 ? object.w : object.d
      for (let i = 0; i < length; i += 0.32) {
        for (let y = 0.25; y < h; y += 0.32) {
          const along = i - length / 2 + 0.16
          const center = vec(
            object.x + (nx * side) / 2 + nz * along,
            object.base + y,
            object.z + (nz * side) / 2 - nx * along,
          )
          parts.spray(
            center,
            0.64,
            angle + (rand() - 0.5),
            rand() * 0.44,
            vec(nx, 0.44, nz).normalize(),
            tint(tone, 0.55 + rand() * 0.3 + y * 0.28),
          )
        }
      }
    }
  }
}

// The setback follows the local street normal. Short arcs of low clipped
// boxwood leave openings for paths. Colour drifts occupy part of the arc
// instead of repeating identical flowers across the entire planting bed.
function borderBed(parts, ground, { x, z, angle }, rand) {
  const nx = Math.cos(angle),
    nz = Math.sin(angle)
  const radius = 7.5 + rand() * 14
  const length = 5.2 + rand() * 10.7
  const reach = 2.36 + rand() * 1.6
  const hue = [0x4c753d, 0x647d2e, 0x43804c, 0x82983e][Math.floor(rand() * 4)]
  const bloom = [0xf9d683, 0xe96784, 0xf1f1de, 0xc866a0, 0xef9254][Math.floor(rand() * 5)]
  const height = 0.28 + rand() * 0.25
  const season = rand()
  for (let d = -length / 2; d < length / 2; d += 0.77 + rand() * 0.31) {
    const bow = reach + radius * (Math.cos(d / radius) - 1)
    const along = radius * Math.sin(d / radius)
    const px = x - nx * bow - nz * along,
      pz = z - nz * bow + nx * along
    if (!ground.meadow(px, pz) || !ground.meadow(px + nx * 0.84, pz + nz * 0.84)) continue
    const h = height * (0.92 + 0.16 * rand()) * Math.min(1, 0.49 + (length / 2 - Math.abs(d)) * 0.47)
    const spin = new THREE.Quaternion().setFromAxisAngle(up, -angle - d / radius)
    const base = vec(px, terrainAt(px, pz) + h * 0.76, pz)
    parts.boughs.add(base, vec(0.87, h * 1.44, 1.05), tint(hue, 0.82 + 0.34 * rand()), spin)
    parts.shadow(px, pz, 2.73, 2.57)
    for (let j = 0; j < 5; j++) {
      const a = 2.4 * j + rand() * 0.39
      const q = offset(base, a, 0.45, h * (0.16 + 0.71 * rand()))
      const normal = vec(Math.cos(a), 0.85, Math.sin(a)).normalize()
      parts.spray(q, 0.75, a, 0.93, normal, tint(hue, 0.93 + 0.49 * rand()))
      if (season > 0.66 || Math.cos(d * 0.71 + 9 * season) < -0.2) continue
      const p = offset(q, a, 0.06, 0.14 + rand() * 0.11)
      const r = 0.045 + rand() * 0.064
      const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand() - 0.52, a, rand() - 0.48))
      parts.flowers.add(p, vec(r, r * 0.66, r), tint(bloom, 0.82 + 0.47 * rand()), tilt)
    }
  }
}

function bench(parts, object) {
  const { box, length: l, depth: d, h } = frame(parts, object)
  // Seat the player facing the lake on both banks.
  const front = (object.w >= object.d ? object.z > 0 : object.x < 0) ? -d : d
  const metal = 0x283737
  const slats = [0xb57139, 0x95532b, 0xad6634]
  for (let i = 0; i < 5; i++) {
    box(0, 0.47 * h, (i - 2) * 0.2 * d, l, 0.065, 0.176 * d, slats[i % 3])
  }
  for (let i = 0; i < 3; i++) {
    box(0, (0.68 + i * 0.13) * h, -0.4 * front, l, 0.112 * h, 0.056, slats[i])
  }
  for (const side of [-1, 1]) {
    const u = side * l * 0.4
    box(u, 0.46 * h, -0.46 * front, 0.068, h * 0.92, 0.064, metal)
    box(u, 0.2 * h, 0.34 * front, 0.068, h * 0.4, 0.075, metal)
    box(u, 0.396 * h, 0, 0.09, 0.085, d, metal)
    box(u, 0.58 * h, 0.34 * front, 0.04, 0.19 * h, 0.05, metal)
    box(u, 0.685 * h, -0.04 * front, 0.078, 0.045, d * 0.84, metal)
  }
}

function wall(parts, object) {
  const { box, h, length: l, depth: d } = frame(parts, object)
  const n = Math.ceil(l / 3.25)
  box(0, 0.48 * h, 0, l, 0.96 * h, d * 0.78, 0xc5ae8d)
  box(0, 0.082 * h, 0, l, 0.164 * h, 0.89 * d, 0x998673)
  box(0, 0.86 * h, 0, l, 0.05 * h, 0.84 * d, 0xe1caac)
  box(0, 0.94 * h, 0, l, 0.065 * h, 0.94 * d, 0xe4d6be)
  const width = Math.min(0.49, l * 0.2, d)
  for (let i = 0; i <= n; i++) {
    const u = (i / n - 0.5) * (l - width)
    box(u, 0.46 * h, 0, width * 0.83, 0.92 * h, d * 0.92, 0xb79e80)
    box(u, 0.95 * h, 0, width, 0.1 * h, d, 0xeedec8)
  }
}

function crate(parts, { x, z, w, h, d, base }) {
  const shell = 0x344959,
    inner = 0x203341,
    edge = 0x577080
  const stripe = 0xfb7826,
    light = 0xfbf4d2
  function box(u, y, v, a, b, c, color) {
    parts.solids.add(vec(x + u * w, base + y * h, z + v * d), vec(a * w, b * h, c * d), color)
  }
  box(0, 0.48, 0, 0.93, 0.9, 0.93, inner)
  box(0, 0.915, 0, 1, 0.11, 1, shell)
  box(0, 0.07, 0, 1, 0.14, 1, shell)
  box(0, 0.977, 0, 0.68, 0.02, 0.7, edge)
  for (const side of [-1, 1]) {
    box(side * 0.36, 0.98, 0, 0.047, 0.04, 0.93, stripe)
    for (const end of [-1, 1]) {
      box(side * 0.447, 0.51, end * 0.447, 0.106, 0.78, 0.106, edge)
      box(side * 0.447, 0.78, end * 0.447, 0.116, 0.12, 0.116, stripe)
    }
    for (const turned of [false, true]) {
      const panel = (u, y, depth, a, b, color) =>
        turned ? box(side * depth, y, u, 0.026, b, a, color) : box(u, y, side * depth, a, b, 0.026, color)
      panel(0, 0.49, 0.468, 0.706, 0.6, shell)
      panel(0, 0.69, 0.482, 0.706, 0.092, stripe)
      panel(0, 0.8, 0.49, 0.142, 0.26, inner)
      panel(0, 0.79, 0.496, 0.074, 0.092, light)
      panel(-0.17, 0.47, 0.48, 0.17, 0.036, light)
      for (let line = 0; line < 3; line++) {
        panel(0.173, 0.32 + line * 0.055, 0.483, 0.21, 0.023, inner)
      }
    }
  }
}

export async function buildGarden(scene, obstacles, checkpoint) {
  const time = { value: 0 }
  const parts = batches(time)
  const ground = understory(obstacles, time, random(736))
  // Every rigid object uses the base assigned to its collision footprint.
  // Only independent plants and ground decals sample the terrain again.
  for (const [i, object] of obstacles.entries()) {
    if (i % 32 === 0) await checkpoint()
    const { x, z, w, d } = object
    const rand = random(Math.round(x * 59553 + z * 12407))
    switch (object.kind) {
      case 'tree':
        tree(parts, ground, object, rand)
        continue
      case 'hedge':
      case 'planter':
        shrub(parts, object, rand)
        break
      case 'crate':
        crate(parts, object)
        break
      case 'bench':
        bench(parts, object)
        break
      case 'lamp':
        parts.lamps.add(object)
        if (rand() < 0.52) borderBed(parts, ground, object, rand)
        break
      case 'wall':
        wall(parts, object)
        break
      default:
        continue
    }
    parts.shadow(x, z, w * 1.4 + 0.92, d * 1.4 + 0.92)
  }
  const showFloodplain = floodplain(scene, parts, random(370))
  await checkpoint()
  const limitRange = parts.mount(scene)
  await checkpoint()
  const showDetails = ground.mount(scene)
  // Populate the static environment capture before the first camera update.
  const initial = { position: vec(0, 4, 27) }
  limitRange(initial)
  showFloodplain(initial.position)
  return {
    update(seconds, camera) {
      time.value = seconds
      if (camera) showFloodplain(camera.position)
      limitRange(camera)
      showDetails(camera)
    },
  }
}

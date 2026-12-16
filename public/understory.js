import * as THREE from 'three'
import { apronWidth, moonAprons } from './viaduct.js'
import { isLake, bankDistance, bridgeAt } from './lake.js'
import { onRoad, LIMIT, MAX_Z, MIN_Z } from './paths.js'
import { onSlopeBand } from './east-site.js'
import { inParterre } from './summit-site.js'
import { inSquare } from './forecourt.js'
import { isletGarden } from './islet-site.js'
import { campusEdge } from './districts.js'
import { contains } from './footprints.js'
import { Batch } from './garden-batch.js'
import { terrainAt } from './terrain.js'

const TAU = Math.PI * 2

// Rasterise the built areas once. The path and water tests stay continuous
// so grass follows bends even where the paving is less than a tile wide.
export function plantingMask(obstacles) {
  const width = LIMIT * 2 + 1
  const open = new Uint8Array(width * (MAX_Z - MIN_Z + 1)).fill(1)
  function clear(x0, x1, z0, z1) {
    const a = Math.max(0, Math.floor(x0) + LIMIT)
    const b = Math.min(width, Math.ceil(x1) + LIMIT + 1)
    if (a >= b) return
    const last = Math.min(MAX_Z, Math.ceil(z1))
    for (let z = Math.max(MIN_Z, Math.floor(z0)); z <= last; z++) {
      const row = (z - MIN_Z) * width
      open.fill(0, row + a, row + b)
    }
  }
  for (const { x, z, w, d, kind } of obstacles) {
    if (kind === 'tree' || kind === 'lamp' || kind === 'railing') continue
    const r = kind === 'building' ? 2.4 : 0
    clear(x - w / 2 - r, x + w / 2 + r, z - d / 2 - r, z + d / 2 + r)
  }
  for (const apron of moonAprons) {
    const xs = apron.map(([x]) => x),
      zs = apron.map(([, z]) => z)
    const r = apronWidth / 2
    clear(Math.min(...xs) - r, Math.max(...xs) + r, Math.min(...zs) - r, Math.max(...zs) + r)
  }
  // The lake footprint includes the water-town islands, which have their
  // own paving and shore vegetation even where they are walkable.
  return (x, z) =>
    Math.abs(x) <= LIMIT &&
    z >= MIN_Z &&
    z <= MAX_Z &&
    open[(Math.round(z) - MIN_Z) * width + Math.round(x) + LIMIT] === 1 &&
    !inSquare(x, z) &&
    !inParterre(x, z, true) &&
    !onSlopeBand(x, z, 0.4) &&
    !isletGarden(x, z, -1.8) &&
    !isLake(x, z) &&
    !bridgeAt(x, z) &&
    !onRoad(x, z, 6.5) &&
    bankDistance(x, z) > 5.45 &&
    contains(campusEdge, x, z)
}

function detailMaterial(geometry, far, time) {
  const material = new THREE.MeshLambertMaterial({
    side: THREE.DoubleSide,
    vertexColors: !!geometry.attributes.color,
  })
  if (geometry.userData.blades) material.defines = { LAWN_BLADES: 1 }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uReach = { value: far }
    shader.uniforms.uTime = time
    shader.vertexShader =
      'uniform float uReach, uTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec3 center = instanceMatrix[3].xyz;
        float weight = 1. - smoothstep(.64, 1., distance(center, cameraPosition) / uReach);
        #ifdef USE_COLOR
          float phase = uTime * 1.87 + center.x * 1.3 + center.z * .92;
          transformed.x += sin(phase) * .028 * max(0., position.y);
        #endif
        transformed *= weight;
      `,
      )
    // Thin blades share the upwards-facing light of the sward. A back-facing
    // sliver should not flip its normal and become a black triangle.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `
      #include <normal_fragment_begin>
      #ifdef LAWN_BLADES
        normal *= faceDirection;
        totalEmissiveRadiance += vec3(.029,.043,.021) * diffuseColor.rgb;
      #endif
    `,
    )
  }
  return material
}

function detailLayer(name, geometry, far, time) {
  const batch = new Batch(geometry, detailMaterial(geometry, far, time), name, { reach: far })
  const p = new THREE.Vector3(),
    scale = new THREE.Vector3()
  const rotation = new THREE.Quaternion(),
    axis = new THREE.Vector3(0, 1, 0)
  return {
    add(x, y, z, angle, width, height, depth, color) {
      batch.add(
        p.set(x, y, z),
        scale.set(width, height, depth),
        color,
        rotation.setFromAxisAngle(axis, angle),
      )
    },
    mount: (scene) => batch.mount(scene),
  }
}

// Populate the local lawn on demand. The same 4 x 4 meshes roll along with
// the camera. A tile's seed belongs to its world position, so backtracking
// reproduces exactly the same individual blades.
function lawn(scene, meadow, geometry, time) {
  const size = 24,
    samples = 27,
    reach = 23
  const material = detailMaterial(geometry, reach, time)
  const shades = [0x92ac4a, 0x718e35, 0x87a44d, 0x75923c, 0xb1ae49]
  const obj = new THREE.Object3D(),
    tint = new THREE.Color()
  const tiles = Array.from({ length: 16 }, () => {
    const mesh = new THREE.InstancedMesh(geometry, material, samples ** 2)
    mesh.name = 'garden.meadow'
    mesh.visible = false
    mesh.receiveShadow = true
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    scene.add(mesh)
    return mesh
  })
  function fill(mesh, a, b) {
    mesh.userData.x = a
    mesh.userData.z = b
    let seed = Math.imul(a, 17349359) ^ Math.imul(b, 27942163)
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    let n = 0
    for (let i = 0; i < samples; i++) {
      for (let j = 0; j < samples; j++) {
        const x = (a + (i + rand()) / samples) * size
        const z = (b + (j + rand()) / samples) * size
        const patch = Math.sin(x * 0.43 + z * 0.27) + Math.sin(z * 0.8 - x * 0.11)
        if (patch + 3 * rand() < 0.37 || !meadow(x, z)) continue
        const w = 0.45 + 0.55 * rand()
        const h = (0.145 + 0.045 * patch + rand() * 0.11) * w
        obj.position.set(x, terrainAt(x, z) - 0.005, z)
        obj.rotation.y = rand() * TAU
        obj.scale.set(w, h, w)
        obj.updateMatrix()
        mesh.setMatrixAt(n, obj.matrix)
        mesh.setColorAt(n++, tint.set(shades[Math.floor(rand() * shades.length)]))
      }
    }
    mesh.count = n
    mesh.boundingSphere = null
    if (n) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
  }
  let prevX, prevZ
  return ({ x, y, z }) => {
    const col = Math.floor(x / size),
      row = Math.floor(z / size)
    if (y - terrainAt(x, z) > reach + 1) {
      if (prevX !== undefined) for (const mesh of tiles) mesh.visible = false
      prevX = undefined
      return
    }
    if (col === prevX && row === prevZ) return
    prevX = col
    prevZ = row
    for (let a = col - 1; a <= col + 1; a++) {
      for (let b = row - 1; b <= row + 1; b++) {
        const mesh = tiles[(a & 3) * 4 + (b & 3)]
        if (mesh.userData.x !== a || mesh.userData.z !== b) fill(mesh, a, b)
      }
    }
    for (const mesh of tiles) {
      mesh.visible =
        mesh.count > 0 && Math.abs(mesh.userData.x - col) <= 1 && Math.abs(mesh.userData.z - row) <= 1
    }
  }
}

function foliageGeometry(positions, colors) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  return geo
}

function grassGeometry(rand) {
  const verts = [],
    colors = [],
    normals = [],
    indices = []
  // Split each blade at its bent knee. The narrow tip and gradual change
  // in tone stay soft at eye level, including against a sunlit lawn.
  for (let i = 0; i < 8; i++) {
    const a = rand() * TAU,
      c = Math.cos(a),
      s = Math.sin(a)
    const x = rand() - 0.5,
      z = rand() - 0.5,
      h = 0.47 + 0.53 * rand()
    const w = 0.006 + 0.008 * rand(),
      lean = 0.052 + 0.098 * rand()
    const first = verts.length / 3
    function blade(t, width, shade) {
      const bend = t * t * lean
      verts.push(x + c * width - s * bend, h * t, z + s * width + c * bend)
      normals.push(-s * (0.14 + t * 0.37), 1, c * (0.14 + t * 0.37))
      colors.push(shade * (0.88 + t * 0.18), shade, shade * 0.86)
    }
    blade(0, -w, 0.52)
    blade(0, w, 0.61)
    blade(0.58, -0.69 * w, 0.82)
    blade(0.58, 0.69 * w, 0.9)
    blade(1, 0, 1.2)
    indices.push(
      first,
      first + 1,
      first + 2,
      first + 2,
      first + 1,
      first + 3,
      first + 2,
      first + 3,
      first + 4,
    )
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.normalizeNormals()
  geometry.userData.blades = true
  return geometry
}

// Silhouettes of the outer twigs are actually folded leaves. The ridge and
// opposing normals catch different highlights as one walks beneath a bough.
function twigGeometry(rand) {
  const verts = [],
    colors = []
  for (const direction of [-1, 1]) {
    const end = [0.36, -0.21 + rand() * 0.21, direction * (0.17 + 0.18 * rand())]
    verts.push(0, 0, 0, ...end, 0, 0.014, 0)
    colors.push(0.63, 0.42, 0.32, 0.53, 0.43, 0.34, 0.39, 0.32, 0.26)
    for (let i = 0; i < 7; i++) {
      const t = (i + 1) / 7
      const stem = end.map((n) => n * t)
      const angle = direction * (0.46 + (i % 2 ? 0.9 : -0.96) + rand() * 0.43)
      const c = Math.cos(angle),
        s = Math.sin(angle)
      const length = 0.12 + rand() * 0.1
      const tip = [stem[0] + length * c, stem[1] - rand() * 0.12, stem[2] + length * s]
      const mid = stem.map((n, j) => (n + tip[j]) * 0.5)
      const ridge = [mid[0], mid[1] + 0.038, mid[2]]
      for (const side of [-1, 1]) {
        const half = side * length * 0.205
        const edge = [mid[0] + s * half, mid[1] + 0.014, mid[2] - c * half]
        verts.push(...stem, ...ridge, ...edge, ...ridge, ...tip, ...edge)
        const tone = side < 0 ? 0.52 : 0.82
        colors.push(
          0.48,
          0.56,
          0.41,
          1.17,
          1.21,
          0.87,
          tone,
          tone,
          tone,
          1.17,
          1.21,
          0.87,
          1.18,
          1.14,
          0.97,
          tone,
          tone,
          tone,
        )
      }
    }
  }
  return foliageGeometry(verts, colors)
}

export function understory(obstacles, time, rand) {
  const blades = grassGeometry(rand)
  const grass = detailLayer('grass', blades, 26, time)
  const twigs = detailLayer('leaflets', twigGeometry(rand), 39, time)
  const gravel = detailLayer('gravel', new THREE.DodecahedronGeometry(1), 33, time)
  const meadow = plantingMask(obstacles)
  return {
    grass,
    twigs,
    gravel,
    meadow,
    mount(scene) {
      const layers = [grass, twigs, gravel].map((layer) => layer.mount(scene)).filter(Boolean)
      layers.push(lawn(scene, meadow, blades, time))
      return (camera) => {
        if (camera) for (const update of layers) update(camera.position)
      }
    },
  }
}

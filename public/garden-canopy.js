import * as T from 'three'
import { amber, dusk, sunDirection } from './daylight.js'
import { Batch } from './garden-batch.js'
import { branchDetail } from './garden-branches.js'

// Warm light is strongest when looking through a leaf toward the sun.
// Directions are in view space. Back faces keep the same outward normal as
// the front of their cluster, even for a two-sided, tilted spray.
export function leafLight(shader, bough = false) {
  if (!bough && !shader.defines?.TRAILING) {
    // Vary a fork by its permanent location. Instanced slots are compacted
    // as the player walks and cannot safely supply a per-plant seed.
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <normal_vertex>',
        `
        float forkSeed = fract(dot(instanceMatrix[3].xyz,vec3(.4321,.7693,.2743)));
        vec3 across = normalize(instanceMatrix[0].xyz);
        vec3 along = normalize(instanceMatrix[1].xyz);
        vec3 outward = crownNormal + .95 * position.x * across + .64 * position.y * along;
        transformedNormal = normalMatrix * normalize(outward);
        #include <normal_vertex>
      `,
      )
      .replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float twist = (forkSeed - .5) * position.y;
        transformed.z = (position.z + twist * position.x) * length(instanceMatrix[0].xyz);
        transformed.x -= twist * position.z;
        vMapUv.x = mix(vMapUv.x,1.-vMapUv.x,step(.5,forkSeed));
      `,
      )
  }
  shader.uniforms.uSunlight = sunDirection
  shader.uniforms.uAmber = amber
  shader.uniforms.uDusk = dusk
  shader.fragmentShader =
    'uniform vec3 uSunlight; uniform float uAmber, uDusk;\n' +
    shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `
      #include <normal_fragment_begin>
      normal *= faceDirection;
      vec3 sun = mat3(viewMatrix) * uSunlight;
      float sky = smoothstep(-.45, .9, dot(normal, viewMatrix[1].xyz));
      float glow = max(0., dot(-normalize(vViewPosition), sun));
      float rim = (.16 + .84 * glow * glow) * max(0., dot(-normal, sun));
      vec3 fill = mix(vec3(.028,.049,.052), vec3(.085,.12,.028), sky);
      vec3 warm = mix(vec3(.92,.68,.22), vec3(1.64,.76,.14), uAmber);
      totalEmissiveRadiance += (fill + warm * rim) * diffuseColor.rgb * (1. - .91 * uDusk);
    `,
    )
}

// A complete bough has a ragged silhouette, lighter leaf tips and shaded
// recesses. Its alpha survives downsampling much longer than the individual
// leaf sprays, without an opaque background at the edges.
function boughMap(rand) {
  const n = 256
  const rgba = new Uint8ClampedArray(n * n * 4)
  function dab(cx, cy, rx, ry, a, light, warmth) {
    const c = Math.cos(a),
      s = Math.sin(a)
    const r = Math.max(rx, ry)
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(n - 1, cy + r); y++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(n - 1, cx + r); x++) {
        const u = ((x - cx) * c + (y - cy) * s) / rx
        const v = ((y - cy) * c - (x - cx) * s) / ry
        if (u * u + v * v > 1) continue
        const i = 4 * (y * n + x)
        const l = light * (1 - 0.16 * u * u + 0.23 * v)
        rgba[i] = l * warmth
        rgba[i + 1] = l
        rgba[i + 2] = l * (1.48 - 0.58 * warmth)
        rgba[i + 3] = 255
      }
    }
  }
  for (let i = 0; i < 104; i++) {
    const a = i * 2.4
    const r = Math.sqrt(rand()) * (83 + 9 * Math.sin(a * 5) + 5 * Math.cos(3 * a))
    const x = 128 + r * Math.cos(a),
      y = 128 + r * Math.sin(a)
    const w = 11 + rand() * 14
    const shade = 86 + 75 * rand() + y * 0.21
    const tone = 0.78 + 0.41 * rand()
    dab(x, y, w, w * 0.74, a, shade * 0.54, tone)
    for (let k = 0; k < 98; k++) {
      const rad = w * Math.sqrt(rand()) * 1.32,
        phi = k * 2.4 + rand()
      const dx = rad * Math.cos(phi),
        dy = rad * Math.sin(phi)
      const hue = shade * (0.66 + 0.68 * rand() + (0.37 * dy) / w)
      dab(x + dx, y + dy, 2.2 + rand() * 3.4, 0.94 + rand() * 1.48, phi, hue, tone)
    }
  }
  const map = new T.DataTexture(new Uint8Array(rgba.buffer), n, n)
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  branchDetail(map, 'bough')
  return map
}

// Inclined sides and a raised cap keep crowns visible from below, on a
// glider and in the vertical campus view. Each bough costs eight triangles.
function boughGeometry() {
  const xyz = [],
    uv = [],
    normals = [],
    index = []
  for (let side = 0; side < 3; side++) {
    const base = xyz.length / 3
    for (const [u, v] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const x = side === 1 ? -0.24 * v : u
      const y = side === 2 ? -0.12 : v
      const z = side === 0 ? 0.29 * v : side === 1 ? u : -v
      xyz.push(x, y, z)
      uv.push(u * 0.5 + 0.5, v * 0.5 + 0.5)
      normals.push(x, side === 2 ? 0.72 : y + 0.41, z)
    }
    if (side < 2) index.push(base, base + 1, base + 2, base, base + 2, base + 3)
    else {
      xyz.push(0, 0.54, 0)
      uv.push(0.5, 0.5)
      normals.push(0, 1, 0)
      for (let i = 0; i < 4; i++) index.push(base + i, base + ((i + 1) % 4), base + 4)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  geo.normalizeNormals()
  return geo
}

export function canopy(rand) {
  const material = new T.MeshLambertMaterial({
    map: boughMap(rand),
    alphaTest: 0.32,
    side: T.DoubleSide,
    alphaToCoverage: true,
  })
  material.onBeforeCompile = (shader) => {
    leafLight(shader, true)
    // Keep some space among nearby branch tips for the individual sprays.
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec3 base = instanceMatrix[3].xyz;
      float nearby = 1.-smoothstep(32., 104., distance(cameraPosition, base));
      float skew = (fract(dot(base, vec3(.17,.413,.581)))-.5) * nearby;
      transformed.y += skew * (.38*position.x + .46*position.x*position.z);
      transformed.z += skew * .55 * position.x * position.y;
      transformed.x += skew * .42 * position.y * position.z;
      transformed *= 1. - .47 * nearby;
    `,
    )
  }
  const geometry = boughGeometry()
  // The vertex shader can skew each unit bough by up to (.21, .42, .275).
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), 2.4)
  return new Batch(geometry, material, 'canopy', { reach: 645, panorama: true, casts: true, tiled: true })
}

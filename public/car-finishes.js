import * as T from 'three'
import { amber, dusk, sunDirection } from './daylight.js'

// The shared campus probe is captured by day. Re-light only its reflections,
// keeping the directional light, shadow map and the GGX lobes from Three.
const reflectCampus = `
  #ifdef USE_ENVMAP
    vec3 ray = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
    float sky = smoothstep(-0.16, 0.48, ray.y);
    float warm = pow4(saturate(dot(ray, carSun)));
    vec3 tint = mix(vec3(0.92), vec3(1.05, 1.10, 1.17), sky);
    tint = mix(tint, vec3(1.24, 0.81, 0.58) + vec3(0.84, 0.29, 0.05) * warm, carAmber);
    tint = mix(tint, mix(vec3(0.88, 0.81, 0.78), vec3(0.36, 0.63, 1.18), sky), carNight);
    #if defined(USE_CLEARCOAT) || defined(VEHICLE_WINDOW)
      // The car is below the probe. Recover the bright strip of hazy sky
      // above the dark road, softening its boundaries over a pixel.
      float aa = min(0.14, fwidth(ray.y));
      float haze = smoothstep(-0.09 - aa, 0.10 + aa, ray.y)
                 * (1.0 - smoothstep(0.13, 0.49 + aa, ray.y));
      float grazing = pow2(1.0 - saturate(dot(geometryNormal, geometryViewDir)));
      vec3 skyline = envMapIntensity * vec3(0.82, 0.92, 1.0) * (0.30 * sky + 1.25 * haze);
      #ifdef USE_CLEARCOAT
        clearcoatRadiance = tint * (clearcoatRadiance * (2.15 + 0.55 * grazing) + skyline);
        radiance *= tint * mix(0.81, 1.39, sky);
      #else
        radiance = tint * (radiance * (1.54 + 0.28 * grazing) + 0.64 * skyline);
      #endif
    #else
      radiance *= tint;
    #endif
    // Diffuse light must stay independent of camera angle.
    iblIrradiance *= mix(vec3(1.0), vec3(1.15, 0.91, 0.80), carAmber)
                   * mix(vec3(1.0), vec3(0.68, 0.82, 1.10), carNight);
  #endif
`

// Two air/glass boundaries and absorption through the film. A shallow angle
// increases both Fresnel reflectance and the path travelled in the laminate.
// Draw the far pane first so seats interrupt the view through the cabin.
const glazing = `
  float nv = saturate(dot(geometryNormal, geometryViewDir));
  float pathCos = sqrt(1.0 - (1.0 - nv * nv) / (ior * ior));
  float fresnel = 0.043 + 0.957 * pow(1.0 - nv, 5.0);
  diffuseColor.a = 1.0 - pow2(1.0 - fresnel) * exp(-filmDepth / pathCos);
  // Alpha blending should attenuate the view through the glass, not the
  // reflected sky. The inner face receives only the dim cabin reflection.
  // Three reverses face winding for the back pass of transparent DoubleSide.
  #ifdef FLIP_SIDED
    float reflection = 0.18;
  #else
    float reflection = 1.60 - 0.60 * fresnel;
  #endif
  outgoingLight = totalDiffuse * 0.28 + totalSpecular * reflection / diffuseColor.a;
`

// Bound glint frequencies on highly curved trim and thin panel edges.
// The derivative is large at a subpixel fold and negligible on flat paint.
const softenGlints = `
  float variance = min(0.003, 0.22 * pow2(geometryRoughness));
  material.roughness = min(1.0, sqrt(sqrt(pow4(material.roughness) + variance)));
  #ifdef USE_CLEARCOAT
    material.clearcoatRoughness = min(1.0, sqrt(sqrt(pow4(material.clearcoatRoughness) + variance)));
  #endif
`

const brightwork = `
  // Trim batches contain both graphite seals and polished alloy strips.
  float chrome = smoothstep(0.03, 0.24, max3(diffuseColor.rgb));
  metalnessFactor = mix(0.05, 0.82, chrome);
  roughnessFactor = mix(0.36, 0.18, chrome);
`

export function reflective(material, kind = 'standard') {
  material.customProgramCacheKey = () => 'vehicle-' + kind
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { carNight: dusk, carAmber: amber, carSun: sunDirection })
    let fragment = `uniform float carNight, carAmber;
      uniform vec3 carSun;
      ${shader.fragmentShader}`
    if (kind === 'glass') {
      shader.vertexShader =
        'varying float filmDepth;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float sideFilm = mix(0.70, 1.14, smoothstep(0.0, 0.92, position.z));
          float film = mix(sideFilm, 0.44, smoothstep(0.24, 0.48, -normal.z));
          filmDepth = mix(film, 1.68, smoothstep(0.88, 0.99, normal.y));`,
        )
      fragment =
        '#define VEHICLE_WINDOW\nvarying float filmDepth;\n' +
        fragment.replace('#include <opaque_fragment>', glazing + '\n#include <opaque_fragment>')
    } else if (kind === 'trim') {
      fragment = fragment.replace(
        '#include <metalnessmap_fragment>',
        '#include <metalnessmap_fragment>\n' + brightwork,
      )
    } else if (kind === 'lamp') {
      fragment = fragment.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
          float facing = saturate(dot(normal, normalize(vViewPosition)));
          totalEmissiveRadiance *= vColor * (0.58 + 0.42 * facing) * (1.0 + 1.05 * carNight);`,
      )
    }
    shader.fragmentShader = fragment
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + softenGlints)
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + reflectCampus)
  }
  return material
}

// Use the underlying body profile for normals on irregular wheel-arch grids.
// This keeps a reflected line continuous where the triangle spacing changes.
export function polishSides(geometry, ranges, width) {
  const { position, normal } = geometry.attributes
  const n = new T.Vector3()
  const step = 0.002
  for (const [start, end] of ranges) {
    for (let i = start; i < end; i++) {
      const y = position.getY(i)
      const z = position.getZ(i)
      n.set(
        2 * step * Math.sign(position.getX(i)),
        width(z, y - step) - width(z, y + step),
        width(z - step, y) - width(z + step, y),
      ).normalize()
      normal.setXYZ(i, n.x, n.y, n.z)
    }
  }
  return geometry
}

export function enamel(color, side = T.FrontSide) {
  const base = new T.Color(color)
  const pearl = Math.max(base.r, base.g, base.b) > 0.7
  return reflective(
    new T.MeshPhysicalMaterial({
      color: base,
      vertexColors: true,
      side,
      metalness: pearl ? 0.39 : 0.55,
      roughness: pearl ? 0.224 : 0.181,
      clearcoat: 1,
      clearcoatRoughness: 0.077,
      ior: 1.51,
    }),
    'paint',
  )
}

export const glass = reflective(
  new T.MeshPhysicalMaterial({
    vertexColors: true,
    ior: 1.52,
    roughness: 0.068,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  }),
  'glass',
)

export const trimFinish = reflective(
  new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  }),
  'trim',
)

export function lampFinish() {
  return reflective(
    new T.MeshStandardMaterial({
      color: 0x888888,
      emissive: 0xffffff,
      roughness: 0.175,
      vertexColors: true,
      side: T.DoubleSide,
    }),
    'lamp',
  )
}

export const upholstery = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  roughness: 0.72,
})

// Stitch in model space. Fade the grain before a cell becomes subpixel so
// the seats remain stable when driving or looking through both windows.
upholstery.onBeforeCompile = (shader) => {
  shader.uniforms.carNight = dusk
  shader.vertexShader =
    'varying vec3 vLeather;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float seat = smoothstep(0.06, 0.23, color.r) * smoothstep(0.60, 0.88, abs(normal.z));
      vLeather = vec3(position.xy, seat * smoothstep(-0.58, -0.32, position.z));`,
    )
  shader.fragmentShader =
    'varying vec3 vLeather; uniform float carNight;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      vec2 cell = mat2(1.0, -1.0, 1.0, 1.0) * (vLeather.xy * vec2(14.0, 10.0));
      vec2 edge = abs(fract(cell) - 0.5);
      float sizePx = max(fwidth(cell.x), fwidth(cell.y));
      float stitch = 1.0 - smoothstep(0.018, 0.038 + sizePx * 0.45, min(edge.x, edge.y));
      float grain = vLeather.z * (1.0 - smoothstep(0.13, 0.32, sizePx));
      diffuseColor.rgb *= 1.0 - 0.30 * stitch * grain;
      totalEmissiveRadiance += diffuseColor.rgb * vec3(0.055, 0.046, 0.034) * carNight;`,
    )
}

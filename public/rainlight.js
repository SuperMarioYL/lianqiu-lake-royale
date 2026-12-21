import { wetness } from './sky-state.js'
import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { bridgeAt, bridgeHeight } from './lake.js'
import { northArch, northAlong, northGrade, northHeight, onNorthDeck } from './north-arch.js'
import { terrainAt } from './terrain.js'

export { wetness }
export const rain = { value: 0 }
export const streetMirror = {
  uRain: rain,
  uWet: wetness,
  uStreetImage: { value: null },
  uStreetProject: { value: new T.Matrix4() },
  uMirrorPlane: { value: new T.Vector4(0, 1, 0, 0) },
  uMirrorMix: { value: 0 },
}
export function weather(clock, mode) {
  // The optional showers share the server clock. No device or geolocation
  // request is involved. Moisture outlasts the last visible raindrops.
  const minute = (clock / 60000) % 60
  const falling = T.MathUtils.smoothstep(minute, 28, 32) * (1 - T.MathUtils.smoothstep(minute, 36, 38))
  const wet = T.MathUtils.smoothstep(minute, 28, 33) * (1 - T.MathUtils.smoothstep(minute, 42, 56))
  rain.value = mode === 'rain' ? 0.59 : mode === 'auto' ? 0.59 * falling : 0
  wetness.value = mode === 'rain' ? 1 : mode === 'wet' ? 0.91 : mode === 'auto' ? wet : 0
}

// A puddle on a curved deck needs the local tangent plane. Keep the lower
// pavement as the reflector when looking out from the tram underpass.
export function pavementPlane(x, y, z, result) {
  if (onNorthDeck(x, z)) {
    const u = northAlong(x, z)
    const h = northHeight(u) + 0.022
    if (y > h) {
      const slope = northGrade(u)
      const a = northArch.nx * slope,
        b = northArch.nz * slope
      return result.set(-a, 1, -b, a * x + b * z - h).multiplyScalar(1 / Math.hypot(1, slope))
    }
  }
  const b = bridgeAt(x, z)
  const height = b ? bridgeHeight(b, x) + 0.022 : -Infinity
  if (!b || y <= height) return result.set(0, 1, 0, -terrainAt(x, z))
  const pitch = (bridgeHeight(b, x + 0.25) - bridgeHeight(b, x - 0.25)) * 2
  return result.set(-pitch, 1, 0, pitch * x - height).multiplyScalar(1 / Math.hypot(1, pitch))
}

export function roadReflections(renderer, scene, land, lake, own) {
  streetMirror.uMirrorMix.value = 0
  streetMirror.uStreetImage.value = null
  if (!renderer.extensions.has('EXT_color_buffer_float')) return () => {}
  const probe = new Reflector(new T.PlaneGeometry(1, 1), {
    textureWidth: 768,
    textureHeight: 448,
    clipBias: 0.001,
    multisample: 0,
  })
  own(probe)
  own(probe.geometry)
  own({
    dispose() {
      streetMirror.uStreetImage.value = null
    },
  })
  const normal = new T.Vector3(),
    front = new T.Vector3(0, 0, 1)
  const plane = new T.Vector4()
  const rt = probe.getRenderTarget()
  rt.texture.generateMipmaps = true
  rt.texture.minFilter = T.LinearMipmapLinearFilter
  const inverse = new T.Matrix4(),
    vp = new T.Matrix4(),
    last = new T.Matrix4()
  let refreshed = -Infinity,
    lastRain = -1,
    lastSky = -1
  return (camera, quality, showroom, particles) => {
    const { x, y, z } = camera.position
    pavementPlane(x, y, z, plane)
    const level = -(plane.x * x + plane.z * z + plane.w) / plane.y
    const u = streetMirror
    if (quality === 'low' || showroom || wetness.value < 0.12 || y - level > 24 || y - level < 0.08) {
      u.uMirrorMix.value = 0
      u.uStreetImage.value = null
      return
    }
    camera.updateMatrixWorld()
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const now = performance.now()
    const sky = scene.environmentIntensity
    if (
      u.uMirrorMix.value > 0 &&
      vp.equals(last) &&
      lastRain === rain.value &&
      lastSky === sky &&
      now - refreshed < 42
    )
      return
    lastRain = rain.value
    lastSky = sky
    last.copy(vp)
    refreshed = now
    const width = quality === 'high' ? 896 : 512
    const h = Math.max(320, Math.min(830, Math.round(width / camera.aspect)))
    rt.setSize(width, h)
    // Exclude both receiving surfaces from this pass. A lake-only camera
    // below street level would make wheels and kerbs float in the puddles.
    probe.position.set(x, level, z)
    probe.quaternion.setFromUnitVectors(front, normal.set(plane.x, plane.y, plane.z))
    // The bridge surfaces remain visible to the probe. They must not
    // sample the very render target being written by this pass.
    u.uMirrorMix.value = 0
    u.uStreetImage.value = null
    probe.updateMatrixWorld()
    const showRain = particles?.visible
    const showLand = land.visible,
      showLake = lake.visible
    land.visible = lake.visible = false
    if (particles) particles.visible = false
    try {
      probe.onBeforeRender(renderer, scene, camera)
      u.uStreetImage.value = rt.texture
      u.uStreetProject.value.multiplyMatrices(
        probe.material.uniforms.textureMatrix.value,
        inverse.copy(probe.matrixWorld).invert(),
      )
      u.uMirrorPlane.value.copy(plane)
      u.uMirrorMix.value =
        T.MathUtils.smoothstep(wetness.value, 0.12, 0.67) * (1 - T.MathUtils.smoothstep(y - level, 10, 24))
    } finally {
      land.visible = showLand
      lake.visible = showLake
      if (particles) particles.visible = showRain
    }
  }
}

// Directly reflected skylight at grazing angles, changing from a broad wet
// sheen on rough aggregate to a near specular reflection in shallow pools.
export const reflectionUniforms = `
uniform float uMirrorMix;
uniform vec4 uMirrorPlane;
uniform sampler2D uStreetImage;
uniform mat4 uStreetProject;
float planeGap(vec3 at) { return abs(dot(uMirrorPlane,vec4(at,1.))); }
`
export const wetFinish = `
  if(uMirrorMix>.001 && film>.001 && cameraPosition.y>vGround){
    vec3 wp=vec3(vSite.x,vGround,vSite.y);
    vec3 eye=cameraPosition-wp;
    float dist=length(eye);
    eye/=dist;
    float blur=smoothstep(.068,.375,paveRough);
    // Project a point along the reflected ray. A screen-space XZ offset
    // would rotate the distortion with the viewer, even on a still puddle.
    vec2 slope=surfaceUp.xz-uMirrorPlane.xz;
    vec3 n=normalize(uMirrorPlane.xyz+vec3(slope.x,0.,slope.y)*(.72-.57*blur));
    vec3 ray=reflect(-eye,n);
    vec4 reflected=uStreetProject*vec4(wp+ray*min(22.,dist*.84),1.);
    vec2 at=reflected.xy/max(.001,reflected.w);
    float attenuation=1.-smoothstep(.055,.70,planeGap(wp));
    vec2 border=min(at,1.-at);
    attenuation*=smoothstep(.001,.024+.016*blur,min(border.x,border.y));
    if(attenuation>.001){
      float fresnel=pow(1.-clamp(dot(eye,n),.0,1.),4.3);
      vec3 image=textureLod(uStreetImage,at,.12+blur*4.25+.51*uRain).rgb;
      float coat=mix(.06,.978,fresnel)*mix(.41,1.,pool);
      outgoingLight=mix(outgoingLight,image*vec3(.92,.965,.99),film*coat*attenuation*uMirrorMix);
    }
  }
  #include <opaque_fragment>
`

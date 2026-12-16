import * as T from 'three'
import { dusk } from './daylight.js'

// Paper shades catch the sun during the day. The same civil-time uniform
// that lights the windows drives the silk and the soft spill under it.
export function lampPaper() {
  const mat = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.night = dusk
    shader.vertexShader =
      'varying float lampY;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nlampY=position.y;')
    shader.fragmentShader =
      'uniform float night; varying float lampY;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        float ribs = 1. - .15 * smoothstep(.57, .93, cos(lampY*150.)) * (1. - smoothstep(.004, .026, fwidth(lampY)));
        outgoingLight = (outgoingLight + night * (diffuseColor.rgb * vec3(3.45,4.2,3.1) + vec3(.13,.045,.003))) * ribs;
        #include <opaque_fragment>
      `,
      )
  }
  mat.customProgramCacheKey = () => 'quay-lamp'
  return mat
}

// Half ellipses end at the planking or the facade. This is one draw per
// section, independent of the number of lanterns and the shadow settings.
export function lamplight() {
  const mat = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexColors: true,
    blending: T.AdditiveBlending,
    forceSinglePass: true,
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.night = dusk
    shader.vertexShader =
      'varying vec2 spill;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nspill=uv;')
    shader.fragmentShader =
      'uniform float night; varying vec2 spill;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        diffuseColor.a *= night * .49 * pow(max(0., 1. - dot(spill,spill)), 2.5);
        #include <opaque_fragment>
      `,
      )
  }
  mat.customProgramCacheKey = () => 'quay-spill'
  return mat
}

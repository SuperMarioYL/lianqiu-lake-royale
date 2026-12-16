import * as T from 'three'
import { enamel, glass, lampFinish, reflective, trimFinish } from './car-finishes.js'
import { wetness } from './rainlight.js'

const paints = [
  [0xf6f6f1, 0xc78940],
  [0x046d8c, 0x95e3e6],
  [0xf3623b, 0xfee1ad],
  [0x16564f, 0xc0d868],
]

function lacquer(color) {
  const material = enamel(color, T.DoubleSide)
  const compile = material.onBeforeCompile
  material.customProgramCacheKey = () => 'r1-lacquer'
  material.onBeforeCompile = (program, renderer) => {
    compile(program, renderer)
    program.uniforms.bikeWet = wetness
    program.vertexShader =
      'varying vec3 vPanel;\n' +
      program.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPanel=position;')
    program.fragmentShader =
      'varying vec3 vPanel; uniform float bikeWet;\n' +
      program.fragmentShader
        .replace(
          '#include <clearcoat_normal_fragment_maps>',
          `
        #include <clearcoat_normal_fragment_maps>
        #ifdef USE_CLEARCOAT
          // Water follows the panel, not the screen. Resolve individual
          // beads only in the foreground. Far away just lower roughness.
          vec2 q=vec2(vPanel.x+vPanel.z*.738,vPanel.y-vPanel.z*.591)*105.;
          vec2 span=fwidth(q);
          float amount=bikeWet*(1.-smoothstep(.14,.52,max(span.x,span.y)));
          if(amount>.001) {
            vec3 seed=fract(floor(q).xyx*vec3(.197,.117,.169));
            seed+=dot(seed,seed.yxz+19.37);
            vec3 h=fract((seed.xyy+seed.zxx)*seed.yzx);
            vec2 offset=fract(q)-(.27+.46*h.xy);
            float radius=.05+h.z*h.z*.18;
            float cover=1.-smoothstep(.4*radius,radius+.18*max(span.x,span.y),length(offset));
            clearcoatNormal=normalize(clearcoatNormal+vec3(offset,.0)*amount*cover*1.12);
          }
        #endif
      `,
        )
        .replace(
          '#include <lights_physical_fragment>',
          `
        #include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoatRoughness*=1.-.29*bikeWet;
        #endif
      `,
        )
  }
  return material
}

const dark = reflective(
  new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.16,
    side: T.DoubleSide,
  }),
)
const shade = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.48,
  metalness: 0.25,
  side: T.DoubleSide,
})

function shadowMaterial() {
  const w = 96,
    h = 176,
    pixels = new Uint8Array(w * h * 4)
  for (let i = 0; i < h; i++)
    for (let j = 0; j < w; j++) {
      const z = (0.5 - i / (h - 1)) * 2.64,
        x = (j / (w - 1) - 0.5) * 1.33
      const under = Math.exp(-(x ** 2 / 0.093 + z ** 2 / 0.608))
      const end = (Math.abs(z) - 0.73) ** 2
      const contact = Math.exp(-(x ** 2 / 0.008 + end / 0.022))
      const fade = Math.max(0, 1 - (z / 1.32) ** 8)
      pixels[(i * w + j) * 4 + 3] = Math.min(239, fade * (176 * under + 211 * contact))
    }
  const map = new T.DataTexture(pixels, w, h)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  return new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
}

export const footprint = new T.PlaneGeometry(1.33, 2.64).rotateX(-Math.PI / 2)
export const contact = shadowMaterial()

export function bikeFinishes(index) {
  const [coat, stripe] = paints[index % paints.length]
  return {
    shell: lacquer(coat),
    accent: lacquer(stripe),
    detail: dark,
    trim: trimFinish,
    glazing: glass,
    distant: shade,
  }
}

// Seven-segment speed readout and illuminated graduations use the same
// geometry as the dynamic running lights, without another texture or pass.
const glyphs = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111]
export function runningLights() {
  const material = lampFinish()
  const original = material.onBeforeCompile
  const display = new T.Vector4(63, 63, 0, 0)
  const indicators = new T.Vector2()
  material.customProgramCacheKey = () => 'r1-running-lights'
  material.onBeforeCompile = (shader, renderer) => {
    original(shader, renderer)
    shader.uniforms.speedDisplay = { value: display }
    shader.uniforms.signals = { value: indicators }
    shader.vertexShader =
      `
      attribute float segment;
      uniform vec4 speedDisplay;
      uniform vec2 signals;
      varying float vGlow;
    ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vGlow=1.;
      if (segment>14.5){
        vGlow=segment-15.<speedDisplay.z ? 1.24 : .09;
      } else if(segment>.5){
        float mask=segment<7.5 ? speedDisplay.x : speedDisplay.y;
        float bit=mod(segment-1.,7.);
        float lit=mod(floor(mask/exp2(bit)),2.);
        vGlow=mix(.03,1.42,lit);
      } else if(segment==-1.){
        vGlow=position.x>0. ? signals.y : signals.x;
      } else if(segment==-2.){
        vGlow=.64+1.75*speedDisplay.w;
      }
    `,
      )
    shader.fragmentShader =
      'varying float vGlow;\n' +
      shader.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb*=min(1.,vGlow);')
        .replace(
          '#include <lights_physical_fragment>',
          'totalEmissiveRadiance*=vGlow;\n#include <lights_physical_fragment>',
        )
  }
  let signalTime = 0
  function update(dt, active, speed, steer, braking) {
    const kph = Math.min(99, Math.round(speed * 3.6))
    display.set(glyphs[Math.floor(kph / 10)], glyphs[kph % 10], 1 + (kph * 17) / 90, braking)
    material.emissiveIntensity = active ? 1.23 : 0.37
    const turning = active && Math.abs(steer) > 0.22
    signalTime = turning ? (signalTime + dt) % 0.82 : 0
    const blink = signalTime < 0.39 ? 2.05 : 0.07
    indicators.set(turning && steer < 0 ? blink : 0.18, turning && steer > 0 ? blink : 0.18)
  }
  return { material, update }
}

import { dusk } from './sky-state.js'
import * as T from 'three'
import { rain, wetness } from './rainlight.js'
import { finishes } from './surfaces.js'

// The sky, directional source, atmospheric scattering and water share the
// same azimuth. Time is Beijing civil time; hour presets are for the tour.
export { dusk }
export const amber = { value: 0 }
export const sunDirection = { value: new T.Vector3(0.47, 0.63, -0.69).normalize() }
export const skyShift = { value: 0 }
const hours = { day: 10, golden: 6.7, blue: 5.9, night: 21 }
const vertex = `
varying vec3 ray;
void main(){
  ray=position;
  gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.0)).xyww;
}`
const fragment = `
varying vec3 ray;
uniform sampler2D sky,lowSun;
uniform float night,gold,shift,showers;
uniform vec3 lightDir,air;
const float pi=3.14159265;
// Preserve the hue of bright clouds. The disc is added separately, so a
// second copy of the HDR sun cannot flood the bloom buffer.
vec3 clouds(vec3 c){
  float peak=max(c.r,max(c.g,c.b));
  return c/(1.+.34*max(0.,peak-.94));
}
void main(){
  vec3 dir=normalize(ray);
  float u=.5+atan(dir.z,dir.x)/(2.*pi)+shift;
  float glow=clamp(dot(dir,lightDir),0.,1.);
  float facing=clamp(dot(dir.xz,lightDir.xz)/max(.0001,length(dir.xz)*length(lightDir.xz)),0.,1.);
  // Map the two measured radiance peaks onto the same sun. Pin the
  // horizon and zenith so a low sun never pulls terrain out of the HDRI.
  float elevation=asin(clamp(dir.y,0.,1.));
  float pitch=clamp(asin(clamp(lightDir.y,-1.,1.)),.025,.5*pi-.025);
  float tilt=min(elevation/pitch,(.5*pi-elevation)/(.5*pi-pitch))*pow(facing,4.);
  float dayY=elevation+(.83755-pitch)*tilt;
  float lateY=elevation+(.08283-pitch)*tilt*(1.-smoothstep(.64,.98,night));
  vec3 daySky=texture2D(sky,vec2(u+.09473,.5+max(.003,dayY/pi))).rgb;
  vec3 evening=texture2D(lowSun,vec2(u+.11279,.5+max(.003,lateY/pi))).rgb;
  float haze=pow(clamp(1.-dir.y,0.,1.),10.);
  float heat=pow(facing,3.)*haze;
  vec3 daylight=clouds(daySky*vec3(.82,.955,1.07));
  vec3 late=clouds(evening*mix(vec3(.52,.55,.595),vec3(.86,.61,.39),max(haze,pow(glow,5.))));
  vec3 col=mix(daylight,late,gold);
  float twilight=smoothstep(.0,.70,night);
  vec3 nightClouds=clouds(evening);
  float gradient=smoothstep(.0,.44,dir.y);
  vec3 blue=mix(vec3(.039,.094,.225),vec3(.012,.049,.141),gradient);
  blue+=nightClouds*vec3(.035,.059,.105);
  vec3 moon=vec3(.002,.006,.021)+nightClouds*vec3(.014,.032,.069);
  col=mix(col,mix(blue,moon,smoothstep(.60,1.,night)),twilight);
  col*=mix(vec3(1.),vec3(.40,.47,.56),showers*(1.-pow(glow,8.)));
  col+=vec3(.28,.096,.037)*heat*4.*night*(1.-night);
  col=mix(air,col,smoothstep(0.,.066,dir.y)*(1.-.72*haze));
  vec3 solar=mix(vec3(1.,.93,.86),vec3(1.,.759,.477),gold);
  // A sun of finite angular radius sits inside the broader aerosol glow.
  // Desaturate the sunlit cloud margin before adding the bright core.
  float radius=length(dir-lightDir);
  float pixel=max(.00008,fwidth(radius));
  float disc=1.-smoothstep(.0053-pixel,.0053+pixel,radius);
  float halo=pow(glow,18.)*.12+pow(glow,190.)*.54+pow(glow,1440.)*.95;
  float transmission=(1.-twilight)*(1.-showers*.49)*smoothstep(0.,.038,dir.y);
  col*=1.-.139*gold*showers*(1.-pow(glow,116.));
  col+=transmission*(solar*halo+vec3(1.,.947,.868)*disc*24.);
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`
export function daylight(scene, view, sun, sky) {
  const dome = new T.Mesh(
    new T.SphereGeometry(1, 48, 24),
    new T.ShaderMaterial({
      uniforms: {
        sky: { value: sky },
        lowSun: { value: finishes.evening },
        night: dusk,
        gold: amber,
        lightDir: sunDirection,
        shift: skyShift,
        showers: rain,
        air: { value: scene.fog.color },
      },
      vertexShader: vertex,
      fragmentShader: fragment,
      side: T.BackSide,
      depthWrite: false,
    }),
  )
  dome.renderOrder = -500
  dome.frustumCulled = false
  scene.background = null
  scene.add(dome)
  const hemi = scene.children.find((o) => o.isHemisphereLight),
    nearSun = view.children.find((o) => o.isDirectionalLight)
  const noon = new T.Color(0xfff1d9),
    cool = new T.Color(0x90b8ff),
    sunrise = new T.Color(0xffb769)
  const air = new T.Color(0xb8cedc),
    haze = new T.Color(0x1c304e),
    mist = new T.Color(0xedd0a7),
    blue = new T.Color(0x4a688e)
  const skyLight = new T.Color(0xc9dfff),
    dawnLight = new T.Color(0xb5d3ff),
    bounce = new T.Color(0xd4b89f),
    warmBounce = new T.Color(0xe1aa78),
    nightBounce = new T.Color(0x8c8290)
  const { smoothstep, lerp, clamp } = T.MathUtils
  let lastAzimuth, lastPitch, lastGold, lastNight, water, showers
  // A camera match may pass { azimuth, pitch, gold, night }. Angles are
  // radians from +X toward +Z and above the horizon. Both mixes are 0–1.
  return function update(clock, mode = 'auto') {
    let azimuth, pitch, gold, night
    if (
      mode &&
      typeof mode === 'object' &&
      Number.isFinite(mode.azimuth) &&
      Number.isFinite(mode.pitch) &&
      Number.isFinite(mode.gold) &&
      Number.isFinite(mode.night)
    ) {
      azimuth = mode.azimuth
      pitch = mode.pitch
      gold = clamp(mode.gold, 0, 1)
      night = clamp(mode.night, 0, 1)
    } else {
      const local = (clock / 3600000 + 8) % 24
      const hour = Object.hasOwn(hours, mode) ? hours[mode] : Math.floor(local * 30) / 30
      const distance = Math.min(hour, 24 - hour)
      night = 1 - smoothstep(distance, 5.4, 6.65)
      gold = 1 - smoothstep(distance, 6.75, 8.5)
      azimuth = night > 0.995 ? -1.12 : clamp((hour - 12) * 0.246, -1.32, 1.32)
      const sunPitch = lerp(0.838, 0.185, gold) - 0.091 * smoothstep(night, 0, 0.64)
      pitch = lerp(sunPitch, 0.78, smoothstep(night, 0.68, 1))
    }
    if (
      lastAzimuth === azimuth &&
      lastPitch === pitch &&
      lastGold === gold &&
      lastNight === night &&
      water === wetness.value &&
      showers === rain.value
    )
      return false
    lastAzimuth = azimuth
    lastPitch = pitch
    lastGold = gold
    lastNight = night
    water = wetness.value
    showers = rain.value
    sunDirection.value.set(
      Math.cos(pitch) * Math.cos(azimuth),
      Math.sin(pitch),
      Math.cos(pitch) * Math.sin(azimuth),
    )
    skyShift.value = -azimuth / (Math.PI * 2)
    amber.value = gold * (1 - night)
    dusk.value = night
    const twilight = smoothstep(night, 0, 0.7)
    scene.fog.color
      .copy(air)
      .lerp(mist, gold)
      .lerp(blue, twilight)
      .lerp(haze, smoothstep(night, 0.6, 1))
    sun.color.copy(noon).lerp(sunrise, gold).lerp(cool, twilight)
    const key = (4.12 + 1.22 * gold) * (1 - night) ** 2 + 0.48 * night
    sun.intensity = key * (1 - 0.34 * showers) * smoothstep(pitch, -0.02, 0.055)
    // Stronger sky/ground separation models the open sky above a shaded
    // street. The lower hemisphere carries warm reflected masonry light.
    hemi.color.copy(skyLight).lerp(dawnLight, gold).lerp(cool, night)
    hemi.groundColor.copy(bounce).lerp(warmBounce, gold).lerp(nightBounce, twilight)
    hemi.intensity = (1 - 0.13 * gold) * (1 - night) * (1 - 0.12 * showers) + 0.43 * night
    scene.environmentIntensity = (0.425 - 0.11 * gold) * (1 - night) + 0.104 * night
    nearSun.intensity = 1.87 - 1.11 * night
    nearSun.color.copy(sun.color)
    view.environmentIntensity = 0.47 - 0.24 * night
    return true
  }
}

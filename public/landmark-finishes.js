import { dusk } from './daylight.js'
import * as T from 'three'

// UVs here count rooms, not individual glass panes. Follow the ray through a
// room-sized box to get parallax on its back wall, ceiling lights and columns.
// All inputs except the campus reflection probe are local to the surface.
const interior = /* glsl */ `
uniform float night;
varying vec2 vBay;
float baySeed(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
float bandAA(float s, float radius, float aa){
  return 1.-smoothstep(radius-aa,radius+aa,abs(s));
}
vec3 behindGlass(vec2 uv, vec2 slope) {
  vec2 p=fract(uv);
  float seed=baySeed(floor(uv)+vec2(1.5,11.0));
  vec2 footprint=max(fwidth(uv),vec2(.0005));
  float aa=min(.15,max(footprint.x,footprint.y));
  float detail=1.-smoothstep(.014,.06,aa);
  // Positive z points into the room. The nearest wall clamps the sightline.
  vec2 depth=mix(p,1.-p,step(vec2(.0),slope))/max(abs(slope),vec2(.0001));
  float t=min(1.,min(depth.x,depth.y));
  vec2 hit=clamp(p+t*slope,0.,1.);
  float ceiling=step(depth.y,min(depth.x,1.))*step(.0,slope.y);
  float ground=step(depth.y,min(depth.x,1.))*(1.-step(.0,slope.y));
  float side=step(depth.x,min(depth.y,1.));
  float warm=smoothstep(.42,.94,seed);
  vec3 light=mix(vec3(.69,.85,1.),vec3(1.,.77,.48),warm);
  vec3 room=light*(.073+.093*seed);
  // A second row of glazing behind each gallery, with sills and spandrels.
  float walls=mix(hit.x,t,side);
  float reveal=bandAA(fract(walls*4.)-.5,.435,aa*3.5)*bandAA(hit.y-.55,.31,aa);
  room=mix(room,vec3(.057,.081,.098)+light*(.23*hit.y*hit.y),reveal);
  float jamb=bandAA(fract(walls*4.+.5)-.5,.043,aa*3.5)*bandAA(hit.y-.55,.31,aa);
  room*=1.-.76*jamb*detail;
  float pendant=bandAA(hit.y-.865,.009,aa)*bandAA(fract(hit.x*2.)-.5,.27,aa*2.);
  room+=light*pendant*(1.-side)*(.47+.61*seed)*detail;
  room*=1.-.55*side;
  float desk=bandAA(hit.y-.295,.02,aa)*bandAA(hit.x-.5,.32,aa);
  room*=1.-.62*desk*detail;
  float rib=bandAA(fract(hit.x*5.)-.5,.022,aa*4.);
  vec3 roof=light*(.27+.06*t-.095*rib*detail);
  float lamp=bandAA(fract(t*3.)-.5,.048,aa*2.)*bandAA(fract(hit.x*2.)-.5,.32,aa*2.);
  roof+=light*lamp*(1.10+.92*seed)*(.2+.8*detail);
  room=mix(room,roof,ceiling);
  room=mix(room,light*(.055+.07*t),ground);
  room*=.54+.46*smoothstep(.0,.2,t);
  // Half-drawn pale slats sit just behind selected panes.
  float shadeHeight=.89-.52*baySeed(floor(uv)+11.);
  float q=p.y+.025*slope.y;
  float blind=step(.68,seed)*smoothstep(shadeHeight-aa,shadeHeight+aa,q);
  #if defined(MEETING_HALL) || defined(OFFICE_LOGGIA)
    blind=0.;
  #endif
  vec3 slats=vec3(.31,.325,.30)*(.94+.18*sin(180.*q)*detail);
  room=mix(room,slats,blind*.93);
  float edge=min(min(p.x,1.-p.x),min(p.y,1.-p.y));
  return room*(.47+.53*smoothstep(.0,.054+aa,edge));
}
`

const coating = /* glsl */ `
{
  vec3 eye=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
  vec3 n=inverseTransformDirection(normal,viewMatrix);
  vec3 right=normalize(vec3(n.z+.00001,.0,-n.x));
  float facing=clamp(dot(n,eye),.0,1.);
  // Horizontal parallax follows the curve. Keep the virtual rooms upright.
  vec2 slope=-vec2(.85*dot(eye,right),1.5*eye.y)/(.41+facing);
  #ifdef MEETING_HALL
    // The gallery has two continuous floors. Bend the line of sight with
    // the shell, but keep the slab and room horizon horizontal.
    vec2 rooms=vBay*vec2(1.,2.);
    vec3 office=behindGlass(rooms,slope*vec2(.64,.9));
  #else
    vec3 office=behindGlass(vBay,slope);
  #endif
  vec3 ray=reflect(-eye,n);
  vec3 reflection=mix(vec3(.135,.19,.21),vec3(.52,.78,.98),smoothstep(-.05,.16,ray.y));
  #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
    vec3 campus=textureCubeUV(envMap,envMapRotation*ray,.098).rgb;
    reflection=mix(reflection,min(campus,vec3(1.8)),.88);
  #endif
  float tint=.86+.16*baySeed(floor(vBay)+3.4);
  vec3 coatingColor=mix(vec3(.62,.82,1.),vec3(.39,.91,.94),smoothstep(.012,.035,diffuseColor.g-diffuseColor.r));
  float reflectance=.35+.47*pow(1.-facing,3.);
  vec3 interiorTint=office*vec3(.83,.90,.98)+diffuseColor.rgb*.64;
  vec3 windowLight=office*mix(vec3(.17,.28,.42),vec3(3.6,2.,.79),step(.33,baySeed(floor(vBay)+.17)));
  interiorTint=mix(interiorTint,windowLight,night);
  #ifdef MEETING_HALL
    vec2 aa=max(.62*fwidth(rooms),vec2(.001));
    vec2 behind=rooms+slope*.14;
    vec2 p=fract(behind);
    float tube=bandAA(p.y-.81,.016,aa.y)*bandAA(p.x-.5,.38,aa.x);
    float returnTube=bandAA(p.y-.61,.011,aa.y)*bandAA(fract(behind.x*2.)-.5,.24,2.*aa.x);
    float slab=bandAA(vBay.y-.5,.024,.5*aa.y);
    float baluster=bandAA(fract(rooms.x*4.)-.5,.017,min(.3,4.*aa.x));
    float rail=bandAA(fract(rooms.y)-.21,.007,aa.y);
    float glazing=bandAA(fract(rooms.y)-.105,.105,aa.y);
    vec3 transmitted=vec3(.021,.187,.181)+office*vec3(.18,.54,.6);
    vec3 gallery=vec3(.012,.058,.065)+office*vec3(1.24,1.92,1.78);
    gallery+=vec3(1.75,2.41,2.47)*(tube+.38*returnTube);
    interiorTint=mix(transmitted,gallery,night);
    interiorTint*=1.-glazing*(.25+.37*baluster);
    interiorTint+=rail*vec3(.18,.26,.27);
    interiorTint=mix(interiorTint,vec3(.006,.014,.018),slab);
    coatingColor=vec3(.43,.89,.89);
    reflectance=(.32+.38*pow(1.-facing,3.))*(1.-.68*slab)*(1.-.53*night);
  #endif
  #ifdef OFFICE_LOGGIA
    // Office rows share a lighting circuit; only a few suites are dim.
    vec2 p=fract(vBay+slope*.105);
    vec2 aa=max(.52*fwidth(vBay),vec2(.001));
    float lit=smoothstep(.09,.31,baySeed(floor(vBay)+.17));
    float led=bandAA(p.y-.82,.028,aa.y)*bandAA(p.x-.5,.404,aa.x);
    float back=bandAA(p.y-.64,.012,aa.y)*bandAA(fract(p.x*2.)-.5,.32,aa.x*2.);
    vec3 warmWhite=mix(vec3(1.,.65,.35),vec3(1.,.88,.72),baySeed(floor(vBay)+8.2));
    vec3 indoor=warmWhite*(office*1.65+vec3(.098,.081,.062)+led*1.51+back*.56);
    vec3 daylight=office*vec3(.39,.51,.6)+vec3(.006,.02,.026);
    interiorTint=mix(daylight,mix(office*vec3(.17,.29,.38),indoor,lit),night);
    reflectance=(.31+.47*pow(1.-facing,3.))*(1.-night*.56);
    coatingColor=vec3(.39,.56,.62);
  #endif
  outgoingLight=mix(interiorTint,reflection*coatingColor*(1.-.87*night),reflectance)*tint+totalSpecular*.32;
}
`

export function exteriorGlass(style = 'standard') {
  const glass = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.15,
    metalness: 0.09,
  })
  if (style === 'meeting') glass.defines = { MEETING_HALL: 1 }
  if (style === 'office') glass.defines = { OFFICE_LOGGIA: 1 }
  glass.onBeforeCompile = (shader) => {
    shader.uniforms.night = dusk
    shader.vertexShader =
      'varying vec2 vBay;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvBay=uv;')
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', interior + '\nvoid main() {')
      .replace('#include <opaque_fragment>', coating + '\n#include <opaque_fragment>')
  }
  glass.customProgramCacheKey = () => 'campus-glazing-' + style
  return glass
}

// The narrow luminaires are physical strips in the model. Reuse their
// vertex colour for both the metal diffuser and the illuminated face.
export function trimLight() {
  const mat = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    // The diffusers sit only a few centimetres off the coping. Give them
    // one extra depth unit when seen from the opposite side of the lake.
    polygonOffset: true,
    polygonOffsetUnits: -1,
  })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.night = dusk
    shader.fragmentShader =
      'uniform float night;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        'outgoingLight *= .46 + 2.54 * smoothstep(.03,.82,night);\n#include <opaque_fragment>',
      )
  }
  mat.customProgramCacheKey = () => 'campus-cove-light'
  return mat
}

// Running bond and limestone courses. The same value field drives subtle
// relief, with mipmaps so that joints disappear gradually at street distance.
function courses(brick) {
  const size = 512,
    rgba = new Uint8ClampedArray(size * size * 4)
  const w = brick ? 64 : 256,
    h = brick ? 16 : 64
  let seed = 51386
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const tone = Array.from({ length: (size / w) * (size / h) }, rand)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const row = Math.floor(y / h),
        shifted = (x + ((row % 2) * w) / 2) % size
      const u = shifted % w,
        v = y % h,
        pitch = brick ? 1.5 : 2.5
      const joint = Math.min(u, v) < pitch + (rand() - 0.5) * 0.55
      const grain = (rand() - 0.5) * (brick ? 35 : 22)
      const value = tone[row * (size / w) + Math.floor(shifted / w)]
      const pigment = brick ? 157 + value * 90 : 219 + value * 27
      const bevel = v < 3 || u < 3 ? -21 : v > h - 2 || u > w - 2 ? 18 : 0
      const mineral = brick
        ? 0
        : 7 * Math.sin(x * 0.049 + Math.sin(y * 0.27) * 0.22) + 4 * Math.sin(y * 0.2 - x * 0.024)
      const base = joint ? (brick ? 101 : 131) : pigment + grain + bevel + mineral
      const i = (y * size + x) * 4
      rgba[i] = base
      rgba[i + 1] = base + (brick ? (joint ? 57 : (value - 0.5) * 27) : 0)
      rgba[i + 2] = base + (brick ? (joint ? 90 : (value - 0.5) * 45) : 0)
      rgba[i + 3] = 255
    }
  const map = new T.DataTexture(new Uint8Array(rgba.buffer), size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.anisotropy = 4
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

const patina = /* glsl */ `
{
  float s=vWall.x+.87*vWall.z;
  float y=vWall.y;
  float stripe=.5+.25*sin(5.77*s+.05*y)+.25*sin(17.2*s+.08*sin(y*2.));
  float fine=1.-smoothstep(.02,.18,fwidth(s));
  float wash=smoothstep(.50,.94,stripe)*(.6+.4*sin(y*.8+sin(s)));
  float base=1.-smoothstep(.0,1.65,y);
  float grit=.5+.5*sin(48.3*s+.12*y);
  diffuseColor.rgb*=1.-.22*base-.115*wash*fine-.058*grit*base*fine;
}
`
export function masonryFinish(brick = false) {
  const map = courses(brick)
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.87,
    map,
    bumpMap: map,
    bumpScale: brick ? 0.034 : 0.018,
  })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 vWall;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall=position;')
    shader.fragmentShader =
      'varying vec3 vWall;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + patina)
  }
  mat.customProgramCacheKey = () => 'campus-masonry'
  return mat
}

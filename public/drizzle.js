import * as T from 'three'
import { amber, dusk, sunDirection } from './daylight.js'
import { bankDistance, bridgeAt, bridgeHeight, bridges, bridgeZ, deckBounds, isLake } from './lake.js'
import { onCauseway, onRoad, trackGap } from './paths.js'
import { free, groundY } from './world.js'
import { northArch, northAlong, northGrade, northHeight, onNorthDeck } from './north-arch.js'
import { arcadeRoof } from './arcade-site.js'
import { terrainAt } from './terrain.js'

const waterY = -0.75
const budget = { high: 8000, medium: 6000, low: 3552 }

// A smaller, denser volume samples the few metres in front of the lens.
// Both volumes wrap outside their visible radius, even at maximum drift.
const close = { span: 17, flight: 1.1 }
const far = { span: 56, flight: 3 }
const spans = bridges.map((bridge) => ({ bridge, ...deckBounds(bridge) }))

// A negative age is time until contact. The bright tip, the rebound and
// the capillary waves all use the same world-space point of contact.
const shared = /* glsl */ `
  attribute vec4 strike;
  attribute float seed, flight;
  uniform float night, gold, strength;
  uniform vec3 sunDir;
  varying vec2 st;
  varying vec4 tint;
  vec3 rainLight(float backlit, float glint) {
    vec3 sky = mix(vec3(.76,.91,1.08),vec3(.93,.84,.74),gold);
    vec3 sun = mix(vec3(1.,.96,.84),vec3(1.,.65,.30),gold);
    vec3 lit = sky+sun*(backlit*1.62+glint*(1.1+1.78*backlit));
    vec3 moon = vec3(.245,.324,.45)*(1.+.66*backlit)+vec3(.79,.69,.53)*glint;
    return mix(lit,moon,night);
  }
`

const dropVertex =
  shared +
  /* glsl */ `
  uniform float pixels;
  attribute vec2 wind;
  varying float blur;
  void main() {
    float age = strike.w;
    float a = fract(seed*31.47), b = fract(seed*83.93);
    vec3 p = strike.xyz, velocity;
    float exposure, alpha, reach;
    if (age < 0.) {
      velocity = vec3(wind.x,-1.,wind.y)*(5.7+1.82*b);
      p += velocity*age;
      float height = -velocity.y*flight;
      float layer = max(0.,floor((cameraPosition.y-p.y)/height+.5));
      p.y += layer*height;
      float edge = 1.-smoothstep(.39,.50,abs(cameraPosition.y-p.y)/height);
      if (layer > 0.) edge *= smoothstep(0.,.18,-age);
      alpha = (.23+.27*a)*edge*(1.-smoothstep(.88,1.,-age/flight));
      exposure = .023+.022*seed+.021*smoothstep(.87,1.,b);
      reach = flight < 2. ? 5.8 : 21.;
    } else {
      // Secondary droplets travel only a few centimetres before falling back.
      float lift = .65+.62*a;
      vec2 v = vec2(cos(seed*6.2831853),sin(seed*6.2831853))*(.22+.41*b);
      p.xz += v*age;
      p.y += age*(lift-4.905*age);
      velocity = vec3(v.x,lift-9.81*age,v.y);
      alpha = (.50+.25*b)*(1.-smoothstep(.46,1.,age*4.905/lift));
      exposure = .028;
      reach = flight < 2. ? 6.2 : 13.;
    }

    vec3 ray = p-cameraPosition;
    float dist = max(.001,length(ray));
    ray /= dist;
    alpha *= smoothstep(.48,1.32,dist)*(1.-smoothstep(.55*reach,reach,dist));
    float backlit = pow(max(0.,dot(ray,sunDir)),9.);
    float peak = age < 0. ? -1.53*seed : .075;
    float sparkle = 1.-smoothstep(0.,age < 0. ? .115 : .041,abs(age-peak));
    float glint = sparkle*smoothstep(.48,.93,b);

    // The shutter trace follows the projected world velocity. Defocus
    // widens the closest traces and spreads their signal over more pixels.
    vec3 side = cross(velocity,ray);
    side *= inversesqrt(max(1.e-7,dot(side,side)));
    float depth = max(.001,-(viewMatrix*vec4(p,1.)).z);
    float metresPerPixel = depth*2./(pixels*projectionMatrix[1][1]);
    blur = age < 0. ? 1.-smoothstep(.65,3.65,dist) : 0.;
    float radius = (age < 0. ? 1.34+.41*b : 2.05)+4.3*blur*blur;
    vec3 tail = -velocity*min(exposure,112.*metresPerPixel/length(velocity));
    p += position.x*side*(radius*metresPerPixel) + (.5+.5*position.y)*tail;
    tint = vec4(rainLight(backlit,glint),alpha*strength/(1.+1.65*blur*blur));
    st = position.xy;
    gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
  }
`

const dropFragment = /* glsl */ `
  varying vec2 st;
  varying vec4 tint;
  varying float blur;
  void main() {
    float along = st.y*.5+.5;
    float tip = smoothstep(0.,.107+.14*blur,along);
    float feather = 1.-smoothstep(.28,1.,along);
    float dx = st.x*(1.+.33*along);
    float core = exp2(-7.1*dx*dx);
    float soft = exp2(-3.7*dx*dx);
    float line = mix(core,soft,.19+.58*blur);
    gl_FragColor = vec4(tint.rgb,tint.a*tip*feather*line);
    #include <colorspace_fragment>
  }
`

const ringVertex =
  shared +
  /* glsl */ `
  attribute vec2 grade;
  varying float progress, phase;
  varying vec2 direction;
  void main() {
    bool lake = strike.y < 0.;
    progress = strike.w;
    phase = seed*18.85;
    st = vec2(position.x,-position.y);
    vec2 offset = st*(lake ? .16+.13*seed : .077+.095*seed);
    vec3 p = strike.xyz+vec3(offset.x,.004+dot(grade,offset),offset.y);
    vec3 eye = cameraPosition-strike.xyz;
    float dist = max(.001,length(eye));
    eye /= dist;
    vec3 normal = normalize(vec3(-grade.x,1.,-grade.y));
    float reach = flight < 2. ? 6.6 : (lake ? 18. : 12.);
    float fade = (1.-smoothstep(.57*reach,reach,dist))*(1.-smoothstep(.12,1.,progress));
    float shine = pow(max(0.,dot(reflect(-eye,normal),sunDir)),12.);
    direction = eye.xz + .64*sunDir.xz;
    tint = vec4(rainLight(shine,0.),(.33+.23*seed)*fade*strength);
    gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
  }
`

const ringFragment = /* glsl */ `
  varying vec2 st, direction;
  varying vec4 tint;
  varying float progress, phase;
  void main() {
    float r = length(st);
    vec2 radial = st/max(r,.05);
    float grain = sin(dot(radial,vec2(7.,11.))+phase) * cos(st.y*16.-phase);
    float wave = r-(.045+progress*(1.42-.61*progress))+.018*grain;
    // At a grazing angle a whole crest can project onto a single row.
    // Integrate the bright face and the darker wake over that footprint.
    float width = min(.35,.028+.62*fwidth(r));
    float crest = 1.-smoothstep(0.,width,abs(wave));
    float wake = 1.-smoothstep(0.,width,abs(wave+.219));
    float trough = 1.-smoothstep(0.,width,abs(wave+.112));
    // Only short arcs reflect the bright part of the sky at any one time.
    float arc = dot(radial,direction)/max(.001,length(direction));
    float lobe = smoothstep(.09,.96,abs(arc)+grain*.25);
    float light = (crest+.31*wake*smoothstep(.17,.38,progress))*(.075+.92*lobe);
    light *= .84+.32*grain;
    float flash = (1.-smoothstep(.01,.21,r))*(1.-smoothstep(0.,.19,progress));
    float alpha = (light+.46*trough)*min(1.,.104/width)+flash;
    vec3 color = mix(tint.rgb,vec3(.009,.017,.024),.46*trough/(light+.46*trough+flash+.001));
    gl_FragColor = vec4(color,tint.a*alpha*(1.-smoothstep(.86,1.,r)));
    #include <colorspace_fragment>
  }
`

function batch(root, name, capacity, vector, uniforms, vertexShader, fragmentShader) {
  const g = new T.InstancedBufferGeometry()
  const data = new T.InstancedInterleavedBuffer(new Float32Array(capacity * 8), 8)
  data.setUsage(T.DynamicDrawUsage)
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('strike', new T.InterleavedBufferAttribute(data, 4, 0))
  g.setAttribute('seed', new T.InterleavedBufferAttribute(data, 1, 4))
  g.setAttribute('flight', new T.InterleavedBufferAttribute(data, 1, 5))
  g.setAttribute(vector, new T.InterleavedBufferAttribute(data, 2, 6))
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
  })
  const mesh = new T.Mesh(g, material)
  mesh.frustumCulled = false
  mesh.name = name
  root.add(mesh)
  let n = 0
  return {
    mesh,
    emit(p, age, seed, dx = p.wx, dz = p.wz) {
      const a = data.array
      a[n++] = p.x
      a[n++] = p.y
      a[n++] = p.z
      a[n++] = age
      a[n++] = seed
      a[n++] = p.volume.flight
      a[n++] = dx
      a[n++] = dz
    },
    flush() {
      g.instanceCount = n / 8
      mesh.visible = n > 0
      if (n) {
        data.clearUpdateRanges()
        data.addUpdateRange(0, n)
        data.needsUpdate = true
        n = 0
      }
    },
  }
}

// Seed by event, not by frame, so seeking the tour or changing quality
// leaves all surviving drops on their original trajectories.
function random(i) {
  i = Math.imul(i ^ (i >>> 16), 0x7feb352d)
  i = Math.imul(i ^ (i >>> 15), 0x846ca68b)
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296
}

// A downwind landing next to the viaduct can still have a flight path
// through its roof. Intersect the incoming line with the curved top before
// emitting either the streak or the hit underneath. The deck itself remains wet.
function sheltered(p) {
  // Intersect the slanted flight with the canopy plane, including drops
  // ending just outside the footprint but arriving from above the roof.
  const rise = arcadeRoof.h - p.y
  if (
    rise > 0 &&
    Math.abs(p.x - p.wx * rise - arcadeRoof.x) < arcadeRoof.w / 2 &&
    Math.abs(p.z - p.wz * rise - arcadeRoof.z) < arcadeRoof.d / 2
  )
    return true
  if (onNorthDeck(p.x, p.z, 3)) {
    const u = northAlong(p.x, p.z)
    const drift = p.wx * northArch.nx + p.wz * northArch.nz
    let rise = northHeight(u) + 0.022 - p.y
    for (let i = 0; i < 3; i++) rise = northHeight(u - drift * rise) + 0.022 - p.y
    if (rise > 0 && onNorthDeck(p.x - p.wx * rise, p.z - p.wz * rise)) return true
  }
  for (const { bridge: b, from, to } of spans) {
    if (p.x < from - 3 || p.x > to + 3 || Math.abs(p.z - bridgeZ(b, p.x)) > b.d / 2 + 4) continue
    let height = bridgeHeight(b, p.x) + 0.022 - p.y
    if (height <= 0) continue
    for (let i = 0; i < 2; i++) height = bridgeHeight(b, p.x - p.wx * height) + 0.022 - p.y
    if (height > 0 && bridgeAt(p.x - p.wx * height, p.z - p.wz * height) === b) return true
  }
  return false
}

function place(p, camera, period) {
  const { span, flight } = p.volume
  p.x += span * Math.round((camera.x - p.x) / span)
  p.z += span * Math.round((camera.z - p.z) / span)
  const { x, z } = p
  // Set the drift per metre of fall at birth. A gust moves across the
  // street without making in-flight drops slide when the wind changes.
  const arrival = (p.turn - p.phase) * period + flight
  const gust = Math.sin(0.91 * arrival + 0.056 * x - 0.074 * z)
  p.wx = 0.169 + 0.062 * gust + 0.049 * p.seed
  p.wz = -0.132 + 0.028 * gust - 0.061 * ((p.seed * 13.3) % 1)
  p.bridge = onNorthDeck(x, z) ? northArch : bridgeAt(x, z)
  const floor = groundY(x, z)
  p.y = floor < 0 ? waterY : floor
  if (p.bridge) p.y += 0.022
  else if (floor >= 0 && isLake(x, z) && onCauseway(x, z)) p.y += 0.014
  p.sheltered = !p.bridge && sheltered(p)
  p.splash = undefined
}

// Cache the tangent plane only for nearby hits. Sample the top of a bridge
// independently of the railway and the lower road crossing underneath.
function paved(p) {
  const { x, z, bridge } = p
  if (bridge === northArch) {
    const slope = northGrade(northAlong(x, z))
    p.dx = northArch.nx * slope
    p.dz = northArch.nz * slope
    return true
  }
  if (bridge) {
    if (Math.abs(z - bridgeZ(bridge, x)) > bridge.d / 2 - 0.25) return false
    p.dx = (bridgeHeight(bridge, x + 0.25) - bridgeHeight(bridge, x - 0.25)) * 2
    p.dz = 0
    return true
  }
  if (!free(x, z, 0.08) || trackGap(x, z) <= 1.95) return false
  if (!onRoad(x, z) && (isLake(x, z) || Math.abs(bankDistance(x, z) - 3.6) >= 1.62)) return false
  p.dx = (terrainAt(x + 0.1, z) - terrainAt(x - 0.1, z)) * 5
  p.dz = (terrainAt(x, z + 0.1) - terrainAt(x, z - 0.1)) * 5
  return true
}

export function buildDrizzle(scene) {
  const root = new T.Group()
  root.name = '练秋湖 · 细雨'
  root.visible = false
  scene.add(root)
  const uniforms = {
    night: dusk,
    gold: amber,
    sunDir: sunDirection,
    strength: { value: 0 },
    pixels: { value: 1 },
  }
  const viewport = new T.Vector4()
  const drops = []
  let spray, rings
  function update(seconds, camera, amount = 0, quality = 'high') {
    root.visible = amount > 0 && camera.near < 21
    if (!root.visible) return
    if (!spray) {
      rings = batch(root, '路面与湖面雨圈', budget.high, 'grade', uniforms, ringVertex, ringFragment)
      spray = batch(root, '斜雨与飞溅', budget.high * 3, 'wind', uniforms, dropVertex, dropFragment)
      spray.mesh.onBeforeRender = (renderer) => {
        uniforms.pixels.value = renderer.getCurrentViewport(viewport).w
      }
      spray.mesh.renderOrder = 1
    }
    const rain = Math.min(1, amount)
    uniforms.strength.value = 0.67 + 0.33 * rain
    const count = Math.round(budget[quality] * rain)
    const eye = camera.position
    for (let i = 0; i < count; i++) {
      const p = (drops[i] ??= { phase: random(i + 1), volume: i % 4 ? far : close })
      const { span, flight } = p.volume
      const period = flight + 0.64
      const time = seconds / period + p.phase
      const turn = Math.floor(time)
      if (turn !== p.turn) {
        const id = 3 * (turn * budget.high + i)
        p.turn = turn
        p.x = span * random(id)
        p.z = span * random(id + 1)
        p.seed = random(id + 2)
        place(p, eye, period)
      } else if (Math.abs(eye.x - p.x) > span / 2 || Math.abs(eye.z - p.z) > span / 2) {
        // Recycle only beyond the feathered perimeter, never in view.
        place(p, eye, period)
      }
      if (p.sheltered) continue
      const age = (time - turn) * period - flight
      if (age < 0) {
        spray.emit(p, age, p.seed)
        continue
      }
      // Only test for pavement at the instant of a nearby impact.
      const distance2 = (eye.x - p.x) ** 2 + (eye.y - p.y) ** 2 + (eye.z - p.z) ** 2
      if (p.volume === close && distance2 > 6.6 ** 2) continue
      if (p.y === waterY) {
        const life = 0.4 + 0.24 * p.seed
        if (distance2 < 18 ** 2 && age < life) rings.emit(p, age / life, p.seed, 0, 0)
      } else if (distance2 < 13 ** 2 && age < 0.38) {
        p.splash ??= paved(p)
        if (!p.splash) continue
        const life = 0.245 + 0.135 * p.seed
        if (distance2 < 12 ** 2 && age < life) rings.emit(p, age / life, p.seed, p.dx, p.dz)
        if (age > 0.26) continue
        spray.emit(p, age, p.seed)
        spray.emit(p, age, (p.seed + 0.43) % 1)
        if (p.seed > 0.66) spray.emit(p, age, (p.seed + 0.71) % 1)
      }
    }
    rings.flush()
    spray.flush()
  }
  return { root, update }
}

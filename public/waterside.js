import { streetMirror, reflectionUniforms, wetFinish, rain } from './rainlight.js'
import { amber, dusk, sunDirection } from './daylight.js'
import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { obstacles } from './world.js'
import { pointAt, ringRoad } from './paths.js'
import { shores, banksAt, bankCrossings, isWater, bridges, bridgeZ, roadBridges, deckY } from './lake.js'
import { lagoons } from './districts.js'
import { atlas, contactMap, streetsMap, pavingGrain, pavingGLSL } from './paving.js'
import { railCrossings, railPaint } from './rail-crossings.js'
import { fields } from './terrain.js'
import { arcade, arcadeRoof } from './arcade-site.js'
import { summitPaving } from './summit-garden.js'
import { finishes } from './surfaces.js'
const shoreline = shores.flat()
const atlasGLSL = `
vec2 contactUV(vec2 p) {
  return (p-vec2(${atlas.left}.,${atlas.top}.))/vec2(${atlas.w * atlas.metresPerPixel}.,${atlas.h * atlas.metresPerPixel}.);
}`
const waterY = -0.75

// A tile of aggregate built once, rather than one Voronoi search per pixel.
// R is grain relief, GB are its derivatives, A carries a second, much larger
// scale of damage. The wrapped border keeps height and normals continuous.
function aggregateMap() {
  const n = 512,
    mask = n - 1
  let state = 13881
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const height = Float32Array.from({ length: n * n }, () => 0.33 + 0.23 * rand())
  const rgba = new Uint8ClampedArray(n * n * 4)
  const pixel = (x, y) => (x & mask) + (y & mask) * n
  for (let k = 0; k < 17800; k++) {
    const x = rand() * n,
      y = rand() * n
    const rx = 0.67 + rand() ** 2 * 3.5,
      ry = rx * (0.48 + 0.64 * rand())
    const lift = (rand() - 0.39) * 0.75
    for (let j = Math.floor(y - ry); j <= y + ry; j++)
      for (let i = Math.floor(x - rx); i <= x + rx; i++) {
        const d = ((i - x) / rx) ** 2 + ((j - y) / ry) ** 2
        if (d < 1) height[pixel(i, j)] += lift * (1 - d * d)
      }
  }
  // Fine incisions and branching fissures use different directional drift.
  for (let k = 0; k < 21; k++) {
    let x = rand() * n,
      y = rand() * n,
      a = rand() * Math.PI * 2
    const sharp = k >= 6,
      length = sharp ? 14 + rand() * 53 : 70 + rand() * 176
    for (let j = 0; j < length; j++) {
      if (j % 6 === 0) a += (rand() - 0.5) * (sharp ? 0.1 : 1.16)
      x += Math.cos(a)
      y += Math.sin(a)
      const i = pixel(Math.floor(x), Math.floor(y))
      const strength = Math.min(1, j * 0.13, 1 - j / length) * (0.67 + 0.33 * rand())
      rgba[i * 4 + 3] = Math.max(rgba[i * 4 + 3], (sharp ? 165 : 335) * strength)
      height[i] -= 0.08 * strength
    }
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = pixel(x, y)
      rgba[k * 4] = height[k] * 255
      rgba[k * 4 + 1] = 128 + (height[pixel(x - 1, y)] - height[pixel(x + 1, y)]) * 257
      rgba[k * 4 + 2] = 128 + (height[pixel(x, y - 1)] - height[pixel(x, y + 1)]) * 257
    }
  const tex = new T.DataTexture(new Uint8Array(rgba.buffer), n, n)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.anisotropy = 4
  tex.generateMipmaps = tex.needsUpdate = true
  return tex
}

// The same continuous fields drive the road wear and the landscaped paths.
const paving = /* glsl */ `
varying vec2 vSite;
varying float vGround;
${reflectionUniforms}
uniform sampler2D uContact, uAggregate, uRoad, uLanes, mGrass, nGrass;
uniform float night;
uniform float uPaveTime;
${atlasGLSL}
${pavingGLSL}
${summitPaving}
${railPaint}
// The platform sits under the barrel vault. One signed rectangle controls
// the limestone floor, the shelter from rain and the falloff of reflected light.
float gallery(vec2 p){
  vec2 d=abs(p-vec2(${arcadeRoof.x.toFixed(3)},${arcadeRoof.z.toFixed(3)}))
             -vec2(${(arcadeRoof.w / 2).toFixed(3)},${(arcadeRoof.d / 2).toFixed(3)});
  return 1.-smoothstep(-.06,.14,max(d.x,d.y));
}
vec3 pave(vec2 p, out float rough, out vec2 tilt, out float pool, out float film) {
  vec2 uv=contactUV(p);
  vec2 maskData=texture2D(uContact,uv).rg;
  float foundation=maskData.r;
  float shore=(maskData.g-.5)*40.;
  vec4 route=texture2D(uRoad,uv);
  vec3 edgeDist=(route.rgb*255.-vec3(180.,128.,128.))/vec3(20.,14.,14.);
  vec4 markings=texture2D(uLanes,uv);
  float median=(markings.r*255.-128.)/48.;
  float kind=(markings.g*255.-128.)/127.;
  float avenue=step(0.,kind);
  float zebraEdge=(markings.a*255.-128.)/32.;
  float track=abs(edgeDist.b+1.675);
  float east=1.-smoothstep(-640.,-520.,p.y);
  float curb=min(min(abs(shore-3.6)-1.7,edgeDist.g),edgeDist.r-2.45);
  float path=min(curb,1.45-foundation*30.);
  float aa=clamp(.55*fwidth(path),.002,.24);
  float roadAA=clamp(.55*fwidth(edgeDist.r),.002,.24);
  float footprint=max(fwidth(p.x),fwidth(p.y));

  vec2 q=turnPaving*p;
  vec4 land=texture2D(uGrain,p*.018);
  vec4 weather=texture2D(uGrain,q*.063);
  vec4 detail=texture2D(uGrain,p*.405);
  vec4 flecks=texture2D(uGrain,vec2(q.x,q.y*.23)*1.58);
  vec4 grit=texture2D(uAggregate,p*.61);
  vec4 crushed=texture2D(uAggregate,q*.251);
  float cuts=min(1.,crushed.a+.64*grit.a)*smoothstep(.35,.63,land.b);
  float pebble=.42*(grit.r-.47)+.28*(crushed.r-.47)+.21*(detail.a-.5)+.11*(detail.b-.5);
  vec2 grainSlope=(grit.gb-.5)*.33+transpose(turnPaving)*(crushed.gb-.5)*.21;
  float farView=smoothstep(.08,1.8,footprint);
  vec3 region=texture2D(uGrain,p*.0025+weather.rg*.008).rgb;
  float lawnMix=.31*land.r+.16*land.g+.14*detail.r+.08*detail.a+.31*region.b;
  vec3 lawn=mix(vec3(.028,.079,.024),vec3(.228,.352,.081),smoothstep(.23,.8,lawnMix));
  lawn*=.97+pebble*1.42+(.5-flecks.g)*.7;
  vec3 grassBase=texture2D(mGrass,p*.112).rgb;
  vec3 fineGrass=texture2D(mGrass,q*.269).rgb;
  lawn*=mix(.37+3.1*grassBase+fineGrass*1.63,vec3(.82,1.,.88),farView);
  lawn=mix(lawn,mix(vec3(.037,.106,.043),vec3(.145,.262,.075),region.b),farView*.78);
  lawn*=mix(1.,.81,1.-smoothstep(1.1,1.95,track));
  lawn*=1.-.22*band(path-.13,.1,aa+.05);

  Finish tile=flagstones(p);
  tile.color*=.885+pebble*.62+.14*weather.g+.095*detail.r;
  tile.color*=1.-.21*band(path+.115,.105,aa);
  float trim=abs(curb+.14);
  tile.color=mix(tile.color,vec3(.105,.129,.135)*(1.+pebble),band(trim,.12,aa));
  tile.color=mix(tile.color,vec3(.54,.47,.37),band(trim,.014,aa)*.65);
  float stone=1.-smoothstep(-aa,aa,path+(detail.b-.5)*.047);

  // Silt and damp gravel along the open bank, darkening at the water line.
  float gravel=east*(1.-smoothstep(.65,2.28,shore+.58*(weather.g-.5)));
  vec3 sand=mix(vec3(.217,.195,.152),vec3(.406,.376,.297),weather.r);
  sand*=.68+.62*crushed.r+.85*pebble;
  sand*=mix(.38,1.,smoothstep(.02,1.56,shore+.16*detail.b));

  Crossing ink=markingAt(p,track,vGround);
  float asphalt=max(1.-smoothstep(-roadAA,roadAA,edgeDist.r),stone*ink.pad);
  float permit=smoothstep(.10,.94,abs(kind))*smoothstep(.2,1.,edgeDist.b)*(1.-ink.reserve);
  Finish tar=asphaltFinish(p,edgeDist.r,median,route.a*6.,avenue,zebraEdge,permit,pebble,cuts,weather);
  float paint=max(ink.yellow,ink.white)*clamp(.92+.64*pebble-.19*cuts-.16*detail.a,.42,.98);
  tar.color=mix(tar.color,vec3(.126,.134,.135),.28*ink.pad);
  tar.color=mix(tar.color,mix(vec3(.85,.505,.041),vec3(.79,.784,.721),step(ink.yellow,ink.white)),paint);
  tar.slope*=1.-.32*paint;
  tar.roughness-=.143*paint;
  tar.depression-=.039*paint;
  float hard=max(stone,asphalt);
  Finish face;
  face.color=mix(mix(mix(lawn,sand,gravel),tile.color,stone),tar.color,asphalt);
  face.color*=1.-.22*band(edgeDist.r,.077,roadAA);
  face.roughness=mix(.92,mix(tile.roughness,tar.roughness,asphalt),hard);
  face.depression=mix(tile.depression,tar.depression,asphalt)+.019*cuts-.07*pebble;
  vec2 grassSlope=transpose(turnPaving)*(texture2D(nGrass,q*.34).rg-.5);
  face.slope=mix(grassSlope*.50,mix(tile.slope,tar.slope,asphalt),hard);
  face.slope+=grainSlope*mix(.46,1.,max(asphalt,gravel))+.036*(detail.gr-.5);

  summitGarden(p,footprint,edgeDist.g,tile,lawn,grassSlope,face,hard);

  // Derive grade from the triangle, not from its projected screen length.
  vec3 point=vec3(p.x,vGround,p.y);
  vec3 faceNormal=cross(dFdx(point),dFdy(point));
  float grade=length(faceNormal.xz)/max(1.e-8,abs(faceNormal.y));
  float flatness=1.-smoothstep(.016,.076,grade);
  waterFilm(face,hard,asphalt,land,weather,detail,flatness,pool,film);
  vec2 breeze=texture2D(uGrain,q*.155+uPaveTime*vec2(.008,-.009)).gb-.5;
  vec2 ripple=breeze*.006;
  if(uRain>.01 && pool>.03){
    vec2 cell=floor(p*1.82);
    float id=tileHash(cell);
    vec2 delta=fract(p*1.82)-(.34+.32*vec2(id,tileHash(cell+13.)));
    float age=fract(uPaveTime*1.25+id);
    float front=length(delta)-age*.29;
    float crest=sin(front*121.)*(1.-smoothstep(.0,.057,abs(front)));
    ripple+=delta/max(length(delta),.001)*crest*.048*(1.-age)*uRain*(1.-smoothstep(.01,.04,footprint));
  }
  float canopy=gallery(p);
  if(canopy>0.){
    float seam=min(abs(track-1.65),abs(track-2.07));
    vec3 floorColor=mix(vec3(.68,.63,.57),vec3(.86,.795,.695),tile.color*.67+.025);
    floorColor*=.93+.09*land.g+.13*pebble;
    floorColor*=1.-.38*band(seam,.023,aa);
    floorColor*=.90+.10*smoothstep(.56,1.83,track);
    face.color=mix(face.color,floorColor,canopy);
    face.slope=mix(face.slope,tile.slope*.16,canopy);
    face.roughness=mix(face.roughness,.34,canopy);
    pool*=1.-canopy;
    film*=1.-canopy;
  }
  tilt=mix(face.slope,ripple,pool);
  rough=face.roughness;
  return max(vec3(.002),face.color*(1.-foundation));
}

// Approximate local silhouettes with a few samples of the static height
// atlas. Only pixels inside actual pools pay for the extra lookups.
vec3 poolLight(vec3 sky, vec2 p, vec3 ray) {
  float d=1.0;
  for(int i=0;i<9;i++){
    vec2 uv = contactUV(p+ray.xz*d);
    vec2 object = textureLod(uContact,uv,.0).ba;
    float y = max(.02,ray.y)*d;
    if(object.x*63.75>y && (object.y<.8 || y>3.)) {
      vec3 wall = mix(vec3(.135,.079,.044),vec3(.24,.295,.32),object.y);
      if(object.y>.8) wall = vec3(.055,.104,.041);
      float weight = smoothstep(0.,1.4,object.x*63.75-y);
      return mix(sky,wall,weight);
    }
    d = d*1.43 + .6;
  }
  return sky;
}`

const loop = (ring) => new T.Shape(ring.map(([x, z]) => new T.Vector2(x, -z)))
function lakeOutline() {
  return lagoons.map(([edge, ...isles]) => {
    const shape = loop(edge)
    shape.holes = isles.map(loop)
    return shape
  })
}

function promenade(grain, contact, aggregate, time) {
  const mat = new T.MeshStandardMaterial({ roughness: 0.88 })
  const { routes, lanes } = streetsMap(obstacles)
  const railBoxes = railCrossings.map((s) => new T.Vector4(s.x, s.z, s.nx, s.nz))
  const roadSides = railCrossings.map((s) => new T.Vector4(s.sx, s.sz, s.half, Number(s.main)))
  mat.onBeforeCompile = (shader) => {
    const { paving: p, grass: g, asphalt: t } = finishes
    const textures = {
      uRoad: routes,
      uLanes: lanes,
      mPave: p.albedo,
      nPave: p.normal,
      aPave: p.arm,
      mGrass: g.albedo,
      nGrass: g.normal,
      mTar: t.albedo,
      nTar: t.normal,
    }
    for (const [name, value] of Object.entries(textures)) shader.uniforms[name] = { value }
    Object.assign(shader.uniforms, streetMirror)
    shader.uniforms.uRailBox = { value: railBoxes }
    shader.uniforms.uRoadSide = { value: roadSides }
    shader.uniforms.night = dusk
    shader.uniforms.uGrain = { value: grain }
    shader.uniforms.uContact = { value: contact }
    shader.uniforms.uAggregate = { value: aggregate }
    shader.uniforms.uPaveTime = time
    shader.vertexShader =
      'varying vec2 vSite; varying float vGround;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vSite = position.xz;vGround=position.y;',
      )
    shader.fragmentShader =
      paving +
      '\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      float paveRough,pool,film;
      vec2 paveSlope;
      diffuseColor.rgb *= pave(vSite,paveRough,paveSlope,pool,film);
      float canopy=gallery(vSite);
      if(canopy>0.){
        float span=cos((vSite.y-(${arcade.centerZ.toFixed(3)}))*6.2831853/${arcade.pitch.toFixed(2)});
        float crossTrack=abs(abs(vSite.x-(${arcade.midpoint.toFixed(3)}))-${arcade.lampOffset.toFixed(2)});
        float poolLight=exp(-.13*crossTrack*crossTrack)*(.81+.19*span);
        vec3 tint=mix(vec3(1.,.944,.87),vec3(1.,.606,.335),night);
        totalEmissiveRadiance+=canopy*tint*diffuseColor.rgb*(.34+.34*poolLight);
      }
      float lamp=texture2D(uLanes,contactUV(vSite)).b;
      float windowLight=texture2D(uContact,contactUV(vSite)).r;
      totalEmissiveRadiance+=night*vec3(1.,.57,.23)*(.046+diffuseColor.rgb*1.45)*(lamp*1.38+windowLight*.59);
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      vec3 base=inverseTransformDirection(normal,viewMatrix);
      vec3 surfaceUp = normalize(base+vec3(paveSlope.x,0.,paveSlope.y));
      normal = mat3(viewMatrix)*surfaceUp;
    `,
        )
        .replace('#include <opaque_fragment>', wetFinish)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = paveRough;')
        .replace(
          '#include <lights_fragment_maps>',
          `
      #include <lights_fragment_maps>
      #if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
        if(pool>.012 && (uMirrorMix<.96 || planeGap(vec3(vSite.x,vGround,vSite.y))>.12)) {
          vec3 r = reflect(normalize(vec3(vSite.x,vGround,vSite.y)-cameraPosition),surfaceUp);
          vec3 reflection = poolLight(radiance*1.71,vSite,r);
          radiance = mix(radiance,reflection,pool*.91);
        }
      #endif
      `,
        )
  }

  const outline = new T.Shape()
  outline.moveTo(-3600, -3600)
  outline.lineTo(-3600, 3600)
  outline.lineTo(3600, 3600)
  outline.lineTo(3600, -3600)
  outline.closePath()
  const ground = [outline]
  for (const [edge, ...isles] of lagoons) {
    outline.holes.push(loop(edge))
    for (const island of isles) ground.push(loop(island))
  }
  const land = new T.Mesh(new T.ShapeGeometry(ground, 1).rotateX(-Math.PI / 2), mat)
  const verts = [],
    indices = []
  for (const { from, to, halfWidth } of roadBridges) {
    for (let s = from; s <= to; s++) {
      const { x, z } = pointAt(ringRoad, s),
        a = pointAt(ringRoad, s - 0.8),
        b = pointAt(ringRoad, s + 0.8)
      const k = halfWidth / Math.hypot(b.x - a.x, b.z - a.z)
      const dx = (b.x - a.x) * k,
        dz = (b.z - a.z) * k,
        n = verts.length / 3
      verts.push(x - dz, 0.014, z + dx, x + dz, 0.014, z - dx)
      if (s > from) indices.push(n - 2, n, n - 1, n - 1, n, n + 1)
    }
  }
  const crossing = new T.BufferGeometry()
  crossing.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
  crossing.setIndex(indices)
  crossing.computeVertexNormals()
  const deck = new T.Mesh(crossing, mat)
  deck.receiveShadow = true
  land.add(deck)
  // Only non-flat cells need an overlay. Flat ground owns the shoreline
  // triangles, so the water outline and island holes keep their exact edge.
  for (const { left, top, w, h, step, y } of fields) {
    const pos = new Float32Array(w * h * 3),
      idx = []
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i
        pos[3 * k] = left + i * step
        pos[3 * k + 1] = y[k]
        pos[3 * k + 2] = top + j * step
        if (i + 1 === w || j + 1 === h || !(y[k] || y[k + 1] || y[k + w] || y[k + w + 1])) continue
        idx.push(k, k + w, k + 1, k + 1, k + w, k + w + 1)
      }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    const slope = new T.Mesh(g, mat)
    slope.receiveShadow = true
    slope.name = '园区缓坡'
    land.add(slope)
  }
  land.name = '滨湖环路'
  land.receiveShadow = true

  return land
}

// Approximate the bank with a cylindrical lookup built from the facades.
// Used for the low preset and devices without float render targets.
function bankTexture(buildings, center) {
  const w = 1024,
    h = 128
  const data = new Uint8Array(w * h * 4)
  const palette = {
    tower: 0xc7ae87,
    brick: 0xb5704c,
    glass: 0x658596,
    classic: 0xd8c9b2,
    lodge: 0x86664d,
    pearl: 0xc2d2d4,
    crescent: 0x608ea2,
  }
  const layers = buildings
    .map(({ x, z, w, d, h, style }) => {
      z -= center
      return {
        distance: Math.hypot(x, z),
        angle: Math.atan2(z, x),
        halfAngle: Math.atan2(Math.abs(w * z) + Math.abs(d * x), 2 * (x * x + z * z)),
        color: new T.Color(palette[style] ?? 0xa8aaa5),
        height: h,
      }
    })
    .sort((a, b) => a.distance - b.distance)

  for (let i = 0; i < w; i++) {
    const angle = (i / w - 0.5) * 2 * Math.PI
    const slices = layers.filter((b) => Math.cos(angle - b.angle) > Math.cos(b.halfAngle))
    const crown =
      4.3 + 0.85 * Math.sin(35 * angle) + 0.51 * Math.sin(71 * angle) + 0.23 * Math.cos(147 * angle)
    for (let j = 0; j < h; j++) {
      const y = j * 0.5
      const base = (j * w + i) * 4
      const building = slices.find((b) => b.height >= y)
      if (y < crown) {
        const s = 0.85 + 0.15 * Math.cos(angle * 59)
        data.set([22 * s, 42 * s, 22 * s, 255], base)
      } else if (building) {
        const { r, g, b } = building.color
        const k = i % 6 < 4 && j % 7 < 5 ? 112 : 194
        data.set([r * k, g * k, b * k, 255], base)
      }
    }
  }
  const tex = new T.DataTexture(data, w, h)
  tex.wrapS = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

const waterShader = {
  name: 'Lianqiu water',
  uniforms: {
    ...T.UniformsLib.fog,
    textureMatrix: { value: null },
    color: { value: null },
    tDiffuse: { value: null },
    uGrain: { value: null },
    uBank: { value: null },
    uEast: { value: null },
    uLive: { value: false },
    uTime: { value: 0 },
    uContact: { value: null },
  },
  vertexShader: /* glsl */ `
    #include <fog_pars_vertex>
    uniform mat4 textureMatrix;
    varying vec4 vReflect;
    varying vec3 vPoint;
    void main(){
      vPoint = (modelMatrix*vec4(position,1.)).xyz;
      vReflect = textureMatrix * vec4(position,1.);
      vec4 mvPosition = modelViewMatrix*vec4(position,1.);
      gl_Position = projectionMatrix*mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: /* glsl */ `
    #include <fog_pars_fragment>
    varying vec4 vReflect;
    varying vec3 vPoint;
    uniform sampler2D tDiffuse, uGrain, uBank, uEast, uContact;
    uniform mat4 textureMatrix;

    ${atlasGLSL}
    uniform vec3 sunDir;
    uniform bool uLive;
    uniform float night,gold;
    uniform float uTime,uRain;
    void crossing(inout vec3 sampleColor,inout float limit,vec2 p,vec3 ray,
                  float z,float halfWidth,float height,int spanID) {
      if(abs(ray.z)<.008) return;
      float t = (z-p.y)/ray.z;
      float x = abs(p.x+t*ray.x);
      if(t>0. && t<limit && x<halfWidth) {
        float elevation=spanID==1 ? 5.35+1.85*pow(max(0.,1.-x*x/2025.),2.) : spanID==2 ? height*(1.-smoothstep(0.,halfWidth-${bridges[2].landing.toFixed(1)},x)) : height;
        float y = t*ray.y+${waterY}-elevation;
        if(spanID==2) {
          float centre = clamp((80./7.)*round(x*(7./80.)),0.,240./7.);
          float u=(x-centre)/5.24;
          float rise = mix(height*(1.-smoothstep(0.,halfWidth-${bridges[2].landing.toFixed(1)},centre)),elevation,.25);
          float soffit = -.75+rise*sqrt(max(0.,1.-u*u))-elevation;
          if(y>soffit && y<.05) {
            sampleColor=mix(sampleColor,vec3(.68,.54,.36),smoothstep(soffit,soffit+.25,y));
            limit=t;
          }
          return;
        }
        if(y>-.52 && y<.76) {
          sampleColor = vec3(.52,.58,.59);
          limit = t;
        }
      }
      if(spanID==2) return;
      bool moon = spanID==0;
      float face = moon ? 6.09 : -sign(ray.z)*(${(bridges[1].d / 2 + 0.55).toFixed(2)}-.00393*pow(clamp(t*ray.y,0.,29.95),2.));
      t = (z+face-p.y)/ray.z;
      if(t<0. || t>limit) return;
      x = abs(p.x+t*ray.x);
      if(x>(moon ? 32.25 : 59.27)) return;
      float y = t*ray.y+${waterY};
      float arc = moon ? sqrt(max(0.,32.25*32.25-x*x))-7.9 : 29.95-32.68*x*x/(59.27*59.27);
      float blur = .11+min(.65,t*.0048);
      float strength = 1.-smoothstep(.64-blur,.64+blur,abs(y-arc));
      if(strength>.025) {
        vec3 metal=moon ? vec3(.04,.079,.17) : vec3(1.17,1.17,1.13);
        vec3 lit=moon?vec3(1.15,.48,2.3):vec3(1.51,1.25,.88);
        sampleColor=mix(sampleColor,mix(metal,lit,night),strength);
        limit = t;
      }
    }

    vec3 bank(vec2 p, vec3 ray) {
      vec2 r = ray.xz/max(length(ray.xz),.01);
      float len = .4;
      for(int i=0;i<8;i++) {
        float gap = (.5-textureLod(uContact,contactUV(p+r*len),0.).g)*40.;
        if(gap<.3) break;
        len += gap;
      }
      vec2 edge = p + r*len;
      float angle = atan(edge.y-75.,edge.x)/6.2831853 + .5;
      float range = (len+12.)/max(.01,length(ray.xz));
      float h = max(0.,ray.y)*range;
      float lod = 1.25+1.75*smoothstep(10.,85.,len);
      vec4 wall = textureLod(uBank,vec2(angle,h/64.),lod);
      if(edge.y< -445.) {
        float eastAngle = atan(edge.y+800.,edge.x)/6.2831853 + .5;
        vec4 distant = textureLod(uEast,vec2(eastAngle,h/64.),lod);
        wall = mix(distant,wall,smoothstep(-590.,-445.,edge.y));
      }
      vec3 sky = mix(vec3(.71,.832,.92),vec3(.124,.45,.71), smoothstep(.0,.78,ray.y));
      sky=mix(sky,vec3(.876,.558,.314),gold*(1.-smoothstep(0.,.7,ray.y)));
      vec3 col=mix(sky,wall.rgb,wall.a*.96)*(1.-.34*uRain);
      ${bridges.map((b, i) => `crossing(col,range,p-vec2(${b.x.toFixed(2)},0.),ray,${b.z.toFixed(2)},${(b.w / 2).toFixed(2)},${deckY(b.x, b.z).toFixed(2)},${i});`).join('\n      ')}
      return col;
    }
    void main() {
      vec2 p = vPoint.xz;
      float t = uTime;
      vec3 eye = cameraPosition-vPoint;
      float dist = length(eye);
      eye /= dist;
      float near=1.-smoothstep(14.,53.,dist);
      float footprint=max(length(dFdx(p)),length(dFdy(p)));
      float edge=(.5-texture2D(uContact,contactUV(p)).g)*40.;
      // A fine wind streak rides on longer, slower ripples. Filter each
      // scale by its screen footprint to keep the distant skyline legible.
      const mat2 turn=mat2(.882,.471,-.471,.882);
      vec2 q=turn*p;
      vec4 chop=texture2D(uGrain,q*vec2(.021,.049)+vec2(.006,-.01)*t);
      vec4 ripple=texture2D(uGrain,p.yx*vec2(.087,.062)+vec2(.022,.009)*t);
      vec4 wind=texture2D(uGrain,p*.013+vec2(.011,.002)*t);
      vec4 crest=texture2D(uGrain,q*vec2(.051,.235)+vec2(-.009,.035)*t);
      float micro=(1.-smoothstep(.038,.34,footprint))*near;
      float swell=(1.-smoothstep(.26,2.9,footprint))*(1.-smoothstep(36.,138.,dist));
      float shelter=.5+.5*smoothstep(.04,1.62,edge);
      vec2 slope=transpose(turn)*((chop.rg-.5)*vec2(.027,.048)*swell+
                                (crest.rg-.5)*vec2(.018,.049)*micro);
      slope+=(ripple.gr-.5)*.037*micro;
      slope+=(wind.bg-.5)*.011*(1.-smoothstep(1.4,8.,footprint));
      slope*=(.59+.84*wind.r)*(1.-.40*night)*shelter;
      slope+=((ripple.rb-.5)*.028*swell+(crest.gb-.5)*.066*micro)*uRain;
      vec3 n=normalize(vec3(slope.x,1.,slope.y));
      vec3 ray=reflect(-eye,n);
      float facing=clamp(dot(n,eye),0.,1.);
      // Oblique reflections stay sharp in the lee of the bank. Across the
      // open reach the long fetch scatters more of the daytime skyline.
      float fetch=smoothstep(12.,155.,dist)*smoothstep(1.,15.,edge);
      float fresnel=.068+(.792-.19*fetch*(1.-night))*pow(1.-facing,3.65);
      vec3 refl;
      if(uLive) {
        // textureMatrix expects coordinates before the lake's -90° X turn.
        // Project the perturbed ray there, fading its offset at screen edges
        // rather than dragging the last column of pixels across the water.
        vec4 delta=textureMatrix*vec4(ray.x,-ray.z,ray.y,0.);
        vec4 hit=vReflect+delta*min(42.,dist*.41);
        vec2 uv=vReflect.xy/vReflect.w;
        vec2 margin=min(uv,1.-uv);
        float limit=smoothstep(.0,.027,min(margin.x,margin.y));
        vec2 sampleUV=mix(uv,hit.xy/max(.001,hit.w),limit);
        float lod=.17+.8*uRain+.44*smoothstep(.38,2.3,footprint)+fetch*.65;
        sampleUV=clamp(sampleUV,.001,.999);
        refl=textureLod(tDiffuse,sampleUV,lod).rgb;
        // A narrow vertical scattering lobe elongates the station lights
        // without blurring the bank or spreading highlights horizontally.
        vec2 streak=vec2(0.,(.0018+.0064*fetch)*(.65+.8*chop.b));
        vec3 fringe=textureLod(tDiffuse,sampleUV+streak,lod+.75).rgb
                   +textureLod(tDiffuse,sampleUV-streak,lod+.75).rgb;
        refl=mix(refl,fringe*.5,(.15+.24*fetch+.18*night)*shelter);
      } else {
        vec3 reflected=reflect(-eye,normalize(vec3(slope.x*.57,1.,slope.y*.57)));
        refl=bank(p,reflected);
        vec3 haze=mix(vec3(.112,.171,.174),vec3(.31,.407,.421),wind.g);
        refl=mix(refl,haze,.07+.42*smoothstep(.39,3.75,footprint));
        refl*=mix(vec3(1.),vec3(.22,.21,.26),night);
      }

      float facingSun=clamp(dot(sunDir,ray),0.,1.);
      float sparkle=3.6*pow(facingSun,1550.)+.36*pow(facingSun,137.);
      vec3 glint=mix(vec3(1.,.939,.783),vec3(1.,.638,.31),gold)*sparkle;
      float shallow=1.-smoothstep(.18,3.85,edge+(chop.r-.5)*.61);
      float silt=.73+.19*wind.g+.13*ripple.b+.07*crest.a;
      vec3 body=mix(vec3(.034,.131,.159),vec3(.081,.17,.137)*silt,shallow);
      body+=vec3(.018,.023,.031)*fetch;
      body*=(.84+.195*wind.r+.106*chop.r)*(1.-night*.87);
      vec3 water=mix(body,refl*vec3(.765,.872,.883),fresnel);
      float sunlight=(1.-smoothstep(0.,.7,night))*smoothstep(-.02,.055,sunDir.y);
      water+=glint*sunlight*(1.-.72*uRain)*shelter;
      float lip=1.-smoothstep(.02,.17,abs(edge-.13+.11*(ripple.g-.5)));
      water+=vec3(.065,.078,.073)*lip*smoothstep(.42,.79,crest.b)*(1.-night);
      float bridge = ${bridges
        .map((b) => {
          const x = '(p.x-(' + b.x.toFixed(2) + '))'
          const slope = (bridgeZ(b, b.x + 40) - bridgeZ(b, b.x - 40)) / 80
          const z = b.bend
            ? '(' + b.z.toFixed(2) + '+' + x + '*(' + slope.toFixed(4) + '-.00185*' + x + '))'
            : b.z.toFixed(2)
          return (
            'max(abs(' +
            x +
            ')-' +
            (b.w / 2).toFixed(2) +
            ', abs(p.y-(' +
            z +
            '))-' +
            (b.d / 2).toFixed(2) +
            ')'
          )
        })
        .reduce((a, b) => 'min(' + a + ',' + b + ')')};
      water*=.62+.38*smoothstep(.0,1.15,bridge+.29);
      water*=.56+.44*smoothstep(.01,1.05,edge+.09*(ripple.g-.5));
      gl_FragColor = vec4(water,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
}

// Footprints stay in world space when a runner leaves the water. Draw just
// the expanding ring patches, instead of looping over all players per pixel.
function wakes(scene) {
  const capacity = 36
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 local;
      varying float age;
      void main(){
        local = 2.*uv-1.;
        age = instanceColor.r;
        gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 local;
      varying float age;
      void main(){
        float d = length(local);
        float front = .15+.79*(1.-pow(1.-age,1.5));
        float r = d-front+.012*sin(local.x*15.+age*3.)*sin(local.y*12.);
        float a = (1.-smoothstep(.0,.055,abs(r)))+.55*(1.-smoothstep(.0,.035,abs(r+.145)));
        gl_FragColor = vec4(.58,.90,.94,.66*a*(1.-age));
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(2.5, 2.5).rotateX(-Math.PI / 2), material, capacity)
  mesh.name = '水上涟漪'
  mesh.setColorAt(0, new T.Color(0))
  mesh.frustumCulled = false
  mesh.visible = false
  scene.add(mesh)
  const steps = new Map(),
    active = []
  const matrix = new T.Matrix4(),
    color = new T.Color()
  return (time, players = []) => {
    for (const p of players) {
      if (!p.alive || p.y > waterY || !isWater(p.x, p.z)) continue
      const prev = steps.get(p.id)
      if (!prev || Math.hypot(prev.x - p.x, prev.z - p.z) > 1.18) {
        const step = { x: p.x, z: p.z, born: time }
        if (active.length >= capacity) active.shift()
        active.push(step)
        steps.set(p.id, step)
      }
      steps.get(p.id).seen = time
    }
    for (const [id, s] of steps) if (s.seen !== time) steps.delete(id)
    let count = 0
    for (let i = active.length - 1; i >= 0; i--) {
      const s = active[i],
        age = (time - s.born) / 1.15
      if (age < 0 || age >= 1) {
        active.splice(i, 1)
        continue
      }
      mesh.setMatrixAt(count, matrix.makeTranslation(s.x, waterY + 0.019, s.z))
      mesh.setColorAt(count, color.setRGB(age, 0, 0))
      count++
    }
    mesh.visible = count > 0
    mesh.count = count
    if (count) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
  }
}

// Gold ginkgo fans collect in uneven drifts just inside the embankment.
function floatingLeaves(scene, time) {
  const leaf = new T.Shape()
  leaf.moveTo(0, -0.05)
  for (const [x, y] of [
    [-0.048, -0.004],
    [-0.056, 0.017],
    [-0.041, 0.034],
    [-0.013, 0.044],
    [0, 0.019],
    [0.016, 0.044],
    [0.041, 0.034],
    [0.056, 0.017],
    [0.048, -0.004],
  ])
    leaf.lineTo(x, y)
  leaf.closePath()
  const material = new T.MeshLambertMaterial({ side: T.DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDrift = time
    shader.vertexShader =
      'uniform float uDrift;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
        vec4 loc = instanceMatrix*vec4(transformed,1.);
        loc.xz += .088*sin(loc.zx*1.2+uDrift*vec2(.7,.9));
        loc.y += .007*sin(loc.x*2.+uDrift*3.);
        vec4 mvPosition = modelViewMatrix*loc;
        gl_Position = projectionMatrix*mvPosition;
      `,
      )
  }
  const mesh = new T.InstancedMesh(new T.ShapeGeometry(leaf).rotateX(-Math.PI / 2), material, 512)
  const colors = [0xffcd32, 0xe9911c, 0xfcb13d, 0xcb7124, 0xfbe369]
  const part = new T.Object3D(),
    tint = new T.Color()
  let seed = 282
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  let count = 0
  for (let i = 0; i < 32; i++) {
    const center = Math.floor(rnd() * shoreline.length)
    for (let j = 0; j < 16; j++) {
      const [edge, v] = shoreline[(center + Math.floor(rnd() * 8)) % shoreline.length]
      const z = v + rnd() - 0.5
      const [left, right] = banksAt(z)
      const x = edge + Math.sign((left + right) * 0.5 - edge) * (0.42 + 4 * rnd() ** 2)
      if (!isWater(x, z)) continue
      part.position.set(x, waterY + 0.018 + rnd() * 0.01, z)
      part.rotation.y = rnd() * Math.PI * 2
      part.scale.setScalar(0.61 + rnd() * 0.91)
      part.updateMatrix()
      mesh.setMatrixAt(count, part.matrix)
      mesh.setColorAt(count, tint.set(colors[count % colors.length]))
      count++
    }
  }
  mesh.count = count
  mesh.name = '漂浮银杏'
  scene.add(mesh)
}

export function addWaterfront(scene, buildings) {
  const grain = pavingGrain
  const contact = contactMap(buildings, obstacles)
  const aggregate = aggregateMap()
  const lake = new Reflector(new T.ShapeGeometry(lakeOutline()), {
    shader: waterShader,
    textureWidth: 1024,
    textureHeight: 576,
    clipBias: 0.001,
    multisample: 0,
  })
  lake.name = '练秋湖'
  lake.material.fog = true
  lake.rotation.x = -Math.PI / 2
  lake.position.y = waterY
  const uniforms = lake.material.uniforms
  const target = lake.getRenderTarget()
  target.texture.generateMipmaps = true
  target.texture.minFilter = T.LinearMipmapLinearFilter
  uniforms.tDiffuse.value = null
  uniforms.gold = amber
  uniforms.sunDir = sunDirection
  uniforms.uRain = rain
  uniforms.night = dusk
  uniforms.uGrain.value = grain
  uniforms.uBank.value = bankTexture(buildings, 75)
  uniforms.uEast.value = bankTexture(buildings, -800)
  uniforms.uContact.value = contact
  const land = promenade(grain, contact, aggregate, uniforms.uTime)
  scene.add(land)
  // The low preset uses the shoreline height atlas instead of a second camera.
  const mirror = lake.onBeforeRender
  let particles,
    enabled = false,
    previous = -Infinity,
    lastNight = -1,
    lastRain = -1
  const vp = new T.Matrix4(),
    last = new T.Matrix4(),
    frustum = new T.Frustum()
  // A single giant bounding sphere would make every street re-render the
  // whole district in a reflection, even when the lake is behind the camera.
  const tiles = new Map(),
    tile = 36
  for (let z = atlas.top; z < atlas.top + atlas.h * atlas.metresPerPixel; z += 6) {
    const ends = bankCrossings(z)
    for (let k = 0; k < ends.length; k += 2)
      for (let ix = Math.floor(ends[k] / tile); ix <= Math.floor(ends[k + 1] / tile); ix++) {
        const x = ix * tile,
          b = Math.floor(z / tile) * tile,
          id = ix * 512 + b / tile
        if (!tiles.has(id))
          tiles.set(
            id,
            new T.Box3(
              new T.Vector3(x - 4, waterY - 0.1, b - 4),
              new T.Vector3(x + tile + 4, waterY + 0.1, b + tile + 4),
            ),
          )
      }
  }
  const cells = [...tiles.values()]
  lake.onBeforeRender = (renderer, world, camera) => {
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(vp)
    const useMirror =
      enabled &&
      renderer.extensions.has('EXT_color_buffer_float') &&
      camera.position.y < 360 &&
      camera.position.y > waterY &&
      cells.some(
        (box) =>
          (camera.fov < 12 || box.distanceToPoint(camera.position) < 535) && frustum.intersectsBox(box),
      )
    uniforms.uLive.value = useMirror
    uniforms.tDiffuse.value = useMirror ? target.texture : null
    if (!useMirror) return
    const now = performance.now()
    if (vp.equals(last) && dusk.value === lastNight && rain.value === lastRain && now - previous < 42) return
    lastNight = dusk.value
    lastRain = rain.value
    const show = particles?.visible
    if (particles) particles.visible = false
    try {
      mirror.call(lake, renderer, world, camera)
    } finally {
      if (particles) particles.visible = show
    }
    previous = now
    last.copy(vp)
  }
  scene.add(lake)
  floatingLeaves(scene, uniforms.uTime)
  const stepWater = wakes(scene)
  return {
    land,
    lake,
    excludeRain(group) {
      particles = group
    },
    aggregate,
    grain,
    time: uniforms.uTime,
    setQuality(quality) {
      enabled = quality !== 'low'
      ;(previous = -Infinity), (lastNight = -1), (lastRain = -1)
      const w = quality === 'medium' ? 640 : 1280
      target.setSize(w, Math.round((w * 9) / 16))
    },
    update(time, players) {
      uniforms.uTime.value = time

      stepWater(time, players)
    },
  }
}

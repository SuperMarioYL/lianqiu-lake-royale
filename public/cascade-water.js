import * as T from 'three'
import { amber, dusk, sunDirection } from './daylight.js'
import { cascadeSites, wings } from './cascade-site.js'
import { obstacles } from './world.js'
import { rain } from './rainlight.js'

const waterY = 0.076
const levels = [
  { top: 2.44, base: 1.66, lip: 5.54 },
  { top: 1.66, base: 0.87, lip: 6.94 },
  { top: 0.87, base: waterY, lip: 8.34 },
]
const throwDistance = 0.46

// Bilinear noise in four independent channels. Mip filtering keeps the
// vertical threads from turning into crawling stripes at grazing angles.
function noiseMap(rand) {
  const n = 128
  const data = Uint8Array.from({ length: n * n * 4 }, () => rand() * 256)
  const map = new T.DataTexture(data, n, n)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  return map
}

// Stamp irregular ellipsoids at three scales, then differentiate the
// resulting bed once. RG stores the slope, B the albedo, A the mineral tint.
// Mipmaps filter the smallest pebbles without individual meshes or decals.
function gravelBed() {
  const n = 512,
    mask = n - 1,
    heights = new Float32Array(n * n)
  const data = new Uint8ClampedArray(n * n * 4)
  const index = (x, z) => (x & mask) + n * (z & mask)
  let seed = 61985
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (const [count, minRadius, maxRadius] of [
    [5200, 1, 4],
    [1800, 3, 8],
    [370, 8, 16],
  ]) {
    for (let k = 0; k < count; k++) {
      const x = n * rand(),
        z = n * rand(),
        r = minRadius + rand() * (maxRadius - minRadius)
      const a = rand() * Math.PI,
        c = Math.cos(a),
        s = Math.sin(a),
        d = r * (0.47 + 0.51 * rand())
      const tone = 23 + rand() ** 1.35 * 88,
        warmth = rand() * 255
      for (let j = Math.floor(z - r); j < z + r; j++)
        for (let i = Math.floor(x - r); i < x + r; i++) {
          const u = ((i - x) * c + (j - z) * s) / r,
            v = ((j - z) * c - (i - x) * s) / d
          const curve = 1 - u * u - v * v * (1 + 0.22 * u)
          if (curve <= 0) continue
          const h = 0.58 * d * Math.sqrt(curve),
            p = index(i, j)
          if (h < heights[p]) continue
          heights[p] = h
          data[4 * p + 2] = tone * (0.48 + 0.52 * Math.sqrt(curve)) * (0.91 + 0.17 * rand())
          data[4 * p + 3] = warmth
        }
    }
  }
  for (let z = 0; z < n; z++)
    for (let x = 0; x < n; x++) {
      const p = index(x, z)
      data[4 * p] = 128 + 52 * (heights[index(x - 1, z)] - heights[index(x + 1, z)])
      data[4 * p + 1] = 128 + 52 * (heights[index(x, z - 1)] - heights[index(x, z + 1)])
      if (!heights[p]) data[4 * p + 2] = 7 + rand() * 11
    }
  const map = new T.DataTexture(new Uint8Array(data.buffer), n, n)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = map.needsUpdate = true
  return map
}

// Distances to the shoreline and the plunge pools in local metres. Rasterise
// each edge only in its neighbourhood, then interpolate in the water shader.
function shoreField(creek) {
  const resolution = 4,
    w = 140 * resolution,
    h = 110 * resolution
  const field = new Uint8Array(w * h * 4)
  for (let i = 0; i < field.length; i += 4) field[i] = field[i + 1] = 255
  function segment(a, b, range, channel) {
    const x = (a[0] - 80) * resolution,
      z = (a[1] - 645) * resolution
    const u = (b[0] - 80) * resolution,
      v = (b[1] - 645) * resolution
    const dx = u - x,
      dz = v - z,
      r = range * resolution
    const inv = 1 / (dx * dx + dz * dz)
    const left = Math.max(0, Math.floor(Math.min(x, u) - r))
    const top = Math.max(0, Math.floor(Math.min(z, v) - r))
    for (let j = top; j < Math.min(h, Math.max(z, v) + r); j++) {
      for (let i = left; i < Math.min(w, Math.max(x, u) + r); i++) {
        const sx = i + 0.5 - x,
          sz = j + 0.5 - z
        const t = T.MathUtils.clamp((sx * dx + sz * dz) * inv, 0, 1)
        const index = (j * w + i) * 4 + channel
        field[index] = Math.min(field[index], Math.round((Math.hypot(sx - t * dx, sz - t * dz) * 255) / r))
      }
    }
  }
  for (const { ring } of cascadeSites.slice(1)) {
    ring.forEach((p, i) => segment(p, ring[(i + 1) % ring.length], 4, 0))
  }
  const lip = levels.at(-1).lip + throwDistance
  for (const { point, channels } of wings) {
    for (const [a, b] of channels) segment(point(a, lip), point(b, lip), 2, 1)
  }
  // The other channels record the skyline just above this creek. This
  // keeps nearby rocks and shrubs in the mirror without another scene pass.
  function mass([x, z, r, height], kind) {
    const cx = (x - 80) * resolution,
      cz = (z - 645) * resolution,
      radius = r * resolution
    for (let j = Math.floor(cz - radius); j <= cz + radius; j++)
      for (let i = Math.floor(cx - radius); i <= cx + radius; i++) {
        const q = ((i + 0.5 - cx) ** 2 + (j + 0.5 - cz) ** 2) / (radius * radius)
        if (q >= 1) continue
        const p = (j * w + i) * 4,
          y = height * Math.sqrt(1 - q)
        if (field[p + 2] >= y * 25) continue
        field[p + 2] = Math.min(255, Math.round(y * 25))
        field[p + 3] = kind
      }
  }
  for (const rock of creek.rocks) mass(rock, 40)
  for (const leaves of creek.rushes) mass(leaves, 126)
  for (const shrub of creek.shrubs) mass(shrub, 192)
  for (const o of obstacles)
    if (o.kind === 'tree' && o.x > 120 && o.x < 188 && o.z > 649 && o.z < 686) {
      mass([o.x, o.z, 2.45, 7.3], 255)
      mass([o.x, o.z, 0.26, 7.9], 12)
    }
  const map = new T.DataTexture(field, w, h)
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

const lighting = /* glsl */ `
  uniform sampler2D grain;
  uniform float night, gold, clockTime;
  uniform vec4 wing[4], span[4];
  uniform vec2 steps[3];
  uniform vec3 sunDir;
  const vec3 honey = vec3(1.,.47,.127);
  vec2 localWing(vec2 p, int i) {
    vec2 delta = p-wing[i].xy;
    vec2 axis = wing[i].zw;
    return vec2(dot(delta,axis),dot(delta,vec2(-axis.y,axis.x)));
  }
  float lampDistance(float s,int i) {
    if(i==0) return ${lampDistance(wings[0])};
    return ${lampDistance(wings[1])};
  }
`

function lampDistance(w) {
  return w.channels
    .map(([a]) => 'abs(s-' + (a - 0.45).toFixed(3) + ')')
    .reduce((x, y) => 'min(' + x + ',' + y + ')')
}

function wetStone(uniforms, finishes) {
  const rock = new T.MeshStandardMaterial({ side: T.DoubleSide, vertexColors: true, roughness: 0.78 })
  rock.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, {
      strata: { value: finishes.bark?.albedo || uniforms.grain.value },
      relief: { value: finishes.bark?.normal || uniforms.grain.value },
      granite: { value: finishes.stone?.albedo || uniforms.grain.value },
      moss: { value: finishes.grass?.albedo || uniforms.grain.value },
    })
    shader.vertexShader =
      'varying vec3 rockPos;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nrockPos=position;')
    shader.fragmentShader =
      lighting +
      '\nvarying vec3 rockPos;uniform sampler2D strata,relief,granite,moss;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
        #include <color_fragment>
        vec3 p = rockPos;
        vec2 uvRock = mat2(.85,-.526,.526,.85)*p.xz + vec2(.3,.82)*p.y;
        vec4 n = texture2D(grain,uvRock*vec2(.017,.026));
        vec2 seam = vec2(.76*p.y+.059*n.g+.023*sin(uvRock.x*4.),.28*uvRock.x);
        float bedding = clamp(texture2D(strata,seam).g*12.,.15,1.);
        vec3 mineral = texture2D(granite,uvRock*.66+.05*n.gb).rgb;
        vec2 tilt = texture2D(relief,seam).rg-.5;
        float flecks = texture2D(grain,uvRock*.39).r;
        float wet = 1.-smoothstep(.12,.25,p.y+.056*n.g);
        float pool = 0.;
        if(p.x<118.) for(int i=0;i<2;i++) {
          vec2 f = localWing(p.xz,i);
          if(f.x<span[i].z-.8 || f.x>span[i].w+.8) continue;
          int stepID = p.y>steps[1].y ? 0 : (p.y>steps[2].y ? 1 : 2);
          vec2 lip = steps[stepID];
          vec3 d = vec3(lampDistance(f.x,i),p.y-lip.y+.22,f.y-lip.x-.3);
          pool = max(pool,1./(1.+dot(d,d)*9.));
          wet = max(wet,smoothstep(-.65,.06,f.y-lip.x)*(1.-smoothstep(.65,1.8,f.y-lip.x)));
        }
        vec3 lichen = texture2D(moss,p.xz*.31+uvRock*.22).rgb*vec3(.54,1.48,.69);
        float mossExtent = smoothstep(.461,.638,n.g*.38+n.b*.25+bedding*.23+flecks*.14);
        float ledge = .69+.24*n.b+.54*bedding+.12*flecks;
        diffuseColor.rgb *= ledge*(.55+mineral*4.8)*(1.-.58*wet);
        diffuseColor.rgb = mix(diffuseColor.rgb,lichen,mossExtent*.91);
        totalEmissiveRadiance += diffuseColor.rgb*(.072+.103*mossExtent)*(1.-.89*night);
        totalEmissiveRadiance += honey*pool*(1.82*night+.26*gold);
      `,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=.78-.6*wet+.1*mossExtent;')
        .replace(
          '#include <normal_fragment_maps>',
          `
        vec3 grainTilt = vec3(tilt.y,.82*tilt.x,(n.g-.5)*.44);
        normal = normalize(normal+mat3(viewMatrix)*grainTilt*(.28-.095*wet));
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        vec3 wetRay = reflect(-normalize(vViewPosition),normal);
        float horizon = smoothstep(-.21,.59,dot(wetRay,viewMatrix[1].xyz));
        float edge = pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        outgoingLight += wet*(.027+.085*edge)*horizon*vec3(.66,.81,1.)*(1.-.88*night);
        #include <opaque_fragment>
      `,
        )
  }
  rock.customProgramCacheKey = () => 'cascade-wet-stone'
  return rock
}

const vertex = /* glsl */ `
  #include <fog_pars_vertex>
  varying vec3 wp;
  varying vec2 flow;
  #ifdef CURTAIN
    attribute float discharge;
    varying float rate;
  #endif
  void main() {
    wp = position;
    flow = uv;
    #ifdef CURTAIN
      rate = discharge;
    #endif
    vec4 mvPosition = modelViewMatrix*vec4(position,1.);
    gl_Position = projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`
const out = /* glsl */ `
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

// Intersect the reflected ray with the actual facade planes and the three
// lips. No second render of the campus, and no recursive lake reflector.
const pool = /* glsl */ `
  #include <fog_pars_fragment>
  varying vec3 wp;
  ${lighting}
  uniform sampler2D bankField,riverBed;
  uniform float groundLevel,showers;
  vec2 bankUV(vec2 p) {return (p-vec2(80.,645.))/vec2(140.,110.);}
  vec3 scenery(vec3 ray,vec4 chop,bool creek) {
    vec3 sky = mix(vec3(.56,.71,.82),vec3(.11,.33,.55),clamp(ray.y,0.,1.));
    sky = mix(sky,vec3(.8,.49,.27),gold*.6);
    vec3 canopy = vec3(.031,.046,.041)*(.78+.7*chop.g);
    float treeLine = .21+.063*sin(29.*ray.x+12.*ray.z)+.139*chop.r;
    vec3 result = mix(canopy,sky,smoothstep(treeLine-.06,treeLine+.04,ray.y))*(1.-.91*night);
    float nearest = 75.;
    for(int k=0;k<2;k++) {
      int i = creek ? k+2 : k;
      vec2 p = localWing(wp.xz,i);
      vec2 dr = localWing(wp.xz+ray.xz,i)-p;
      if(dr.y>-.001) continue;
      float t = -p.y/dr.y;
      float s = p.x+t*dr.x, y = wp.y+t*ray.y;
      if(t>0. && t<nearest && s>0. && s<span[i].x && y<14.46) {
        float bay = abs(fract((s-.4)/span[i].y)-.5);
        float h = mod(y,4.53);
        vec3 wall = y>4.53 && y<9.06 ? vec3(.36,.115,.063) : vec3(.52,.48,.41);
        vec3 glass = mix(vec3(.083,.128,.161),vec3(.93,.47,.16),night*.76);
        float pane = (1.-smoothstep(.31,.36,bay))*smoothstep(.32,.62,h)*(1.-smoothstep(3.7,4.,h));
        result = mix(wall*(1.-night*.88),glass,pane);
        if(creek) {
          float mullion = 1.-smoothstep(.008,.021,bay);
          float rail = 1.-smoothstep(.04,.095,abs(h-3.12));
          result*=1.-.62*pane*max(mullion,rail);
          result*=mix(vec3(.87,.76,.53),vec3(1.,.64,.32),gold);
        } else if(y>2.84 && y<3.67 && bay<.36) result = vec3(.39,.016,.023)*(1.-.76*night);
        nearest = t;
      }
      if(creek)continue;
      for(int j=0;j<3;j++) {
        float lip = steps[j].x;
        t = (lip+.26-p.y)/dr.y;
        s = p.x+t*dr.x;
        y = wp.y+t*ray.y;
        float top = steps[j].y;
        if(t<0. || t>nearest || s<span[i].z || s>span[i].w || y>top) continue;
        float film = smoothstep(.27,.84,chop.r)*(.58+.36*chop.b);
        result = mix(vec3(.053,.048,.043),vec3(.16,.20,.23),film)*(1.-.72*night);
        vec2 d = vec2(lampDistance(s,i),y-top+.21);
        result += honey*(.23*gold+2.6*night)/(1.+dot(d,d)*10.);
        nearest = t;
      }
    }
    if(creek && distance(cameraPosition.xz,wp.xz)<84.) {
      float t=.12;
      for(int i=0;i<12;i++){
        float y=wp.y+ray.y*t;
        if(t>nearest || y>8.)break;
        vec4 mass=textureLod(bankField,bankUV(wp.xz+ray.xz*t),0.);
        if(mass.b*10.2>y && (mass.a<.93 || y>2.6)) {
          vec3 stone=vec3(.141,.11,.067);
          vec3 brush=mix(vec3(.105,.154,.028),vec3(.024,.046,.019),smoothstep(.48,.77,mass.a));
          vec3 pigment=mix(stone,brush,smoothstep(.2,.44,mass.a));
          result=pigment*(.54+.7*chop.g)*(1.-.88*night);
          break;
        }
        t+=clamp(mass.r*3.7-.8,.23,2.5);
      }
    }
    return result;
  }
  void main() {
    float t = clockTime;
    vec2 p = wp.xz;
    bool creek = p.x>124. && p.y<685.;
    vec3 view = normalize(cameraPosition-vec3(0.,groundLevel,0.)-wp);
    vec4 chop = texture2D(grain,p*vec2(.032,.023)+t*vec2(.009,-.004));
    vec4 ripple = texture2D(grain,p.yx*vec2(.139,.082)+t*vec2(.017,.025));
    vec4 drift = texture2D(grain,p*.008+t*vec2(-.003,.002));
    vec2 bank = texture2D(bankField,bankUV(p)).rg;
    float shallow = 1.-smoothstep(.02,.94,bank.r+.12*(drift.g-.5)+.044*(chop.r-.5));
    float wake = (1.-bank.y)*(.5+.5*sin(bank.y*31.-t*5.+chop.b*2.));
    vec2 slope = (chop.rg-.5)*.037+(ripple.gr-.5)*.038+(drift.gb-.5)*.019;
    slope += (.1*wake+.06*(1.-bank.y))*(ripple.rg-.5);
    if(creek) slope*=.27+.76*showers;
    vec3 n = normalize(vec3(slope.x,1.,slope.y));
    vec3 reflectDir = reflect(-view,n);
    vec3 mirror = scenery(reflectDir,chop,creek);
    float fresnel = .164+.7*pow(1.-clamp(dot(n,view),0.,1.),3.);
    vec4 grit = texture2D(grain,p*.164+.036*slope);
    vec3 silt = mix(vec3(.033,.045,.039),vec3(.132,.121,.091),grit.g*.36+drift.g*.64);
    vec3 deep = mix(vec3(.007,.019,.029),vec3(.014,.036,.043),drift.r);
    vec3 body = mix(deep,silt,shallow*shallow);
    if(creek) {
      // Refract into a shallow bed and tint the light over its submerged
      // path. At grazing angles the bank and gallery replace the gravel.
      float depth=.11+.42*(1.-shallow);
      vec3 ray=refract(-view,n,.75);
      vec2 hit=p+ray.xz*depth/max(.4,-ray.y);
      vec4 stone=texture2D(riverBed,hit*.227+drift.gr*.013);
      vec3 normal=normalize(vec3((stone.r-.5)*2.,1.,(stone.g-.5)*2.));
      float sunlit=max(0.,dot(normal,sunDir));
      vec3 mineral=mix(vec3(.61,.63,.59),vec3(1.,.81,.53),stone.a)*stone.b;
      float caustic=.92+.26*pow(max(.0,1.-abs(chop.r-ripple.g)),9.);
      vec3 direct=mix(vec3(1.,.94,.8),vec3(1.33,.78,.35),gold);
      vec3 bed=mineral*(.29+direct*sunlit*caustic*(1.-.59*showers));
      body=mix(vec3(.023,.027,.013),bed,exp(-vec3(2.9,2.46,3.67)*depth));
      fresnel=.068+.88*pow(1.-clamp(dot(n,view),0.,1.),4.);
      mirror*=vec3(1.09,1.,.83)*(1.-.33*showers);
    }
    vec3 water = mix(body*(1.-.87*night),mirror*vec3(.77,.85,.92),fresnel);
    float lace = smoothstep(.53,.82,ripple.b*.55+grit.r*.45)*(1.-smoothstep(.01,.57,bank.y));
    water = mix(water,vec3(.37,.46,.49)*(1.-.68*night),lace*(.22+.42*wake));
    water *= .51+.49*smoothstep(.014,.27,bank.r);
    float sun = max(0.,dot(reflectDir,sunDir));
    water += (1.-night)*vec3(1.,.84,.6)*2.6*pow(sun,1024.);
    gl_FragColor = vec4(water,1.);
${out}`

// v=0 at the lip, v=1 at impact. The mesh follows y ~ t² while the flow
// texture moves in travel time, accelerating naturally on each free fall.
const curtain = /* glsl */ `
  #include <fog_pars_fragment>
  varying vec3 wp;
  varying vec2 flow;
  varying float rate;
  ${lighting}
  void main() {
    float t = clockTime+wp.x*.17+wp.z*.05;
    float s = abs(flow.x), v = flow.y;
    int side = flow.x<0. ? 1 : 0;
    vec4 stream = texture2D(grain,vec2(s*.032,.009*v-t*.006));
    vec4 vein = texture2D(grain,vec2(s*.111+.006*stream.g,v*.019-t*.047));
    vec4 thread = texture2D(grain,vec2(s*.28,v*.045-t*.105));
    float film = .31*stream.b+.42*vein.g+.27*thread.r;
    float fringe = smoothstep(.45,.81,.67*vein.r+.33*thread.b);
    float brim = 1.-smoothstep(.0,.178,abs(v));
    float foam = 1.-smoothstep(.014,.17+.22*stream.r,abs(v-1.));
    float bubbles = smoothstep(.28,.68,film+.14*thread.g)*foam;
    float feed = clamp(.095+rate*.84+.18*(stream.g-.5),.0,1.);
    float glints = .05+.64*smoothstep(.34,.76,film)+.19*fringe+.115*brim;
    vec3 col = mix(vec3(.038,.055,.061),vec3(.32,.37,.415),glints);
    col = mix(col,vec3(.54,.62,.65),bubbles)*(1.-.58*night);
    col += vec3(1.,.94,.86)*pow(max(0.,thread.g),6.)*(.035+.137*foam);
    float glow = lampDistance(s,side);
    col += honey*(.88*night+.14*gold)*(.32+vein.r)/(1.+glow*glow*3.);
    float opacity = (.21+.21*glints+.19*fringe+.11*brim)*feed;
    opacity += .41*bubbles*sqrt(feed);
    opacity *= smoothstep(-1.3,-.85,v)*(1.-smoothstep(1.02,1.55,v));
    gl_FragColor = vec4(col,clamp(opacity,.0,.81));
${out}`

function addWaterMesh(group, uniforms, name, geometry, fragment, transparent = false) {
  const material = new T.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms,
    fog: true,
    transparent,
    defines: geometry.hasAttribute('discharge') ? { CURTAIN: 1 } : {},
    side: T.DoubleSide,
    depthWrite: !transparent,
    forceSinglePass: true,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = name
  group.add(mesh)
  return mesh
}

function sheets(group, uniforms, rand) {
  const positions = [],
    uv = [],
    discharge = [],
    indices = [],
    launch = [],
    motion = []
  for (const w of wings)
    for (const [start, end] of w.channels) {
      for (const [i, { top, base, lip }] of levels.entries()) {
        // Water finds different channels through each of the three ledges.
        const phase = 19 * start + 2.5 * i
        const spread = 0.11 * Math.sin(phase) + 0.075 * i
        const width = end - start + 2 * spread
        const steps = Math.ceil(width / 0.105)
        const supply = (s) => {
          const pressure =
            0.51 +
            0.31 * Math.sin(s * 3.88 + phase) +
            0.27 * Math.cos(s * 6.1 - phase) +
            0.13 * sinPhase(2 * s)
          const edge = Math.min(s - start + spread, end + spread - s)
          return T.MathUtils.smoothstep(pressure, 0.18, 0.8) * T.MathUtils.smoothstep(edge, 0, 0.34)
        }
        for (let col = 0; col <= steps; col++) {
          const s = start - spread + (width * col) / steps
          const rate = supply(s)
          const offset = 0.023 * sinPhase(s) + rand() * 0.012
          const rows = [-1.25, -0.55, 0, 0.2, 0.4, 0.6, 0.8, 1, 1.18, 1.7]
          for (const [row, v] of rows.entries()) {
            const q = T.MathUtils.clamp(v, 0, 1)
            const y = top - (top - base) * q * q + 0.012 + offset * (0.36 + 0.64 * q)
            const d =
              lip +
              throwDistance * q * (0.74 + 0.36 * rate) +
              Math.min(0, v) * 0.77 +
              Math.max(0, v - 1) * 1.42
            const [x, z] = w.point(s + offset * q, d + offset)
            const a = positions.length / 3
            positions.push(x, y, z)
            discharge.push(rate)
            // The sign selects the lighting rig for this wing.
            uv.push(w === wings[0] ? s : -s, v)
            if (row && col)
              indices.push(a - rows.length - 1, a - 1, a, a - rows.length - 1, a, a - rows.length)
          }
        }
        for (let j = 0; j < width * 18; j++) {
          const s = start + rand() * (end - start)
          if (supply(s) < 0.3) continue
          const [x, z] = w.point(s, lip + throwDistance + rand() * 0.09)
          launch.push(x, base + 0.022, z)
          motion.push(
            -w.dz * 0.22 + (rand() - 0.5) * 0.39,
            w.dx * 0.22 + (rand() - 0.5) * 0.39,
            rand(),
            rand(),
          )
        }
      }
    }
  const ribbons = new T.BufferGeometry()
  ribbons.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  ribbons.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  ribbons.setAttribute('discharge', new T.Float32BufferAttribute(discharge, 1))
  ribbons.setIndex(indices)
  addWaterMesh(group, uniforms, '叠石水帘', ribbons, curtain, true)
  const spray = new T.BufferGeometry()
  spray.setAttribute('position', new T.Float32BufferAttribute(launch, 3))
  spray.setAttribute('motion', new T.Float32BufferAttribute(motion, 4))
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float clockTime;
      attribute vec4 motion;
      varying float alpha;
      void main() {
        float dt = .22+.29*motion.z;
        float age = fract(clockTime/dt+motion.w);
        vec3 offset = vec3(motion.x*age,4.905*dt*dt*age*(1.-age),motion.y*age);
        vec4 view = modelViewMatrix*vec4(position+offset,1.);
        gl_Position = projectionMatrix*view;
        gl_PointSize = clamp((9.+motion.w*19.)/max(.25,-view.z),1.,5.);
        alpha = (.34-.27*age)*(1.-smoothstep(29.,71.,-view.z));
      }`,
    fragmentShader: /* glsl */ `
      uniform float night;
      varying float alpha;
      void main() {
        float a = alpha*(1.-smoothstep(.0,.5,distance(gl_PointCoord,vec2(.5))));
        gl_FragColor = vec4(vec3(.55,.66,.71)*(1.-.48*night),a);
        #include <colorspace_fragment>
      }`,
  })
  const droplets = new T.Points(spray, material)
  droplets.name = '落水飞沫'
  group.add(droplets)
  return droplets
}

function sinPhase(s) {
  return 0.54 * Math.sin(s * 4.6) + 0.46 * Math.cos(s * 7.1)
}

export function cascadeWater(group, rand, finishes, lot, creek) {
  // The creek faces the two rear elevations. Use the same local frames as
  // the waterfall court, with no awnings on this side.
  const walls = [...wings]
  for (const i of [3, 4]) {
    const [x, z] = lot.ring[i],
      [u, v] = lot.ring[i + 1]
    const length = Math.hypot(u - x, v - z)
    walls.push({
      x,
      z,
      dx: (u - x) / length,
      dz: (v - z) / length,
      length,
      pitch: (length - 0.8) / Math.floor((length - 0.8) / 4.1),
      start: 0,
      end: 0,
    })
  }
  const uniforms = {
    ...T.UniformsUtils.clone(T.UniformsLib.fog),
    night: dusk,
    gold: amber,
    sunDir: sunDirection,
    grain: { value: noiseMap(rand) },
    clockTime: { value: 0 },
    bankField: { value: shoreField(creek) },
    riverBed: { value: gravelBed() },
    showers: rain,
    groundLevel: { value: group.position.y },
    wing: { value: walls.map((w) => new T.Vector4(w.x, w.z, w.dx, w.dz)) },
    span: { value: walls.map((w) => new T.Vector4(w.length, w.pitch, w.start, w.end)) },
    steps: { value: levels.map((l) => new T.Vector2(l.lip, l.top)) },
  }
  const shapes = cascadeSites
    .slice(1)
    .map(({ ring }) => new T.Shape(ring.map(([x, z]) => new T.Vector2(x, -z))))
  const water = new T.ShapeGeometry(shapes).rotateX(-Math.PI / 2).translate(0, waterY, 0)
  addWaterMesh(group, uniforms, '林间曲溪', water, pool)
  const dots = sheets(group, uniforms, rand)
  return {
    rock: wetStone(uniforms, finishes),
    levels,
    update(seconds, camera) {
      uniforms.clockTime.value = seconds
      dots.visible =
        Math.hypot(camera.position.x - 104, camera.position.z - 696, camera.position.y - group.position.y) <
        94
    },
  }
}

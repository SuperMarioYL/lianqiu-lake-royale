import * as T from 'three'
import { apronWidth, moonAprons } from './viaduct.js'
import { northOpening } from './north-arch.js'
import { squareCentre, squareHalf } from './forecourt.js'
import { edgeDistance2, pointAt, ringRoad, streets, track, trackGap } from './paths.js'
import { bankCrossings, shores, tramOpening } from './lake.js'

// 75 cm per sample. Each route keeps a signed distance to its curb rather
// than a painted image. Fine seams, tread wear and puddles are in metres.
export const atlas = { w: 1216, h: 3328, left: -456, top: -1590, metresPerPixel: 0.75 }
const avenue = streets.find((p) => p.kind === 'boulevard')
export function pavingTexture(data) {
  const map = new T.DataTexture(data, atlas.w, atlas.h)
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}
function segment(x, z, u, v, padding, visit) {
  const { w, h, left, top, metresPerPixel: s } = atlas
  const c0 = Math.max(0, Math.floor((Math.min(x, u) - left - padding) / s))
  const c1 = Math.min(w - 1, Math.ceil((Math.max(x, u) - left + padding) / s))
  const r0 = Math.max(0, Math.floor((Math.min(z, v) - top - padding) / s))
  const r1 = Math.min(h - 1, Math.ceil((Math.max(z, v) - top + padding) / s))
  const dx = u - x,
    dz = v - z,
    inv = 1 / (dx * dx + dz * dz || 1)
  for (let j = r0; j <= r1; j++) {
    const b = top + (j + 0.5) * s - z
    for (let i = c0; i <= c1; i++) {
      const a = left + (i + 0.5) * s - x,
        t = Math.max(0, Math.min(1, (a * dx + b * dz) * inv))
      const distance2 = (a - t * dx) ** 2 + (b - t * dz) ** 2
      if (distance2 < padding * padding) visit((j * w + i) * 4, Math.sqrt(distance2), t, a, b)
    }
  }
}
// A crossing needs a walk reaching both kerbs. Intersect the centre lines
// once here so a parallel pavement cannot turn into a strip of zebra paint.
function crossings(road, branches) {
  const result = []
  for (const walk of streets) {
    if (walk.kind !== 'walk') continue
    for (const a of walk.segments) {
      const cross = road.dx * a.dz - road.dz * a.dx
      if (Math.abs(cross) < 0.68) continue
      const x = a.x - road.x,
        z = a.z - road.z
      const s = (x * a.dz - z * a.dx) / cross
      const t = (x * road.dz - z * road.dx) / cross
      if (s < 0 || s >= road.length || t < 0 || t >= a.length) continue
      const reaches = (side) => {
        const p = pointAt(walk, a.along + t + (side * (road.r + 1)) / cross)
        return side * ((p.z - road.z) * road.dx - (p.x - road.x) * road.dz) >= road.r - 0.5
      }
      const cx = road.x + s * road.dx,
        cz = road.z + s * road.dz
      if (trackGap(cx, cz) < track.width / 2 + a.r + 1) continue
      if (branches.some((e) => edgeDistance2(e, cx, cz) < (e.r + a.r + 1) ** 2)) continue
      if (reaches(-1) && reaches(1))
        result.push({
          at: road.along + s,
          x: cx,
          z: cz,
          nx: a.dz / cross,
          nz: -a.dx / cross,
          half: Math.min(2.4, a.r - 0.25),
        })
    }
  }
  return result
}

// The shared end of two offset kerbs lies on the angle bisector. Interpolate
// station between those joints, including the last stone on the ring road.
function mitre(a, b) {
  return (a.dx * b.dz - a.dz * b.dx) / (1 + a.dx * b.dx + a.dz * b.dz)
}
function carriageway(data, lanes, path) {
  const edges = path.segments
  const closed = edges[0].x === edges.at(-1).x2 && edges[0].z === edges.at(-1).z2
  const scale = closed ? (12 * Math.round(path.length / 12)) / path.length : 1
  const type = path.kind === 'boulevard' ? 1 : -1
  const branches = streets
    .filter((p) => p !== path && (p.kind === 'drive' || p.kind === 'boulevard'))
    .flatMap((p) => p.segments)
  // Two close paths arriving at the same corner share the wider crossing.
  const walks = []
  for (const w of edges.flatMap((e) => crossings(e, branches)).sort((a, b) => b.half - a.half))
    if (!walks.some((other) => Math.abs(other.at - w.at) < other.half + w.half + 4)) walks.push(w)
  const meets = (x, z) => branches.some((e) => edgeDistance2(e, x, z) < e.r ** 2)
  for (const [i, e] of edges.entries()) {
    const { x, z, x2, z2, r, along, length, dx, dz } = e
    const prev = edges[i - 1] ?? (closed ? edges.at(-1) : null)
    const next = edges[i + 1] ?? (closed ? edges[0] : null)
    const start = prev ? mitre(prev, e) : 0
    const end = next ? mitre(e, next) : 0
    const squareStart = !prev && meets(x, z)
    const squareEnd = !next && meets(x2, z2)
    const nearby = walks.filter((w) => w.at > along - r - 5 && w.at < along + length + r + 5)
    segment(x, z, x2, z2, r + 5, (k, distance, t, a, b) => {
      const side = dx * b - dz * a
      const u = dx * a + dz * b
      const from = side * start,
        to = length - side * end
      if ((prev && u < from) || (next && u >= to)) return
      const cap = u < from || u >= to
      // A round end on a wide avenue would protrude through the opposite
      // kerb when the avenue stops at the centre of a narrower road.
      let d = cap ? distance : Math.abs(side)
      if (squareStart) d = Math.max(Math.abs(side), r - u)
      if (squareEnd) d = Math.max(Math.abs(side), r + u - length)
      // Retain five-centimetre steps at the edge and two-centimetre signed
      // steps at the median. A 75 cm unsigned sample can lose a line entirely.
      const value = Math.max(0, Math.round(180 + (d - r) * 20))
      if (value >= 255) return
      const other = data[k]
      const station = along + (cap ? t : (u - from) / (to - from)) * length
      // Encode road type in the sign and suppress both sets of markings
      // across the opening, before their signed distances can interpolate.
      const gap = (Math.max(value, other) - 180) / 20
      const gate = T.MathUtils.smoothstep(gap, 0.1, 1.6)
      if (other <= value) {
        lanes[k + 1] = Math.round(128 + (lanes[k + 1] - 128) * gate)
        return
      }
      const terminal = closed ? 1 : T.MathUtils.smoothstep(Math.min(station, path.length - station), 0.8, 2.2)
      data[k] = value
      // Fold at the centres of alternating three-metre dashes and gaps.
      data[k + 3] = Math.round(42.5 * Math.abs(((station * scale + 1.5) % 12) - 6))
      lanes[k] = T.MathUtils.clamp(Math.round(128 + side * 48), 0, 255)
      // The elevated approach has its own running surface. Its lane lines
      // must not also appear on the ground in the tram tunnel.
      lanes[k + 1] =
        tramOpening(x + a, z + b) || northOpening(x + a, z + b)
          ? 128
          : Math.round(128 + type * 127 * gate * terminal)
      let zebra = -4
      for (const w of nearby) {
        const offset = (x + a - w.x) * w.nx + (z + b - w.z) * w.nz
        zebra = Math.max(zebra, w.half - Math.abs(offset))
      }
      lanes[k + 3] = Math.round(128 + 32 * zebra)
    })
  }
}

export function streetsMap(obstacles) {
  const data = new Uint8Array(atlas.w * atlas.h * 4).fill(255)
  const lanes = new Uint8Array(atlas.w * atlas.h * 4)
  for (const path of [...streets, track]) {
    if (path.kind === 'drive' || path.kind === 'boulevard') {
      carriageway(data, lanes, path)
      continue
    }
    const channel = path === track ? 2 : 1
    for (const { x, z, x2, z2, r } of path.segments)
      segment(x, z, x2, z2, r + 7, (k, d) => {
        data[k + channel] = Math.min(data[k + channel], Math.max(0, Math.round(128 + (d - r) * 14)))
      })
  }
  for (const points of moonAprons) {
    for (let j = 1; j < points.length; j++) {
      segment(...points[j - 1], ...points[j], apronWidth / 2 + 3, (k, d) => {
        data[k + 1] = Math.min(data[k + 1], Math.round(128 + (d - apronWidth / 2) * 14))
      })
    }
  }
  for (let j = 1; j < squareCentre.length; j++) {
    segment(...squareCentre[j - 1], ...squareCentre[j], squareHalf + 3, (k, d) => {
      data[k + 1] = Math.min(data[k + 1], Math.round(128 + (d - squareHalf) * 14))
    })
  }
  // Store the night footprint, including the weaker skirt of bounced
  // light, with the ground itself. No flat billboards floating on hills.
  for (const o of obstacles) {
    if (o.kind !== 'lamp') continue
    segment(o.x, o.z, o.x, o.z, 8.4, (i, d) => {
      const l = 0.72 * Math.exp(-0.135 * d * d) + 0.28 * Math.exp(-0.048 * d * d)
      lanes[i + 2] = Math.min(255, lanes[i + 2] + Math.round(l * 255))
    })
  }
  return { routes: pavingTexture(data), lanes: pavingTexture(lanes) }
}
function fillPolygon(data, ring, red, height, tint) {
  const { w, h, left, top, metresPerPixel: s } = atlas
  const lo = Math.min(...ring.map((p) => p[1])),
    hi = Math.max(...ring.map((p) => p[1]))
  for (let j = Math.max(0, Math.floor((lo - top) / s)); j < Math.min(h, Math.ceil((hi - top) / s)); j++) {
    const z = top + (j + 0.5) * s,
      xs = []
    for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
      const [a, b] = ring[i],
        [c, d] = ring[k]
      if (b > z !== d > z) xs.push(a + ((c - a) * (z - b)) / (d - b))
    }
    xs.sort((a, b) => a - b)
    for (let i = 0; i < xs.length; i += 2) {
      const a = Math.max(0, Math.floor((xs[i] - left) / s)),
        b = Math.min(w, Math.ceil((xs[i + 1] - left) / s))
      for (let k = 4 * (j * w + a); k < 4 * (j * w + b); k += 4) {
        data[k] = red
        data[k + 2] = height
        data[k + 3] = tint
      }
    }
  }
}
export function contactMap(buildings, obstacles) {
  const { w, h, left, top, metresPerPixel: s } = atlas
  const data = new Uint8Array(w * h * 4)
  for (let k = 1; k < data.length; k += 4) data[k] = 255
  for (const ring of shores) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      segment(...ring[j], ...ring[i], 20, (k, d) => {
        data[k + 1] = Math.min(data[k + 1], 128 + Math.round((127 * d) / 20))
      })
    }
  }
  for (let j = 0; j < h; j++) {
    const hits = bankCrossings(top + (j + 0.5) * s)
    for (let i = 0; i < hits.length; i += 2) {
      const a = Math.max(0, Math.ceil((hits[i] - left) / s - 0.5)),
        b = Math.min(w, Math.ceil((hits[i + 1] - left) / s - 0.5))
      for (let k = 4 * (j * w + a) + 1; k < 4 * (j * w + b); k += 4) data[k] = 255 - data[k]
    }
  }
  for (const { x, z, kind } of obstacles)
    if (kind === 'tree') {
      segment(x, z, x, z, 4, (k, d) => {
        data[k] = Math.max(data[k], Math.round(80 * Math.exp(-d)))
        data[k + 2] = Math.round((9 - d * d * 0.32) * 4)
        data[k + 3] = 255
      })
    }
  for (const { ring, style, h: height } of buildings) {
    const tint = style === 'brick' ? 42 : style === 'glass' ? 151 : 103
    fillPolygon(data, ring, 140, Math.min(255, height * 4), tint)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      segment(...ring[j], ...ring[i], 7, (k, d) => {
        data[k] = Math.max(data[k], Math.round(146 * Math.exp(-d * 0.58)))
      })
    }
  }
  return pavingTexture(data)
}

// A periodic texture shared by the stone, turf and water. Each channel is
// independent, from garden-scale colour to grain in the aggregate.
function surfaceNoise() {
  const n = 256
  const bytes = new Uint8Array(n * n * 4)
  let state = 6007
  const rnd = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) >>> 8) / 16777216
  const lerp = (a, b, f) => a + (b - a) * f * f * (3 - 2 * f)
  const frequencies = [8, 32, 64, 256]
  for (let c = 0; c < 4; c++) {
    const k = frequencies[c]
    const grid = Float32Array.from({ length: k * k }, rnd)
    const sample = (x, z) => grid[(z % k) * k + (x % k)]
    for (let j = 0; j < n; j++) {
      const v = (j * k) / n,
        z = Math.floor(v)
      for (let i = 0; i < n; i++) {
        const u = (i * k) / n,
          x = Math.floor(u)
        const top = lerp(sample(x, z), sample(x + 1, z), u - x)
        const bottom = lerp(sample(x, z + 1), sample(x + 1, z + 1), u - x)
        bytes[4 * (j * n + i) + c] = Math.round(255 * lerp(top, bottom, v - z))
      }
    }
  }
  const tex = new T.DataTexture(bytes, n, n)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}
export const pavingGrain = surfaceNoise()

// The survey and the bridge mesh supply the same lateral distance and folded
// station. Keep the mineral colours, line widths and wetness scale continuous.
export const pavingGLSL = /* glsl */ `
uniform sampler2D uGrain, mPave, nPave, aPave, mTar, nTar;
uniform float uWet, uRain;
const mat2 turnPaving = mat2(.8,.6,-.6,.8);

float band(float p, float radius, float aa) {
  // Pixel coverage of a stripe, including a footprint wider than the line.
  return clamp((radius+aa-abs(p))/(2.*aa),0.,min(1.,radius/aa));
}
float tileHash(vec2 p) {
  vec3 q = fract(p.xyx * vec3(.1031,.11369,.13787));
  q += dot(q, q.yzx + 19.19);
  return fract((q.x + q.y)*q.z);
}
struct Finish {
  vec3 color;
  vec2 slope;
  float roughness;
  float depression;
};

Finish flagstones(vec2 p) {
  // This scan already has six square courses on each axis. Its roughness
  // and occlusion follow the actual joints, including slightly chipped edges.
  vec2 st=(p+vec2(.52,.31))/3.84;
  vec3 stone=texture2D(mPave,st).rgb;
  vec2 params=texture2D(aPave,st).rg;
  vec2 slope=texture2D(nPave,st).rg-.5;
  float seam=smoothstep(.017,.087,params.g-.785+(.917-params.r)*.56);
  float id=tileHash(floor(st*6.))-.5;
  vec3 color=(.062+stone*vec3(1.04,1.17,1.34))*(1.+.16*id);
  color*=params.r*(1.-.14*seam);
  return Finish(color,slope*.68,.69+.93*(params.g-.78)+.078*id,.042*seam-.022*id);
}

Finish asphaltFinish(vec2 p, float edge, float median, float along, float avenue,
                      float zebraEdge, float permit, float grit, float cuts, vec4 weather) {
  vec2 q=turnPaving*p*.205;
  vec3 fleck=texture2D(mTar,q).rgb;
  vec2 slope=texture2D(nTar,q).rg-.5;
  // Rotate the scanned normals back into the local XZ axes. A small floor
  // on the binder leaves detail inside the scan's lengthwise fissures.
  slope=transpose(turnPaving)*slope;
  vec3 color=vec3(.093,.102,.108)*(.54+4.6*max(fleck,vec3(.039)));
  float aa=clamp(.55*fwidth(edge),.002,.3);
  float mAA=clamp(.55*fwidth(median),.002,.25);
  float sAA=clamp(.55*fwidth(along),.004,.65);
  float across=abs(median);
  float halfRoad=mix(${(ringRoad.width / 2).toFixed(3)},${(avenue.width / 2).toFixed(3)},avenue);
  float lane=abs(edge+halfRoad*(1.-.5*avenue));
  // Sample the periodic grain in road coordinates. The G channel gives
  // 34 x 5 cm runs, B half that. A slow drift in site metres dephases the
  // two directions of travel without a seam at a survey joint.
  vec2 uv=vec2(.092*along+dot(p,vec2(.018,-.013))+.11*clamp(median,-1.,1.),
               .63*edge+.122*(weather.r-.5)+.019*(weather.g-.5));
  vec2 dx=dFdx(uv), dy=dFdy(uv);
  vec4 flow=vec4(.5);
  if(edge<.12 && permit>.001) flow=textureGrad(uGrain,uv,dx,dy);
  float rut=abs(abs(lane-2.13+.133*(weather.r-.5))-.79);
  float tyre=band(rut,.172,.15+aa)*permit;
  float rub=tyre*(.48+.31*weather.b+.21*flow.r);
  float streak=tyre*smoothstep(.42,.81,.64*flow.g+.36*flow.b);
  float drain=band(edge+.195,.146,aa+.082);
  // Sealed repairs are sparse. They follow the local route even on bends.
  float repair=smoothstep(.70,.91,weather.r)*permit;
  vec2 panel=abs(vec2(along-3.,lane-1.27))-vec2(.88,.49);
  float joint=max(panel.x,panel.y)+.045*(weather.b-.5);
  float patchArea=(1.-smoothstep(-aa,aa,joint))*repair;
  float seal=band(joint,.017,aa)*repair;
  color*=.99+.2*(weather.g-.5)+grit*1.25;
  color*=1.-.13*patchArea-.11*seal-.14*cuts-.117*rub-.23*drain;

  // Raised chippings interrupt the paint locally and break through a
  // shallow film. Their filtered relief vanishes with sub-pixel detail.
  const float crownLift=.028, crownPolish=.124;
  float crown=smoothstep(.064,.244,grit+.34*(fleck.g-.11));
  float chip=smoothstep(.093,.222,grit+.19*(flow.a-.5)+.12*(flow.b-.5));
  float tooth=.012*(flow.b-.5)-.013*chip;
  float dash=band(along-3.,1.5,sAA);
  float centre=mix(band(median,.063+tooth,mAA)*dash,band(across-.115,.053+tooth,mAA),avenue);
  float divider=avenue*band(lane,.055+tooth,aa)*dash;
  float stripe=band(edge+.32,.067+tooth,aa);
  float walk=smoothstep(-sAA,sAA,zebraEdge);
  float pitch=halfRoad/round(halfRoad/.9);
  float lateral=mix(across,edge+halfRoad,smoothstep(.9,1.85,across));
  float bar=mod(lateral+.5*pitch,pitch)-.5*pitch;
  float zebra=walk*band(bar,.213,aa)*(1.-smoothstep(-.55,-.42,edge));
  float wear=clamp(.91+.64*grit-.21*cuts-.12*rub-.11*patchArea-.53*chip,.25,.99);
  float fade=1.-smoothstep(.09,.43,aa);
  float paint=permit*fade*wear*max(zebra,max(stripe,max(centre,divider)*(1.-walk)));
  vec3 ink=mix(vec3(.745,.744,.68),vec3(.802,.51,.103),centre*(1.-walk));
  color=mix(color,ink,paint);
  float polished=clamp(1.45*(fleck.g-.085)+grit,-.22,.38);
  float roughness=.799-.19*polished-.119*rub-.118*paint-.129*seal-crownPolish*crown;
  float runs=dot(flow.rgb-.5,vec3(.177,.119,.041))*(.51*permit+.53*tyre);
  float basin=runs+.024*rub+.09*streak+.055*drain+.013*seal-.023*patchArea-.038*paint-crownLift*crown;
  return Finish(color,slope*(.68-.26*paint+.17*crown),roughness,basin);
}

// Separate the rough, visibly damp aggregate from the few depressions deep
// enough to cover it. The partly submerged fringe retains its stone normals.
void waterFilm(inout Finish face, float hard, float road, vec4 land, vec4 weather,
               vec4 detail, float flatness, out float pool, out float film) {
  // On asphalt some of the larger hollows are replaced by the wheel runs
  // above. Use shorter wavelengths to fray the edge without adding water.
  vec4 scale=mix(vec4(.18,.31,.26,.18),vec4(.218,.255,.208,.14),road);
  float hollow=dot(vec4(land.g,weather.r,weather.g,detail.r)-.5,scale);
  hollow+=.075*(detail.g-.5)+face.depression;
  hollow+=road*dot(vec3(weather.b,detail.b,detail.a)-.5,vec3(.084,.058,-.026));
  float damp=hard*mix(.3,1.,uWet)*smoothstep(-.33,.13,hollow+.24*uWet);
  float level=hollow+.155*uWet+.029*uWet*road;
  float coat=hard*mix(.12,1.,uWet)*smoothstep(.077,.286,level);
  float retained=hard*flatness*smoothstep(.04,.49,uWet);
  float fringe=retained*smoothstep(.232,.315,level);
  float transition=.016+road*(.001+min(.049,.58*fwidth(level)));
  pool=retained*smoothstep(.319-transition,.319+transition,level);
  film=mix(.115*damp,.28*damp+.72*coat,uWet)*mix(.58,1.,flatness);
  film=max(film,pool);
  // The polished tips still catch the sun while the surrounding binder
  // is submerged. Only a filled pool loses the aggregate's normal entirely.
  float relief=road*clamp(face.roughness-.79,-.197,.08);
  float wetRough=.46-.123*uWet+.095*(detail.g-.5)+.65*relief;
  face.roughness=mix(face.roughness,wetRough,damp*.88);
  face.roughness=mix(face.roughness,.193+.31*relief,.65*coat+.33*fringe);
  face.roughness=mix(face.roughness,.066+.038*uRain,pool);
  face.slope*=1.-.24*damp-.18*coat-.28*fringe-.81*relief*coat;
  face.color*=1.-.15*damp-.138*damp*uWet-.125*coat-.115*pool;
}
`

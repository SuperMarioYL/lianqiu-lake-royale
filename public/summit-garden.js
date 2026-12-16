import * as T from 'three'
import { Kit, Skin } from './shore-parts.js'
import { terrainAt } from './terrain.js'
import { court, oval } from './summit-site.js'

// Applied once in the existing terrain shader. Reuse its flagstone scan,
// grass normals and rain response, without a second coplanar paving mesh.
export const summitPaving = /* glsl */ `
void summitGarden(vec2 p, float footprint, float lane, Finish tile, vec3 turf,
                  vec2 grassSlope, inout Finish face, inout float hard) {
  if (p.x < -214. || p.x > -115. || p.y < -827. || p.y > -643.) return;
  float aa=clamp(.52*footprint,.012,.64);
  vec2 pos=p-vec2(${oval.x},${oval.z});
  vec2 o=pos/vec2(${oval.rx},${oval.rz});
  float apron=(length(o)-1.)*${oval.rx};
  float island=(length(pos/vec2(${oval.islandX},${oval.islandZ}))-1.)*${oval.islandX};
  vec2 q=p.yx-vec2(${court.z.toFixed(1)},${court.x.toFixed(1)});
  q.x=abs(q.x);
  float courtEdge=max(q.x-${court.half},max(${court.top}-q.y,q.y-${court.bottom}));
  float border=min(courtEdge,apron);
  if (border > aa) return;

  float grass;
  float trim;
  float dark;
  float courses;
  float grassPavers=0.;
  if (apron < courtEdge) {
    // Fan-cut border, a paired band of dark stone, then a flush grass island.
    grass=1.-smoothstep(-aa,aa,island);
    trim=max(band(apron+1.48,.76,aa),band(island-.54,.49,aa));
    dark=max(band(apron+2.47,.16,aa),band(apron+.36,.23,aa));
    dark=max(dark,band(island-1.19,.13,aa));
    float angle=atan(o.y,o.x+.00001);
    float joint=(fract(angle*(96./6.2831853)+.5)-.5)*1.93;
    courses=band(joint,.021,aa)*trim;
  } else {
    // The two diagonal walks at the sides are existing streets. The inner
    // chevron and cross bar are stone inlays within the same raised terrace.
    float bed=max(q.x-${court.lawn.toFixed(1)},max(-q.y,q.y-${court.length.toFixed(1)}));
    float chevron=abs(q.x-(1.6+.547*q.y))*.877-1.58;
    float crossbar=max(abs(q.y-23.)-1.43,q.x-14.7);
    // The eastern service walk runs through the grass panel. Give that
    // strip permeable pavers, keeping the pale diagonal leg continuous.
    float flank=abs(q.x-(19.4+.55*q.y))*.876-2.78;
    float edge=min(min(chevron,crossbar),flank);
    grassPavers=1.-smoothstep(-aa,aa,lane);
    float grassEdge=min(-bed,edge);
    grass=smoothstep(-aa,aa,grassEdge);
    trim=max(band(grassEdge+.33,.24,aa),band(courtEdge+1.72,.38,aa));
    dark=max(band(courtEdge+.54,.19,aa),band(bed+.68,.11,aa));
    dark=max(dark,band(edge+.99,.078,aa)*step(bed,0.));
    courses=band((fract(q.x/3.2)-.5)*3.2,.014,aa)*trim;
  }
  vec3 stone=vec3(.715,.64,.501)*(.81+tile.color.g*.59);
  stone=mix(stone,vec3(.86,.794,.655),trim*.74);
  stone=mix(stone,vec3(.174,.16,.135),dark*.87);
  stone*=1.-.35*courses;
  float mow=.96+.04*cos(p.x*1.31);
  vec3 green=(vec3(.022,.102,.018)+turf*vec3(.32,.59,.42))*mow;
  green=mix(green,green*.79+tile.color*vec3(.093,.162,.066),grassPavers);
  if(apron<courtEdge){
    float stripe=.5+.5*cos(.47*pos.y+.26*pos.x);
    green*=mix(vec3(.46,.53,.55),vec3(.83,1.,.89),smoothstep(.5,2.2,-island));
    green*=.915+.13*stripe;
    green*=1.-.29*band(island+3.15,.38,aa);
  }
  float alpha=1.-smoothstep(-aa,aa,border);
  face.color=mix(face.color,mix(stone,green,grass),alpha);
  face.slope=mix(face.slope,mix(tile.slope,grassSlope*.55,grass),alpha);
  face.roughness=mix(face.roughness,mix(tile.roughness,.92,grass),alpha);
  face.depression=mix(face.depression,tile.depression*(1.-grass),alpha);
  hard=mix(hard,1.-grass,alpha);
}
`

// One local frame follows the long wing. The ground falls away to the
// gallery, so every lip of a bed samples the slope under its own edge.
function site(u, v, lift) {
  const x = court.x + v,
    z = court.z - u
  return { x, y: terrainAt(x, z) + lift, z }
}

function ribbon(skin, a, b, width, height, stone = false) {
  const du = b[0] - a[0],
    dv = b[1] - a[1],
    length = Math.hypot(du, dv)
  const n = Math.ceil(length / 0.7)
  const steps = Array.from({ length: n + 1 }, (_, i) => i / n)
  const edge = (t, d, h) => site(a[0] + du * t - (dv * d) / length, a[1] + dv * t + (du * d) / length, h)
  const side = stone ? 0xb5a68c : 0x204326,
    top = stone ? 0xf3e3ca : 0x42672f
  const r = width / 2,
    bevel = stone ? 0 : 0.11
  skin.sheet(steps, 1, (t, j) => edge(t, -r, j ? height - bevel : -0.12), side)
  skin.sheet(steps, 1, (t, j) => edge(t, r, j ? -0.12 : height - bevel), side)
  skin.sheet(steps, 2, (t, j) => edge(t, (2 * j - 1) * r, j === 0.5 ? height : height - bevel), top)
  for (const t of [0, 1])
    skin.sheet([0, 1], 1, (k, j) => edge(t, (k * 2 - 1) * r, j ? height - bevel : -0.12), side)
}

export function buildSummitGarden(scene) {
  const group = new T.Group()
  group.name = '山顶聚落 · 几何庭院'
  const hedgeColors = [0x426b32, 0x527538, 0x345e2d, 0x3b642c]
  const trim = new Skin(),
    plants = new Kit('山顶聚落 · 花池与绿篱')
  let seed = 791
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  function tuft(u, v, y, size, h, color) {
    const p = site(u, v, y)
    plants.piece('leaf', color, p.x, p.y, p.z, size, h, size * 0.93, 0, random() * 6.28)
  }
  function hedge(a, b, width = 1.06, h = 0.53) {
    ribbon(trim, a, b, width, h)
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.48)
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n
      const u = a[0] + t * (b[0] - a[0]),
        v = a[1] + t * (b[1] - a[1])
      const green = hedgeColors[Math.floor(random() * hedgeColors.length)]
      tuft(u, v, h - 0.065, width * (0.37 + 0.09 * random()), 0.102 + 0.07 * random(), green)
    }
  }
  function bed(u, v, r) {
    const corners = [
      [u - r, v - r],
      [u + r, v - r],
      [u + r, v + r],
      [u - r, v + r],
    ]
    for (let i = 0; i < 4; i++) ribbon(trim, corners[i], corners[(i + 1) % 4], 0.33, 0.19, true)
    for (let i = -3; i <= 3; i++)
      for (let j = -3; j <= 3; j++) {
        const x = u + i * r * 0.248,
          z = v + j * r * 0.248,
          size = r * 0.206
        const outer = Math.max(Math.abs(i), Math.abs(j)) === 3
        tuft(x, z, 0.176, size, outer ? 0.226 : 0.146, outer ? 0x365b29 : 0x648136)
        if (outer) continue
        const color = Math.max(Math.abs(i), Math.abs(j)) === 2 ? 0xf7e5bb : 0xb97266
        for (let k = 0; k < 3; k++)
          tuft(
            x + size * (random() - 0.5),
            z + size * (random() - 0.5),
            0.33 + 0.048 * random(),
            0.128,
            0.084,
            color,
          )
      }
    tuft(u, v, 0.38, 0.64, 0.58, 0x45702f)
  }
  for (const s of [-1, 1]) {
    hedge([s * 5, 1.1], [s * 11.8, 1.1])
    hedge([s * 29, 1.1], [s * 39, 1.1])
    hedge([s * 39, 1.68], [s * 39, 15.8])
    hedge([s * 3.5, 10], [s * 8.8, 19.6], 1.05, 0.45)
    hedge([s * 12.7, 26.7], [s * 17.7, 35.8], 1.05, 0.45)
    hedge([s * 2, 38.7], [s * 17.7, 38.7])
    bed(s * 32.9, 8.7, 2.87)
    bed(s * 14.85, 8.3, 2.45)
    bed(s * 7.9, 31.2, 2.6)
  }
  trim.finish(
    group,
    '山顶聚落 · 修剪树篱',
    new T.MeshStandardMaterial({
      roughness: 0.88,
      vertexColors: true,
      side: T.DoubleSide,
    }),
  )
  plants.finish(group, {
    leaf: {
      geometry: new T.IcosahedronGeometry(1, 0),
      material: new T.MeshLambertMaterial(),
      castShadow: false,
    },
  })
  scene.add(group)
  return group
}

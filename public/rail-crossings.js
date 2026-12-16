import { onNorthDeck } from './north-arch.js'
import { edgeDistance2, platformPoint, stations, streets, track, trackPoint } from './paths.js'
import { bankDistance, bridgeAt, isLake, tramOpening } from './lake.js'
import { terrainAt } from './terrain.js'

// Look for genuine transverse crossings. On smaller paths only mark links
// next to a stop, leaving the platform and its tapered ends clear.
function sites() {
  // The transverse garden path is the other full crossing on the turn
  // between the red-bean and shell stops in the illustrated plan.
  const garden = trackPoint(3880.36)
  const result = []
  for (const path of streets) {
    const main = path.kind === 'boulevard' || path.kind === 'drive'
    for (const e of path.segments) {
      const gardenPath = edgeDistance2(e, garden.x, garden.z) < 1
      if (!main && !gardenPath && !stations.some((p) => edgeDistance2(e, p.x, p.z) < 32 ** 2)) continue
      for (const rail of track.segments) {
        const cross = e.dx * rail.dz - e.dz * rail.dx
        if (Math.abs(cross) < 0.94) continue
        const a = rail.x - e.x,
          b = rail.z - e.z
        const s = (a * rail.dz - b * rail.dx) / cross
        const t = (a * e.dz - b * e.dx) / cross
        if (s < 0 || s >= e.length || t < 0 || t >= rail.length) continue
        const along = s + e.along
        if (Math.min(along, path.length - along) < 6.5) continue
        const x = e.x + e.dx * s,
          z = e.z + e.dz * s
        const reach = Math.hypot(e.r, 6.5) + 1
        if (
          onNorthDeck(x, z, reach) ||
          isLake(x, z) ||
          bankDistance(x, z) < reach ||
          bridgeAt(x, z) ||
          tramOpening(x, z, reach)
        )
          continue
        const chainage = rail.along + t
        const distance = (p) => Math.min(Math.abs(p.s - chainage), track.length - Math.abs(p.s - chainage))
        const stop = stations.reduce((p, q) => (distance(p) < distance(q) ? p : q))
        if (distance(stop) < 18 + e.r + 0.5 || (!main && !gardenPath && distance(stop) > 32)) continue
        if (terrainAt(x, z) !== 0) continue

        // One stripe group on the platform side. Chord the rail across the
        // whole road so its box stays straight on a gently curving track.
        const platform = platformPoint(stop, 0, 3.5 * stop.platformSide)
        const sign = (platform.x - x) * e.dx + (platform.z - z) * e.dz < 0 ? -1 : 1
        const head = trackPoint(chainage + e.r),
          tail = trackPoint(chainage - e.r)
        const dx = head.x - tail.x,
          dz = head.z - tail.z
        const k = (sign * Math.sign(cross)) / Math.hypot(dx, dz)
        result.push({
          x,
          z,
          stop: stop.name,
          main,
          nx: dz * k,
          nz: -dx * k,
          sx: -e.dz * sign,
          sz: e.dx * sign,
          half: e.r,
        })
      }
    }
  }
  return result
}
export const railCrossings = sites()

// Integrate paint into the receiving PBR surface. A separate coplanar decal
// would flicker in long shots and miss the wet layer and ground shadows.
export const railPaint = /* glsl */ `
uniform vec4 uRailBox[${railCrossings.length}], uRoadSide[${railCrossings.length}];
struct Crossing {
  float pad;
  float reserve;
  float yellow;
  float white;
};
Crossing markingAt(vec2 p, float trackDistance, float elevation) {
  vec2 dx=dFdx(p), dy=dFdy(p);
  Crossing ink=Crossing(0.,0.,0.,0.);
  if(trackDistance>7.4 || abs(elevation)>.007) return ink;
  for(int i=0;i<${railCrossings.length};i++) {
    vec2 local=p-uRailBox[i].xy;
    if(dot(local,local)>144.) continue;
    vec2 axis=uRailBox[i].zw, side=uRoadSide[i].xy;
    float r=uRoadSide[i].z, wide=uRoadSide[i].w;
    float u=dot(local,axis), v=dot(local,side);
    float x=abs(u), y=abs(v);
    float halfBox=mix(2.22,2.63,wide), width=r-mix(.43,.56,wide);
    float arm=halfBox+mix(.46,.61,wide);
    float end=arm+mix(1.76,2.31,wide);
    if(y>r+.45 || u< -halfBox-1.65 || u>end+1.55) continue;
    vec2 aa=.53*vec2(abs(dot(dx,axis))+abs(dot(dy,axis)), abs(dot(dx,side))+abs(dot(dy,side)));
    aa=clamp(aa,vec2(.003),vec2(.45));
    float fade=1.-smoothstep(.113,.42,max(aa.x,aa.y));
    // Leave room behind the stop bars to finish the next dash cleanly.
    float opening=max(-u-halfBox-.94,u-end-1.22);
    ink.reserve=1.-smoothstep(-.07,.07,opening);
    // A short inset of dark paving makes the pedestrian crossing legible
    // against lighter flagstones. Leave a strip of the original edging.
    float panel=max(max(-u-halfBox-.54,u-end-.42),y-r+.19);
    ink.pad=(1.-wide)*(1.-smoothstep(-aa.x,aa.x,panel));

    vec2 edge=vec2(x-halfBox,y-width);
    vec2 fill=1.-smoothstep(-aa,aa,edge);
    float bandWidth=mix(.063,.082,wide);
    float rim=max(band(edge.x,bandWidth,aa.x)*fill.y,band(edge.y,bandWidth,aa.y)*fill.x);
    float alongRail=dot(local,vec2(-axis.y,axis.x));
    float pitch=mix(1.33,1.71,wide);
    vec2 hatch=abs(mod(.707107*vec2(u-alongRail,u+alongRail)+.5*pitch,pitch)-.5*pitch);
    float grid=band(min(hatch.x,hatch.y),mix(.043,.052,wide),.707107*(aa.x+aa.y));
    // Keep paint out of the two recessed channels beneath the steel heads.
    float joint=smoothstep(.090,.132,abs(trackDistance-.84));
    ink.yellow=max(rim,grid*fill.x*fill.y)*joint*fade;

    float stepWidth=2.*width/mix(5.,19.,wide);
    float offset=mod(v+.5*stepWidth,stepWidth)-.5*stepWidth;
    float bars=band(offset,stepWidth*.23,aa.y)*fill.y*band(u-(arm+end)*.5,(end-arm)*.5,aa.x);
    float limit=band(u>0. ? u-end-.66 : u+halfBox+.68,.096,aa.x);
    float stop=wide*limit*fill.y*smoothstep(.12,.24,-sign(u)*v);
    ink.white=max(bars,stop)*fade;
    break;
  }
  return ink;
}
`

import * as T from 'three'
import { dusk } from './daylight.js'

// A UV cell spans one bay and one floor. Recover its dimensions from the
// surface derivatives so a light slot, frame or door stays the same size on
// narrow masonry windows, tall lobbies and continuous curtain walls.
const helpers = /* glsl */ `
varying vec4 room;
uniform float night;

float roomHash(vec2 v){
  vec3 p=fract(v.xyx*vec3(.1031,.11369,.13787));
  p+=dot(p,p.yzx+19.19);
  return fract((p.x+p.y)*p.z);
}

vec2 cellSize(vec3 view){
  vec2 dx=dFdx(room.xy), dy=dFdy(room.xy);
  vec3 a=dFdx(view), b=dFdy(view);
  float area=max(abs(dx.x*dy.y-dy.x*dx.y),1.e-10);
  return clamp(vec2(length(a*dy.y-b*dx.y),length(b*dx.x-a*dy.x))/area,.45,8.);
}

float rectangle(vec2 p, vec2 halfSize, float aa){
  vec2 d=abs(p)-halfSize;
  return 1.-smoothstep(-aa,aa,max(d.x,d.y));
}

// Integrate thin metal and light strips when they approach a pixel.
float ribbon(float dist, float halfWidth, float pixel){
  float aa=max(.001,pixel*.5);
  return (1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(dist)))*min(1.,halfWidth/aa);
}
`

const interior = /* glsl */ `
{
  vec2 id=floor(room.xy), site=floor(room.zw+.5);
  vec2 size=cellSize(vViewPosition), face=fract(room.xy);
  vec2 fw=max(fwidth(room.xy)*size,vec2(.0005));
  float pixel=max(fw.x,fw.y);
  float nearDetail=1.-smoothstep(.045,.21,pixel);
  float floorKey=roomHash(vec2(site.x,id.y)+vec2(17.4,6.1));
  float lobby=1.-step(.5,id.y), attic=step(site.y-.5,id.y);
  float width=2.+floor(3.*floorKey);
  float cell=id.x+floor(5.*floorKey);
  float zone=floor(cell/width);
  vec2 key=vec2(zone+.63*site.x,id.y+9.7);
  float suite=roomHash(key), scheme=roomHash(key+19.);
  float paneID=roomHash(id+site.x*vec2(.36,1.3));

  // Neighboring panes look into a shared room. The nearest intersection
  // selects the floor, soffit, party wall or rear wall, in metres.
  vec3 eye=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
  vec3 wn=inverseTransformDirection(normal,viewMatrix);
  vec3 right=normalize(vec3(wn.z+.00001,0.,-wn.x));
  float facing=clamp(dot(wn,eye),.035,1.);
  vec2 slope=-vec2(dot(right,eye),dot(cross(wn,right),eye))/facing;
  vec2 span=size*vec2(width,1.);
  vec2 origin=(face+vec2(mod(cell,width),0.))*size;
  vec2 hit=mix(origin,span-origin,step(vec2(0.),slope))/max(abs(slope),vec2(.0001));
  float depth=3.65+scheme*2.3+lobby;
  float z=min(depth,min(hit.x,hit.y));
  vec2 p=origin+slope*z;
  float side=step(hit.x,min(hit.y,depth));
  float ceiling=step(hit.y,min(hit.x,depth))*step(0.,slope.y);
  float floorHit=step(hit.y,min(hit.x,depth))*step(slope.y,0.);
  float y=p.y/size.y;
  float aa=pixel*(1.+.32*z)/max(.28,facing);
  float corner=min(min(p.x,span.x-p.x)+side*span.x,depth-z+(1.-side)*depth);
  float perimeter=min(p.y,size.y-p.y)+(ceiling+floorHit)*size.y;
  float shade=(.54+.46*smoothstep(0.,.42,min(corner,perimeter)))*(1.-.38*z/depth);
  vec3 plaster=mix(vec3(.19,.24,.27),vec3(.32,.255,.186),scheme*.74);
  vec3 wall=plaster*(.42+.48*y);
  // One framed opening into the corridor, plus a timber return. The dark
  // gap and reveal move independently of the outer glass and roller shade.
  float doorX=abs(p.x-span.x*(.22+.56*scheme));
  float opening=max(doorX-.58,p.y-min(2.34,size.y*.82));
  vec3 door=vec3(.048,.083,.093)*(.62+.58*y);
  door+=vec3(.037,.051,.064)*rectangle(p-vec2(span.x*.5,1.5),vec2(span.x,.39),aa);
  wall=mix(wall,door,(1.-side)*(1.-smoothstep(-aa,aa,opening)));
  wall*=1.-.6*ribbon(opening,.036,aa)*(1.-side);
  float timber=side*step(.48,scheme)*smoothstep(1.1-aa,1.1+aa,z);
  wall=mix(wall,vec3(.175,.10,.058)*(.7+.33*y),timber);
  wall*=.62+.38*smoothstep(.065,.091+aa,p.y);
  wall=mix(wall,vec3(.075,.092,.099)*(.95-.34*z/depth),floorHit);
  wall=mix(wall,plaster*1.24,ceiling);
  wall*=shade;

  // Recessed perimeter cove and a pair of longer ceiling luminaires.
  float rail=min(abs(z-1.36),abs(z-depth+1.02));
  float ends=smoothstep(.25,.65,min(p.x,span.x-p.x));
  float slot=ribbon(z-.32,.033,aa);
  float repeatX=mod(p.x+.12,1.85)-.925;
  float strip=ribbon(rail,mix(.035,.11,step(.67,scheme)),aa);
  strip*=mix(1.,ribbon(repeatX,.62,aa),step(.37,scheme));
  float downlight=ribbon(length(vec2(repeatX,rail)),.078,aa);
  float lamp=mix(strip,downlight,lobby)*ends;
  float glow=ceiling*(slot+lamp+.12*exp(-7.*rail)*ends+.18*exp(-8.*abs(z-.32)));
  wall*=1.-.48*ceiling*ribbon(z-.32,.094,aa);

  // A desk or low reception counter sits in front of the partition.
  if(nearDetail>0.&&scheme>.21){
    float deskZ=1.4+1.3*scheme;
    float seat=lobby*step(scheme,.60);
    float halfDesk=min(span.x*.35,2.05-.69*seat);
    float height=.76+.28*lobby-.57*seat;
    float aaDesk=max(.002,pixel*.86);
    vec2 center=vec2(span.x*(.6-.2*scheme),height);
    vec2 front=origin+slope*deskZ-center;
    float top=rectangle(front,vec2(halfDesk,.035),aaDesk);
    float legs=rectangle(vec2(abs(front.x)-halfDesk+.145,front.y+height),vec2(.039,height),aaDesk);
    float panel=rectangle(front+vec2(0.,height),vec2(halfDesk-.046,height),aaDesk);
    float coverage=max(top,mix(legs,panel,lobby))*step(deskZ,z);
    vec3 oak=vec3(.112,.066,.031)*(.42+.58*smoothstep(.07,.19,front.y+height));
    oak*=1.-.61*ribbon(front.y+.102,.063,aaDesk);
    vec3 furniture=mix(oak,vec3(.35,.276,.18),top);
    float contact=rectangle(p-vec2(center.x,deskZ+.37),vec2(halfDesk+.12,.59),.38);
    wall*=1.-.34*contact*floorHit*nearDetail;

    // Intersect the horizontal worktop before compositing the two displays
    // on its far side. The lines of sight separate when passing a window.
    float atTop=(origin.y-height-.035)/max(.001,-slope.y);
    float across=origin.x+slope.x*atTop-center.x;
    float surface=rectangle(vec2(across,atTop-deskZ-.37),vec2(halfDesk,.37),aaDesk);
    surface*=step(atTop,z)*step(.001,-slope.y);
    furniture=mix(furniture,vec3(.28,.205,.132),surface);
    coverage=max(coverage,surface);
    if(seat>.5){
      vec2 back=front+slope*.65-vec2(0.,.18);
      float cushion=rectangle(back,vec2(halfDesk,.22),aaDesk)*step(deskZ+.65,z);
      coverage=max(coverage,cushion);
      furniture=vec3(.083,.148,.141)*(.73+.36*surface+.16*cushion);
    }
    vec2 display=front+slope*.48;
    display.x=abs(display.x)-halfDesk*.47;
    float screen=rectangle(display-vec2(0.,.358),vec2(.34,.19),aaDesk);
    float stand=rectangle(display-vec2(0.,.105),vec2(.038,.086),aaDesk);
    float monitor=max(screen,stand)*step(.49,scheme)*(1.-lobby)*step(deskZ+.48,z);
    furniture=mix(furniture,vec3(.022,.031,.036)*(.77+.47*display.y),monitor);
    coverage=max(coverage,monitor)*nearDetail;
    wall=mix(wall,furniture,coverage);
    glow*=1.-coverage;
  }

  vec3 daylight=mix(vec3(1.,.55,.24),vec3(1.,.9,.74),.22+.46*floorKey+.13*suite+.17*attic);
  daylight=mix(daylight,vec3(1.,.58,.275),lobby);
  vec3 inside=wall*.72+daylight*glow*.53;
  vec3 screen=vec3(.163,.169,.158);
  if(night>0.){
    // Pairs of suites share a circuit. Stagger the remaining switches
    // across each storey so there are dark wings and bright work floors.
    float circuit=roomHash(vec2(floor(zone*.5)+1.42*site.x,id.y+3.1));
    float occupied=smoothstep(.63-.46*floorKey,.92-.48*floorKey,.62*circuit+.38*suite);
    float level=mix(.015,.56+.56*smoothstep(.12,.76,floorKey),occupied)*(.83+.17*suite);
    level=mix(level,.51+.38*suite,lobby);
    // Office lighting stays neutral through tinted glass. Reception and
    // shop floors have warmer light at a lower interior exposure.
    vec3 source=mix(vec3(.83,.965,1.12),vec3(1.04,1.,.91),.56*suite+.35*floorKey);
    source=mix(source,vec3(1.,.65+.13*circuit,.36+.14*circuit),lobby);
    // At a high angle only the floor and lower walls are visible. Bounce
    // light under the actual ceiling rails and across the slab edge.
    float pool=floorHit*(.12+.17*ends*exp(-2.2*rail))*(.62+.38*smoothstep(0.,.54,z));
    float wash=.31*smoothstep(.63,.985,y)*(1.-ceiling)+.19*smoothstep(.62,.92,face.y);
    vec3 radiance=source*level;
    vec3 lit=vec3(.005,.012,.022)+radiance*(wall*1.91+pool+wash+.068+2.48*glow);
    inside=mix(inside,lit,night);
    screen=mix(screen,vec3(.012,.02,.024)+radiance*.39,night);
  }

  // A few neighboring fabric shades stop at different heights.
  vec2 fabric=face*size+slope*.115;
  float drop=size.y*(.36+.44*roomHash(key+4.2)+.13*paneID);
  float lowered=step(.68,roomHash(key+6.1)+.14*(paneID-.5))*(1.-lobby)*step(.115,z);
  lowered*=smoothstep(.0,.027+fw.x,min(fabric.x,size.x-fabric.x));
  float blind=lowered*smoothstep(drop-fw.y,drop+fw.y,fabric.y);
  screen*=.72+.28*smoothstep(.0,.24,size.y-fabric.y);
  inside=mix(inside,screen,blind*.83);
  inside*=1.-lowered*.72*ribbon(fabric.y-drop,.018,fw.y);

  // Keep the captured environment continuous over the façade. A slight
  // bend at the seal changes the highlight without tiling the reflection.
  vec2 margin=min(face,1.-face)*size;
  float seal=min(margin.x,margin.y);
  vec3 ray=reflect(-eye,wn);
  ray+=right*(.004*(paneID-.5)+.012*(face.x-.5)*(1.-smoothstep(.0,.16,seal)));
  vec3 reflected=vec3(.14,.22,.28);
  #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
    reflected=textureCubeUV(envMap,envMapRotation*normalize(ray),.088).rgb;
  #endif
  vec3 sky=reflected*vec3(.56,.731,.841)*(1.-.92*night);
  float fresnel=pow(1.-facing,4.);
  float blend=mix(.305+.036*paneID-.081*night,.87-.12*night,fresnel);
  vec3 tint=mix(diffuseColor.rgb,sqrt(diffuseColor.rgb),night*.74);
  vec3 pane=mix(inside,sky,blend)*tint+totalSpecular*.29;
  float recess=min(margin.x,size.y*(1.-face.y));
  pane*=.64+.36*smoothstep(.01,.19,recess);

  // A shallow gasket, aluminium bead and occasional operable upper sash.
  float mull=abs((face.x-.5)*size.x);
  float sash=abs((1.-face.y)*size.y-.63);
  float split=step(2.18,size.x);
  float vent=step(.45,roomHash(vec2(site.x,1.7)))*step(2.5,size.y)*(1.-lobby);
  float joint=min(min(mull+8.*(1.-split),sash+8.*(1.-vent)),seal);
  float frame=ribbon(joint,.036,pixel);
  float bead=ribbon(joint-.024,.006,pixel)*nearDetail;
  vec3 edgeMetal=vec3(.022,.029,.034)+totalSpecular*.16+sky*(.064+.38*bead);
  outgoingLight=mix(pane,edgeMetal,frame*.96);
}
#include <opaque_fragment>
`

export function bayMaterial() {
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.18,
    metalness: 0.29,
    side: T.DoubleSide,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.night = dusk
    shader.vertexShader =
      'attribute vec2 roomSite; varying vec4 room;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nroom=vec4(uv,roomSite);')
    shader.fragmentShader = helpers + shader.fragmentShader.replace('#include <opaque_fragment>', interior)
  }
  return material
}

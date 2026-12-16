import * as T from 'three'
import { dusk } from './daylight.js'
import { groundY } from './world.js'

const cells = 6,
  extent = 2.45

// One draw contains the projection, column, tier badge, glints and three
// optional storage bands. position.z selects the part in the shared shader.
export function beaconGeometry() {
  const g = new T.BufferGeometry(),
    p = [],
    index = []
  for (let j = 0; j <= cells; j++)
    for (let i = 0; i <= cells; i++) {
      const k = p.length / 3
      p.push(((i * 2) / cells - 1) * extent, ((j * 2) / cells - 1) * extent, 0)
      if (i && j) index.push(k - cells - 2, k - cells - 1, k - 1, k - 1, k - cells - 1, k)
    }
  for (let i = 1; i < 42; i++) {
    const k = p.length / 3
    p.push(-1, -1, i, 1, -1, i, -1, 1, i, 1, 1, i)
    index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
  }
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('floorY', new T.BufferAttribute(new Float32Array(p.length / 3), 1))
  g.setIndex(index)
  // The vertex shader can raise the column above its source geometry.
  g.boundingSphere = new T.Sphere(new T.Vector3(0, 13, 0), 16)
  return g
}

// Drape just the light pool over the paving, once per change of site.
// Sample the supporting floor rather than the deck above an underpass.
export function placeBeacon(g, { x, y, z }, yaw, scale = 1) {
  // The largest crate also has the widest halo. Keep its last fading
  // wave within the open paving at the edge of the waterfront.
  const radius = Math.min(extent, 2.55 / scale)
  const { position, floorY } = g.attributes
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  for (let i = 0; i < (cells + 1) ** 2; i++) {
    const column = i % (cells + 1),
      row = Math.floor(i / (cells + 1))
    const localX = ((column * 2) / cells - 1) * radius,
      localZ = ((row * 2) / cells - 1) * radius
    position.setXY(i, localX, localZ)
    const a = localX * scale,
      b = localZ * scale
    const dy = groundY(x + a * c + b * s, z - a * s + b * c, y) - y
    floorY.setX(i, (0.042 + (Math.abs(dy) < 0.32 ? dy : 0)) / scale)
  }
  position.needsUpdate = true
  floorY.needsUpdate = true
  return radius
}

// The final three planes carry the suspended storage bands. At long
// range only the ground pool, main column and badge need vertices.
export function showBeacon(g, rank, distance, unclaimed) {
  const planes = distance > 64 ? 2 : rank === 3 ? 41 : unclaimed ? 6 + rank * 4 : 10 + rank * 9
  g.setDrawRange(0, 6 * (cells * cells + planes))
}

const common = /* glsl */ `
  uniform float sinceLand, sinceClaim, opacity, night, phase, rangeFx, rank, boxScale;
  uniform vec3 accent;
  uniform float padRadius;
  varying vec2 st;
  varying float part, alpha, tint;
`
const vertexShader =
  common +
  /* glsl */ `
  attribute float floorY;
  void main(){
    part=position.z;
    st=position.xy;
    alpha=opacity;
    tint=0.;
    float launch=smoothstep(0.,.34,sinceLand);
    bool claimed=sinceClaim>=0.;
    float clearView=smoothstep(1.87,4.8,rangeFx);
    vec3 p;
    if(part<.5){
      p=(modelViewMatrix*vec4(st.x,floorY,st.y,1.)).xyz;
    }else if(part<1.5){
      float lift=.5+.5*st.y;
      float beam=launch*(1.-smoothstep(0.,.49,sinceClaim));
      float top=min(26.,3.48+rank*.85+.092*rangeFx);
      float y=beam*(.66+lift*top);
      p=(modelViewMatrix*vec4(0.,y,0.,1.)).xyz;
      p.x+=st.x*boxScale*beam*(.51+.005*rangeFx)*(.91+.36*lift);
      alpha*=clearView*beam;
    }else if(part<2.5){
      float t=clamp(sinceClaim*2.8,0.,1.);
      float y=1.66+.11*sin(sinceLand*2.87+phase)+min(2.5,.018*rangeFx)+.92*t;
      p=(modelViewMatrix*vec4(0.,y,0.,1.)).xyz;
      float size=(.216+.014*rangeFx)*(1.-t*t)*launch*smoothstep(1.3,3.74,rangeFx);
      p.xy+=st*size*boxScale;
      alpha*=clearView*(1.-t)*launch;
    }else if(part>38.5){
      // Stagger three suspended data layers. At collection each contracts
      // and rises on its own delay instead of leaving an empty marker.
      float layer=part-39.;
      float t=clamp((sinceClaim-.11*layer)*1.46,0.,1.);
      float radius=(.87-.056*layer)*launch*(1.-t*t);
      float y=1.022+.106*layer+.044*sin(sinceLand*3.+layer*.75)+1.39*t;
      vec2 plane=st*radius;
      p=(modelViewMatrix*vec4(plane.x,y,plane.y,1.)).xyz;
      alpha*=launch*clearView*(1.-t)*(1.-smoothstep(15.,44.,rangeFx));
    }else{
      float a=fract(.618034*part+phase);
      float b=fract(.64613*part+fract(.2183*part)*4.381+phase*1.71);
      float c=fract(.4383*part+b*.984);
      float age=claimed?clamp((sinceClaim-b*.15)/(.63+.56*a),0.,1.):fract(a+sinceLand*(.41+b*.29));
      float angle=part*2.4+phase+.52*c;
      float distanceFx=.63+.45*b+.18*age;
      float rise=.073+1.74*age*(.38+b);
      if(claimed){
        if(rank<1.5){
          // Pixel-sized fragments fan out in a low expanding scan.
          distanceFx=.31+age*(1.76-age*.63)*(.52+b);
          rise=.24+.23*a+age*(1.14+1.62*c);
        }else if(rank<2.5){
          // Two interleaved streams ascend along opposite helices.
          angle=phase+mod(part,2.)*3.141593+age*5.4+c*.78;
          distanceFx=(.42+.53*b)*(.85+sin(age*3.141593));
          rise=.28+age*(1.83+1.92*c);
        }else{
          angle+=age*.76;
          distanceFx=.23+(.46+1.36*b)*age*(2.-age);
          rise=.28+age*(2.13+2.74*c)-1.86*age*age+.22*a;
        }
      }else angle+=1.69*age;
      vec3 center=vec3(sin(angle)*distanceFx,rise,cos(angle)*distanceFx);
      p=(modelViewMatrix*vec4(center,1.)).xyz;
      vec2 dir=rank<2.5?vec2(1.,0.):vec2(cos(angle),sin(angle));
      float envelope=smoothstep(.0,.09,age)*(1.-smoothstep(.53,1.,age));
      float size=(.015+.014*b)*envelope*(claimed?1.62:.71);
      size=min(size*boxScale,max(0.,-p.z)*.016);
      p.xy+=size*(st.x*dir+st.y*vec2(-dir.y,dir.x)*(rank>2.5?1.46:1.));
      tint=b;
      alpha*=envelope*(1.-smoothstep(25.,64.,rangeFx))*(claimed?1.:launch*.69);
      alpha*=smoothstep(.4,2.34,-p.z);
    }
    gl_Position=projectionMatrix*vec4(p,1.);
  }
`
const fragmentShader =
  common +
  /* glsl */ `
  float band(float q,float radius,float aa){
    return 1.-smoothstep(radius,radius+aa,abs(q));
  }
  void main(){
    if(alpha<.001)discard;
    float energy=0., shade=0.;
    vec3 base=accent*(.32+.68*accent);
    vec3 edge=mix(accent,vec3(1.),.4);
    vec3 col=base;
    if(part<.5){
      float d=length(st);
      float aa=clamp(fwidth(d),.004,.134);
      float a=atan(st.y,st.x+.00001)+phase;
      float ready=smoothstep(-.11,.44,sinceLand);
      float close=1.-smoothstep(0.,.61,sinceClaim);
      float age=sinceClaim>=0.?sinceClaim:sinceLand;
      float ripple=clamp(age*1.24,0.,1.);
      float ring=1.04+.107*ready+.03*sin(sinceLand*3.);
      float sweep=.5+.5*sin((rank+2.)*a+sinceLand*2.);
      float sparks=smoothstep(.85,.99,cos((12.*rank)*a));
      float arc=band(d-ring,.012,aa)*(.17+.81*smoothstep(.05,.54,sweep));
      float ticks=band(d-ring-.092,.042,aa)*sparks;
      float offset=ripple*(padRadius-.72);
      float pulse=band(d-.64-offset,.027,.025+aa)*(1.-ripple)*step(0.,age);
      float glow=exp(-5.3*abs(d-.82))*(.26+.21*night);
      float foot=length(max(abs(st)-vec2(.582,.396),vec2(0.)));
      shade=.66*exp(-8.4*foot)*smoothstep(-2.,0.,sinceLand)*step(sinceClaim,-.0001);
      float echo=0.;
      if(rank>1.5)echo=.54*band(d-.44-offset,.016,.024+aa);
      if(rank>2.5)echo+=.33*band(d-.24-offset,.013,.017+aa);
      energy=close*(arc+.46*ticks+glow)*(.48+.52*ready)+pulse+echo*(1.-ripple)*step(0.,age);
      float cut=1.-smoothstep(padRadius-.117,padRadius,d);
      energy*=cut;
      shade*=cut;
      col=mix(base,edge,min(1.,pulse*.62+arc*.45))*1.68;
    }else if(part<1.5){
      float y=clamp(.5+.5*st.y,0.,1.);
      float x=abs(st.x);
      float mist=exp(-3.8*x*x);
      float braid=.22*sin(y*12.-sinceLand*2.);
      float core=rank<1.5?exp(-23.*x):exp(-31.*abs(x-abs(braid)));
      if(rank>2.5)core+=.68*exp(-23.*x);
      float stripe=pow(.5+.5*sin(y*18.-sinceLand*4.),3.);
      energy=(.17*mist+.45*core)*(.7+.3*stripe)*pow(1.-y,1.73)*smoothstep(0.,.048,y);
      col=mix(base,edge,min(.7,.53*core))*1.84;
    }else if(part<2.5){
      vec2 p=abs(st);
      float aa=clamp(fwidth(st.x),.012,.119);
      float ink, hot;
      if(rank<1.5){
        vec2 q=p-vec2(.216,.48);
        float device=length(max(q,0.))+min(0.,max(q.x,q.y))-.105;
        ink=band(device,.047,aa);
        float signal=length(st);
        hot=band(p.x,.107,aa)*band(p.y-.397,.029,aa);
        hot+=(band(signal-.599,.026,aa)+band(signal-.834,.028,aa))*smoothstep(.795,.876,p.x/max(.01,signal));
        shade=.73*(1.-smoothstep(.0,.05+aa,device));
      }else if(rank<2.5){
        float chip=max(p.x,p.y);
        float pins=min(p.y,abs(p.y-.274));
        ink=band(chip-.488,.043,aa)+band(p.x-.697,.091,aa)*band(pins,.037,aa);
        hot=band(st.y+.80*p.x-.196,.076,aa)*(1.-smoothstep(.31,.344+aa,p.x));
        hot=max(hot,band(p.x,.068,aa)*band(st.y+.052,.217,aa));
        shade=.77*(1.-smoothstep(.49,.54+aa,chip));
      }else{
        float offset=st.y-.247*p.x+.16;
        float rack=min(abs(offset),abs(abs(offset)-.295));
        float plate=band(p.x,.564,aa);
        float lid=1.-smoothstep(.15,.15+aa,abs(st.y-.454)+p.x*.257);
        ink=band(rack,.084,aa)*plate;
        hot=max(lid,band(rack,.048,aa)*band(p.x-.751,.047,aa));
        shade=.77*band(offset,.409,aa)*band(p.x,.589,aa);
      }
      energy=ink+hot+.13*exp(-3.8*dot(p,p));
      col=mix(base,edge,min(1.,hot))*1.64;
    }else if(part>38.5){
      float layer=part-39.;
      float d=length(st), aa=clamp(fwidth(d),.008,.144);
      float a=atan(st.y,st.x+.00001)+phase-sinceLand*(.85+.094*layer)+.8*layer;
      float tip=smoothstep(.91,.994,cos(3.*a));
      float wave=smoothstep(-.32,.83,cos(3.*a+.84));
      energy=(band(d-.893,.012,aa)*(.12+.61*wave)+tip*band(d-.893,.036,aa))*min(1.,.072/aa);
      col=mix(base,edge,tip)*1.67;
    }else{
      vec2 p=abs(st);
      float r=rank<1.5?max(p.x,p.y)*1.28:p.x+p.y;
      if(rank>1.5&&rank<2.5)r=abs(st.y+.83*p.x-.33)*1.68+p.x*.68;
      if(rank>2.5&&tint>.61)r=min(r*1.44,min(p.x,p.y)*4.+max(p.x,p.y)*.82);
      float core=1.-smoothstep(.18,.91,r);
      energy=core+.47*exp(-2.7*r*r);
      col=mix(base,edge,tint*.92)*2.16;
    }
    float shine=alpha*clamp(energy,0.,1.);
    gl_FragColor=vec4(col,shine);
    #include <colorspace_fragment>
    gl_FragColor.rgb*=shine;
    gl_FragColor.a=min(1.,.61*shine+shade*alpha);
  }
`

export function beaconMaterial(id) {
  return new T.ShaderMaterial({
    uniforms: {
      sinceLand: { value: 0 },
      sinceClaim: { value: -1 },
      opacity: { value: 1 },
      night: dusk,
      phase: { value: id * 1.77 },
      boxScale: { value: 1 },
      padRadius: { value: extent },
      rank: { value: 3 },
      accent: { value: new T.Color() },
      rangeFx: { value: 0 },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    forceSinglePass: true,
    side: T.DoubleSide,
  })
}

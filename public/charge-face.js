import * as T from 'three'
import { CAPACITY } from './motion.js'

// All three readouts share the same uniforms. The number represents the
// confirmed reserve. The thin second sweep shows an in-progress refill.
const palette = /* glsl */ `
  uniform float clock, flash, energy, recharge;
  const vec3 frost=vec3(.026,.818,1.);
  const vec3 amber=vec3(1.,.288,.037);
  float lowPower() {
    return step(energy,.2) * (1.-step(.001,recharge));
  }
  vec3 tint() {
    return mix(frost,amber,lowPower());
  }
  float sweep(float t) {
    float filling=step(.001,recharge);
    float edge=mix(energy,1.,recharge);
    return filling*(.29*step(t,edge)+.75*exp(-abs(t-edge)*9.));
  }
`

const faceVertex = /* glsl */ `
  varying vec2 panel, glint;
  void main(){
    panel=(uv-.5)*2.;
    vec4 eye=modelViewMatrix*vec4(position,1.);
    mat3 local=mat3(modelViewMatrix);
    vec3 dir=normalize(-eye.xyz);
    glint=vec2(dot(normalize(local[0]),dir), dot(normalize(local[1]),dir));
    gl_Position=projectionMatrix*eye;
  }
`

// Short chamfers on the segments stay legible even when the disc is only
// fifty pixels across. The status lamp is visible on the lower half.
const dialFragment = /* glsl */ `
  varying vec2 panel, glint;
  ${palette}
  float ink(float distanceToEdge, float aa) {
    return 1.-smoothstep(-aa,aa,distanceToEdge);
  }
  float bar(vec2 p,float a) {
    p=abs(p);
    return max(p.y-.026, p.x+.88*p.y-a);
  }
  float number(vec2 p, int n, float aa) {
    const int strokes[10]=int[10](63,6,91,79,102,109,125,7,127,111);
    int mask=strokes[n];
    float d=1.;
    if((mask&1)!=0)  d=min(d,bar(p-vec2(0.,.219),.12));
    if((mask&2)!=0)  d=min(d,bar(p.yx-vec2(.109,.122),.108));
    if((mask&4)!=0)  d=min(d,bar(p.yx-vec2(-.109,.122),.108));
    if((mask&8)!=0)  d=min(d,bar(p-vec2(0.,-.219),.12));
    if((mask&16)!=0) d=min(d,bar(p.yx-vec2(-.109,-.122),.108));
    if((mask&32)!=0) d=min(d,bar(p.yx-vec2(.109,-.122),.108));
    if((mask&64)!=0) d=min(d,bar(p,.12));
    return ink(d,aa);
  }
  void main(){
    vec2 p=panel-glint*.054;
    float r=length(p);
    float aa=max(.005,fwidth(r)*.58);
    float u=atan(p.x,p.y+.00001)/6.2831853+.5;
    float phase=(u-.10)*1.25;
    float t=clamp(phase,0.,1.);
    float cell=t*${CAPACITY.toFixed(1)};
    float cells=ink(abs(fract(cell)-.5)-.405,aa*3.65);
    float tick=ink(abs(fract(80.*u)-.5)-.14,aa*10.);
    float index=(floor(cell)+.5)/${CAPACITY.toFixed(1)};
    float on=step(index,energy);
    float contour=ink(abs(r-.765)-.064,aa);
    float power=(.053+.79*on+sweep(t))*cells;
    float low=lowPower();
    vec3 light=tint();
    float blink=.74+.26*cos(clock*6.);
    vec3 col=mix(vec3(.004,.014,.025),vec3(.012,.048,.063),smoothstep(-.42,.84,p.y));
    col+=vec3(.135,.259,.285)*tick*ink(abs(r-.91)-.021,aa);
    col+=light*.32*ink(abs(r-.854)-.005,aa);
    col+=light*power*contour;
    col+=light*(.08+.11*flash+.08*low*blink)*exp(-abs(r-.748)*10.);
    col+=light*ink(abs(r-.59)-.006,aa)*(.16+.64*exp(-fract(u+.175*clock)*8.));
    int count=int(floor(energy*${CAPACITY.toFixed(1)}+.5));
    float a=number(p-vec2(-.196,.008),count/10,aa);
    float b=number(p-vec2(.196,.008),count%10,aa);
    col+=mix(vec3(.64,.952,1.),amber,low)*max(a,b)*mix(1.,blink,low);
    vec2 mark=vec2(abs(p.x), p.y-.403);
    col+=light*ink(max(abs(mark.y+.48*mark.x)-.023,mark.x-.129),aa);
    float barMask=ink(max(abs(p.y+.411)-.025,abs(p.x)-.224),aa);
    col+=light*barMask*(.15+.84*step(.5+p.x/.45,energy));
    vec2 q=vec2(abs(p.x),p.y+.745);
    col+=mix(amber,frost,step(.001,recharge))*ink(max(abs(q.y)-.029,q.x-.154),aa);
    // A shallow crescent of reflected sky rides above the dial.
    float shine=panel.y-.31*panel.x-.12*glint.x;
    col+=vec3(.044,.066,.081)*smoothstep(.32,.36,shine)*(1.-r*.5);
    col+=vec3(.13,.18,.23)*pow(max(0.,shine-.25),4.);
    col*=1.-.5*smoothstep(.88,1.,length(panel));
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
  }
`

const bandFragment = /* glsl */ `
  varying vec2 panel, glint;
  ${palette}
  void main(){
    vec2 p=panel-glint*.043;
    float aa=max(.004,fwidth(p.y));
    vec2 grid=abs(fract(p*vec2(11.,8.))-.5);
    vec3 col=vec3(.004,.017,.028)+.022*frost*smoothstep(.42,.48,max(grid.x,grid.y));
    float phase=fract(.12*clock+.42*p.x);
    float wave=.07+.26*sin(7.*p.x+clock*1.73)+.19*sin(13.*p.x-clock*2.8)
               +.21*(.4+flash)*cos(20.*p.x+.6*clock);
    float d=abs(p.y-wave);
    vec3 trace=tint()*(.57+.68*phase);
    col+=trace*(.77*(1.-smoothstep(.014,.032+aa,d))+.23*exp(-11.*d));
    float count=clamp(.5+.6*p.x,0.,1.);
    float tick=smoothstep(.11,.21,abs(fract(12.*count)-.5));
    float edge=(1.-smoothstep(.815,.875,abs(p.x)));
    col+=tint()*tick*edge*(1.-smoothstep(.066,.09+aa,abs(p.y+.72)))*
         (.14+.73*step(count,energy)+sweep(count));
    col+=mix(frost,amber,step(.34,p.x))*edge*step(.707,p.y)*step(p.y,.752);
    col+=vec3(.023,.062,.07)*smoothstep(.24,.3,p.y-.26*p.x);
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
  }
`

export function screenMaterial(state, wrist = false) {
  const material = new T.ShaderMaterial({
    uniforms: state,
    vertexShader: faceVertex,
    fragmentShader: wrist ? bandFragment : dialFragment,
  })
  material.name = wrist ? '腕带 · 脉冲波' : '极光 · 余量'
  return material
}

export function cellMaterial(state) {
  const material = new T.ShaderMaterial({
    uniforms: state,
    vertexShader: `
      attribute float threshold;
      varying float t;
      void main(){
        t=threshold;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying float t;
      ${palette}
      void main() {
        float live=step(t,energy);
        float ripple=.95+.05*cos(t*12.-clock*2.);
        vec3 color=tint()*ripple*(.025+.90*live+.25*flash+sweep(t));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`,
  })
  material.name = '极光 · 能量格'
  return material
}

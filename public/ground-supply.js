import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Panels, sides } from './ferry-mesh.js'

// One beveled module can be a handheld, the base or die of a chip,
// or one of three removable storage trays. Sizes here are in metres.
function shell(panel, color, width, depth, y0, y1, cut, bevel = 0) {
  const x = width / 2,
    z = depth / 2
  const corners = [
    [-x + cut, z],
    [x - cut, z],
    [x, z - cut],
    [x, -z + cut],
    [x - cut, -z],
    [-x + cut, -z],
    [-x, -z + cut],
    [-x, z - cut],
  ]
  const at = (i, y) => {
    const [a, b] = corners[i]
    const inset = y === y1 ? bevel : 0
    return [a - Math.sign(a) * inset, y, b - Math.sign(b) * inset]
  }
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8
    panel.patch(color, at(i, y0), at(j, y0), at(j, y1 - bevel), at(i, y1 - bevel))
    if (bevel) panel.patch(color, at(i, y1 - bevel), at(j, y1 - bevel), at(j, y1), at(i, y1))
  }
  for (const [a, b, c, d] of [
    [0, 1, 2, 7],
    [7, 2, 3, 6],
    [6, 3, 4, 5],
  ]) {
    panel.patch(color, at(a, y1), at(b, y1), at(c, y1), at(d, y1))
    panel.patch(color, at(d, y0), at(c, y0), at(b, y0), at(a, y0))
  }
}

export function moduleGeometry() {
  const body = new Panels(),
    lamps = new Panels()
  const rubber = 0x101925,
    carbon = 0x273448,
    alloy = 0x8d9ba5,
    ceramic = 0xeaf3f5
  shell(body, carbon, 0.789, 0.521, -0.105, 0.079, 0.062)
  shell(body, alloy, 0.814, 0.553, -0.126, -0.085, 0.066, 0.009)
  shell(lamps, 0xffffff, 0.802, 0.536, 0.031, 0.069, 0.063)
  shell(body, ceramic, 0.826, 0.563, 0.067, 0.11, 0.068, 0.011)
  shell(body, rubber, 0.445, 0.399, 0.11, 0.127, 0.052, 0.009)
  shell(body, 0x6b7883, 0.412, 0.373, 0.126, 0.131, 0.04)
  // Thin flush light panels need only a single outward-facing quad.
  function face(color, x, y, z, w, h, axis) {
    const side = Math.sign(axis === 'x' ? x : z)
    const at = (u, v) => (axis === 'x' ? [x, y + v * h, z - side * u * w] : [x + side * u * w, y + v * h, z])
    lamps.patch(color, at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0.5), at(-0.5, 0.5))
  }
  // Insets, luminous bus strips and contacts are fixed in each tray.
  for (const s of sides) {
    body.box(rubber, 0, -0.028, s * 0.263, 0.406, 0.079, 0.014)
    for (let j = 0; j < 7; j++) face(0xe1eeff, s * (-0.158 + 0.035 * j), -0.025, s * 0.271, 0.029, 0.028, 'z')
    for (let i = 0; i < 3; i++) face(0xffffff, s * (0.109 + i * 0.034), -0.025, s * 0.271, 0.018, 0.03, 'z')
    body.box(rubber, s * 0.392, -0.008, 0, 0.033, 0.14, 0.33)
    for (let i = 0; i < 5; i++) {
      const z = (i - 2) * 0.059
      body.box(alloy, s * 0.41, -0.05, z, 0.036, 0.049, 0.033)
      face(0xffffff, s * 0.41, 0.029, z, 0.023, 0.064, 'x')
    }
    // Inset fins on the lid, brushed seams and short recessed catches.
    body.box(carbon, s * 0.299, 0.111, 0, 0.1, 0.008, 0.152)
    for (let i = -2; i <= 2; i++) body.box(alloy, s * 0.299, 0.117, i * 0.027, 0.078, 0.006, 0.012)
    body.box(alloy, 0, 0.111, s * 0.236, 0.348, 0.009, 0.023)
    body.box(carbon, 0, 0.117, s * 0.236, 0.208, 0.006, 0.014)
    for (const d of sides) {
      body.box(carbon, s * 0.29, 0.007, d * 0.261, 0.095, 0.244, 0.062)
      body.box(ceramic, s * 0.29, -0.014, d * 0.288, 0.073, 0.113, 0.015)
      body.box(rubber, s * 0.29, -0.019, d * 0.296, 0.044, 0.047, 0.004)
      face(0xffffff, s * 0.29, -0.019, d * 0.299, 0.029, 0.021, 'z')
      body.box(alloy, s * 0.29, 0.113, d * 0.17, 0.097, 0.024, 0.124)
      body.box(carbon, s * 0.29, 0.124, d * 0.165, 0.066, 0.007, 0.09)
      lamps.patch(
        0xffffff,
        [s * 0.29 - 0.022, 0.129, d * 0.165 + 0.032],
        [s * 0.29 + 0.022, 0.129, d * 0.165 + 0.032],
        [s * 0.29 + 0.022, 0.129, d * 0.165 - 0.032],
        [s * 0.29 - 0.022, 0.129, d * 0.165 - 0.032],
      )
      body.rod(alloy, [s * 0.29, 0.127, d * 0.261], [s * 0.29, 0.133, d * 0.261], 0.02, 0.016, 8)
      body.rod(rubber, [s * 0.29, 0.133, d * 0.261], [s * 0.29, 0.134, d * 0.261], 0.008, 0.008, 6)
    }
  }
  // The last face is the screen. It shares the same signed-distance
  // symbols as the overhead badge even when the lid rotates out of view.
  lamps.unwrap(() => [2, 2])
  lamps.patch(
    0xffffff,
    [-0.17, 0.132, 0.17],
    [0.17, 0.132, 0.17],
    [0.17, 0.132, -0.17],
    [-0.17, 0.132, -0.17],
  )
  lamps.unwrap((p) => [p.x / 0.17, -p.z / 0.17])
  return { body: body.geometry(), lamps: lamps.geometry() }
}

const icons = /* glsl */ `
  float segment(vec2 p, vec2 a, vec2 b) {
    vec2 v = b - a;
    return length(p - a - v * clamp(dot(p - a,v)/dot(v,v),0.,1.));
  }
  float mark(vec2 p,float symbol) {
    vec2 q = vec2(abs(p.x),p.y);
    if(symbol<.5){
      float a=segment(q,vec2(0.,.45),vec2(.37,.33));
      float b=segment(q,vec2(.37,.33),vec2(.32,-.18));
      float c=segment(q,vec2(.32,-.18),vec2(0.,-.45));
      return min(a,min(b,c))-.085;
    }
    if(symbol<1.5){
      vec2 d=abs(p);
      return max(max(d.x,d.y)-.454,min(d.x,d.y)-.146);
    }
    if(symbol<2.5){
      float a=segment(q,vec2(0.,.409),vec2(.36,.099));
      float b=segment(q,vec2(0.,.019),vec2(.36,-.291));
      return min(a,b)-.094;
    }
    if(symbol<3.5){
      float head=segment(q,vec2(0.,.406),vec2(.361,.047))-.108;
      float stem=max(q.x-.114,abs(q.y+.06)-.355);
      return min(head,stem);
    }
    // A diamond lid over two open shelves, matching the three real decks.
    float edge=q.x-.492;
    float lid=abs(q.y-.296)+.368*q.x-.184;
    float fold=q.y-.338*q.x;
    float lower=min(abs(fold+.187),abs(fold+.478))-.081;
    return max(edge,min(lid,lower));
  }
  float fill(float d,float aa){return 1.-smoothstep(-aa,aa,d);}
`

export function lampMaterial() {
  return new T.ShaderMaterial({
    vertexColors: true,
    vertexShader: /* glsl */ `
      attribute float emblem;
      varying float icon;
      varying vec3 light;
      varying vec2 st;
      void main(){
        icon=emblem;
        light=color*instanceColor;
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: /* glsl */ `
      varying float icon;
      varying vec3 light;
      varying vec2 st;
      ${icons}
      void main(){
        vec3 col=light*1.35;
        if (st.x<1.5){
          vec2 p=st*.74;
          float aa=clamp(fwidth(p.x),.008,.15);
          float line=fill(mark(p,icon),aa);
          vec2 q=abs(st);
          float shape=max(max(q.x,q.y),q.x+q.y-.817);
          float rim=abs(shape-.915);
          if(icon>2.5){
            float pins=min(q.y,abs(q.y-.324));
            float width=icon>3.5?.039:.069;
            float strip=max(abs(q.x-.776)-width,pins-.046);
            line=max(line,fill(strip,aa));
          }
          col=mix(vec3(.008,.018,.032),light,.045+.20*line+.70*fill(rim-.021,aa));
          col+=line*light*1.42;
          col+=vec3(.026,.031,.039)*smoothstep(.26,.29,st.y-.34*st.x);
        }
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
}

const transparent = {
  transparent: true,
  depthWrite: false,
  side: T.DoubleSide,
  forceSinglePass: true,
}

export function badgeMaterial() {
  return new T.ShaderMaterial({
    ...transparent,
    vertexShader: /* glsl */ `
      attribute float symbol;
      varying float icon;
      varying vec3 tint;
      varying vec2 st;
      varying float opacityFx;
      void main(){
        st=position.xy*2.;
        tint=instanceColor;
        icon=symbol;
        vec4 center=modelViewMatrix*instanceMatrix[3];
        float unit=max(.001,-center.z/projectionMatrix[1][1]);
        // A small screen-space minimum keeps the outline legible on approach.
        float width=min(.45*unit,.483+.063*unit);
        center.xy+=position.xy*width;
        float tilt=length(viewMatrix[1].xz);
        center.y+=.47*width+.287*tilt*instanceMatrix[0].x;
        opacityFx=smoothstep(.35,1.32,-center.z)*(1.-smoothstep(78.,100.,-center.z));
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader: /* glsl */ `
      varying float icon;
      varying vec3 tint;
      varying vec2 st;
      varying float opacityFx;
      ${icons}
      void main(){
        vec2 p=st;
        vec2 q=abs(p);
        float aa=clamp(fwidth(p.x)*.68,.007,.135);
        float r=length(p);
        float shape=r-.741;
        float pins=1.;
        if(icon>3.5){
          shape=max(q.x,.5*q.x+.866*q.y)-.76;
        }else if(icon>2.5){
          vec2 corner=max(q-.55,vec2(0.));
          shape=length(corner)-.155;
          float across=min(q.x,q.y);
          float tip=max(q.x,q.y);
          pins=max(max(.685-tip,tip-.91),min(across,abs(across-.389))-.082);
        }
        float line=fill(mark(p,icon),aa);
        float edge=fill(shape,aa);
        float metal=fill(pins,aa);
        float halo=.29*fill(shape-.097,.096);
        vec3 ink=vec3(.005,.013,.026);
        vec3 col=mix(ink,ink+.071*tint,smoothstep(-.4,.7,p.y));
        col=mix(col, mix(tint,vec3(1.),icon<2.5?.95:.19),line);
        col=mix(col,tint,max((1.-fill(shape+.104,aa))*edge,metal));
        float alpha=max(halo,max(edge,metal));
        gl_FragColor=vec4(col,opacityFx*alpha);
        #include <colorspace_fragment>
      }`,
  })
}

// One ground disc, up to two ribbons in the gaps and six rising glints.
// They share a draw and the same phase as their moving solid modules.
export function haloGeometry() {
  // A fan lets the eight edges follow the terrain independently without
  // giving every pickup its own mesh. The closing vertex reuses edge zero.
  const disc = new T.CircleGeometry(1, 8)
  for (let i = 1; i < disc.attributes.uv.count; i++) disc.attributes.uv.setX(i, (i - 1) % 8)
  const lights = Array.from({ length: 8 }, (_, i) => new T.PlaneGeometry(2, 2).translate(0, 0, i + 1))
  return mergeGeometries([disc, ...lights])
}

export function haloMaterial() {
  return new T.ShaderMaterial({
    ...transparent,
    premultipliedAlpha: true,
    vertexShader: /* glsl */ `
      attribute vec4 stack, floorA, floorB;
      varying vec2 st;
      varying float part, phase, fade;
      varying vec3 tint;
      void main(){
        part=position.z;
        st=position.xy;
        tint=instanceColor;
        float rank=stack.x;
        float scale=instanceMatrix[0].x;
        phase=stack.w;
        vec4 center=instanceMatrix[3];
        vec4 v=modelViewMatrix*center;
        float nearby=1.-smoothstep(20.,52.,-v.z);
        fade=1.;
        if(part<.5){
          // Only the ground projection follows the site's slope.
          vec4 heights=uv.x<4.?floorA:floorB;
          float y=heights[int(mod(uv.x,4.))]*length(st);
          v=modelViewMatrix*(center+vec4(st.x*scale,y,st.y*scale,0.));
        }else if(part<2.5){
          float enabled=step(part+.5,rank)*nearby;
          float y=stack.y+(part-.5)*stack.z;
          v=modelViewMatrix*(center+vec4(st.x*.73*enabled*scale,y,st.y*.73*enabled*scale,0.));
          fade=enabled;
        }else{
          float age=fract(part*.715+phase*.24);
          float theta=2.4*part+.41*phase+age*.84;
          float d=(.435+.114*fract(.47*part))*scale;
          float h=(stack.y+stack.z*(rank-1.)+.18)*age;
          v=modelViewMatrix*(center+vec4(d*cos(theta),h,d*sin(theta),0.));
          fade=nearby*smoothstep(0.,.17,age)*(1.-smoothstep(.61,1.,age))*step(1.5,rank);
          float size=fade*.009*rank;
          v.xy+=st*vec2(.72,1.8)*size;
        }
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 st;
      varying float part, phase, fade;
      varying vec3 tint;
      void main(){
        float r=length(st);
        if(r>1.)discard;
        float aa=clamp(fwidth(r),.002,.072);
        float shine,shadow=0.;
        if(part<2.5){
          float theta=atan(st.y,st.x+.00001);
          float spin=phase*(part<.5?.64:1.28)+part*2.1;
          float track=step(.05,cos(3.*theta+spin));
          float radius=part<.5?.672:.752;
          float d=abs(r-radius);
          float band=1.-smoothstep(.014,.02+aa,d);
          float sweep=.52+.48*cos(3.*theta+spin);
          shine=band*(.17+.57*track)+.26*exp(-16.*d)*sweep;
          if(part<.5){
            float keys=smoothstep(.19,.89,cos(12.*theta-spin));
            shine+=.55*keys*(1.-smoothstep(.012,.018+aa,abs(r-.774)));
            shadow=.50*(1.-smoothstep(.14,.68,r));
            shine+=.095*exp(-6.*abs(r-.44));
          }
        }else{
          shine=1.-smoothstep(.135,1.,abs(st.x)+abs(st.y));
        }
        shine=clamp(shine*fade,0.,1.);
        gl_FragColor=vec4(tint*1.5,1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb*=shine;
        gl_FragColor.a=min(1.,.62*shine+shadow);
      }`,
  })
}

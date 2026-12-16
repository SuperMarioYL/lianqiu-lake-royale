import * as T from 'three'
import { dusk } from './daylight.js'
import { wetness } from './rainlight.js'

// Surface channels travel with the bones so the weave stays in the fabric
// while the lighting and the reflections respond in world space.
export const surfaces = {
  twill: [0.79, 0.01, 1],
  nylon: [0.55, 0.07, 1],
  soft: [0.72, 0.02, 0],
  rubber: [0.63, 0.02, 0],
  plate: [0.325, 0.18, 0],
  metal: [0.28, 0.71, 0],
  light: [0.28, 0.1, 2],
  visor: [0.112, 0.76, 3],
  number: [0.47, 0.08, 4],
  body: [0.72, 0.02, 5],
}

const coatVertex = /* glsl */ `
attribute vec4 finish;
uniform vec3 jacket, binding;
varying vec3 vPanel;
varying vec3 vStitch;
`

const coatFragment = /* glsl */ `
varying vec3 vPanel;
varying vec3 vStitch;
uniform float runnerNight, runnerWet, raceNumber, bibHeight;
uniform vec3 binding;

// Seven small stencilled segments on the ceramic ID plate. Anti-alias
// the strokes before the lettering is too small for a screen pixel.
float numeral(vec2 p, float id, float aa) {
  if (max(abs(p.x),abs(p.y)) > 1.2) return 0.;
  int digit=int(id+.1);
  int bits = digit==0?63:digit==1?6:digit==2?91:digit==3?79:digit==4?102:
             digit==5?109:digit==6?125:digit==7?7:digit==8?127:111;
  int horizontal=p.y>.45?1:p.y<-.45?8:64;
  int vertical=p.x<0.?(p.y<0.?16:32):(p.y<0.?4:2);
  vec2 h=abs(vec2(p.x,p.y-sign(p.y)*step(.45,abs(p.y))*.9));
  vec2 v=abs(abs(p)-vec2(.5,.45));
  float dh=(bits&horizontal)!=0?max(h.x-.48,h.y-.115):1.;
  float dv=(bits&vertical)!=0?max(v.x-.11,v.y-.39):1.;
  return 1.-smoothstep(-aa,aa,min(dh,dv));
}
`

const textiles = /* glsl */ `
  float materialId=floor(vPanel.b+.5);
  vec2 textile=(vStitch.xy+vStitch.z*vec2(.67,.46))*vec2(536.,481.);
  vec2 pitch=fwidth(textile);
  float thread=1.-smoothstep(.28,.86,max(pitch.x,pitch.y));
  float fiber=sin(textile.x*3.141593)*cos(textile.y*3.141593);
  // A wider bonded rib survives the regular in-game follow camera. The
  // finer diagonal weave fades first as its frequency passes one pixel.
  float weave=dot(textile,vec2(.486,-.974));
  float rib=1.-smoothstep(.6,2.6,fwidth(weave));
  float seam=cos(weave+.66*sin(dot(vStitch,vec3(17.,24.,11.))))*rib;
  float wear=sin(dot(vStitch,vec3(62.,37.,29.)))*cos(dot(vStitch,vec3(19.,-41.,13.)));
  float cloth=materialId==1.?1.:0.;
  float worn=1.+(.118*wear+.103*seam)*cloth;
  float dry=1.-.17*runnerWet*(.74+.26*wear);
  diffuseColor.rgb*=worn*(1.+thread*.16*fiber*cloth)*dry;
  bool fabricTag=materialId==5. && vStitch.z>.045 && bibHeight<1.;
  vec2 tag=fabricTag ? vec2(vStitch.x/.043,(vStitch.y-bibHeight)/.055)
                     : vec2(vStitch.x/.028,(vStitch.y-.378)/.036);
  float aa=min(1.,max(fwidth(tag.x),fwidth(tag.y))*.62+.01);
  float lamp=0.;
  if (fabricTag) {
    float edge=max(abs(tag.x)*.51,abs(tag.y)*.71);
    float inside=1.-smoothstep(1.-aa*.42,1.+aa*.42,edge);
    vec3 bibColor=mix(vec3(.012,.03,.055),binding,smoothstep(.78,.87,edge));
    diffuseColor.rgb=mix(diffuseColor.rgb,bibColor,inside);
  }
  if (materialId==4. || fabricTag) {
    float digit=mix(floor(raceNumber*.1),mod(raceNumber,10.),step(0.,tag.x));
    float ink=numeral(vec2(tag.x-sign(tag.x)*.77+tag.y*.08,tag.y),digit,aa);
    ink*=1.-smoothstep(.36,.98,aa);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.87,.83),ink);
    lamp=ink*.37;
  }
  if (materialId==2.) lamp=1.08+runnerNight*.84;
  totalEmissiveRadiance+=diffuseColor.rgb*lamp;
`

const polarized = /* glsl */ `
  vec3 eye=normalize(vViewPosition);
  float rim=pow(1.-clamp(dot(eye,normal),0.,1.),3.);
  if (materialId==3.) {
    vec3 refl=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
    float horizon=refl.y+.064*refl.x;
    vec3 glaze=mix(vec3(.005,.013,.048),vec3(.014,.144,.207),smoothstep(-.24,.035,horizon));
    glaze=mix(glaze,vec3(.017,.034,.115),smoothstep(.04,.91,horizon));
    glaze+=vec3(.073,.37,.334)*exp(-abs(horizon-.18)*10.);
    glaze=mix(glaze,vec3(.195,.021,.078),rim);
    vec3 polar=vec3(.024,.232,.234)+binding*.116;
    outgoingLight=outgoingLight*(.82-.24*runnerNight)+glaze*(.83-.43*runnerNight)+polar*.032;
  } else {
    // Cool sky on the shade side keeps dark trouser seams legible at night.
    float sky=.5+.5*inverseTransformDirection(normal,viewMatrix).y;
    outgoingLight+=diffuseColor.rgb*(.035+.29*runnerNight)*(.55+.45*sky);
    outgoingLight+=(diffuseColor.rgb+.044)*rim*(.029+.122*cloth)*(.41+.59*sky);
  }
  #include <opaque_fragment>
`

// The shared geometry carries a slot-independent trim selector. Changing
// jersey colour or number requires only uniforms, never new vertex buffers.
export function suitFinish(index, palette) {
  const material = new T.MeshStandardMaterial({ vertexColors: true })
  material.name = '练秋湖 · 竞速服'
  material.userData.bibHeight = { value: 1 }
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      runnerNight: dusk,
      runnerWet: wetness,
      jacket: { value: new T.Color(palette.coat) },
      binding: { value: new T.Color(palette.trim) },
      raceNumber: { value: index + 1 },
      bibHeight: material.userData.bibHeight,
    })
    s.vertexShader =
      coatVertex +
      s.vertexShader.replace(
        '#include <color_vertex>',
        `
      #include <color_vertex>
      vStitch=position;
      vPanel=vec3(finish.rg,finish.b*255.);
      if(finish.a>.75)vColor.rgb*=binding;
      else if(finish.a>.24)vColor.rgb*=jacket;
    `,
      )
    s.fragmentShader =
      coatFragment +
      s.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + textiles)
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor=max(.075,vPanel.r-.186*runnerWet+.053*cloth*fiber*thread);',
        )
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vPanel.g;')
        .replace('#include <opaque_fragment>', polarized)
  }
  return material
}

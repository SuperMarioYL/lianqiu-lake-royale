import * as T from 'three'
import { dusk } from './daylight.js'

// Artwork runs across the actual airfoil. Filter seams and ripstop thread
// separately so their high frequencies disappear before the broader stripes.
const print = /* glsl */ `
varying vec3 vPanel;
uniform vec3 accent;
uniform float twilight;
float tape(float d,float radius,float aa) {
  return smoothstep(-aa,aa,d+radius)-smoothstep(-aa,aa,d-radius);
}
float stripe(vec2 p, vec2 a, vec2 b) {
  vec2 ab=b-a;
  return length(p-a-ab*clamp(dot(p-a,ab)/dot(ab,ab),0.,1.));
}
vec3 cloth() {
  float u=vPanel.x;
  float t=vPanel.y;
  float column=(u+1.)*6.5;
  float panel=fract(column);
  float edge=abs(u);
  float aa=clamp(max(fwidth(u),fwidth(t))*.6,.00008,.14);
  float join=min(panel,1.-panel);
  float seamAA=clamp(.63*fwidth(column),.0002,.48);
  vec3 blue=vec3(.008,.034,.079);
  vec3 ivory=vec3(.949,.907,.811);
  vec3 gold=vec3(1.,.472,.058);
  vec3 aqua=vec3(.028,.566,.663);

  float arrow=t-.65+.48*edge;
  vec3 base=mix(ivory,accent,smoothstep(-aa,aa,arrow+.205));
  base=mix(base,gold,tape(arrow+.193,.016,aa));
  base=mix(base,blue,smoothstep(-aa,aa,arrow-.135));
  base=mix(base,ivory,tape(arrow-.15,.011,aa));
  base=mix(base,aqua,tape(arrow-.224,.042,aa));
  base=mix(base,ivory,tape(arrow-.272,.006,aa));

  // A narrow white chevron follows the tips and wraps the intake.
  base=mix(base,accent,smoothstep(-aa,aa,edge-.844));
  base=mix(base,ivory,tape(edge-.873,.013,aa));
  base=mix(base,blue,smoothstep(-aa,aa,edge-.941));
  base=mix(base,blue,smoothstep(-aa,aa,.059-t));
  base=mix(base,gold,tape(t-.069,.012,aa));
  base=mix(base,ivory,tape(t-.886,.007,aa));
  base=mix(base,blue,tape(t-.958,.016,aa));
  base=mix(base,gold,smoothstep(-aa,aa,t-.978));

  // Pair the ferry's fleet number with a small twin-wing crest. Aspect
  // correction here is in fabric coordinates, independent of the camera.
  vec2 p=vec2(u*(vPanel.z<-.5?-2.84:2.84),t-.265);
  float value=clamp((p.y+.137)*3.7,0.,1.);
  float shear=p.x+.052*value;
  vec2 f=vec2(shear+.135,p.y);
  vec2 box=abs(f)-vec2(.039,.082);
  float zero=abs(length(max(box,vec2(0.)))+min(max(box.x,box.y),0.)-.039);
  float seven=min(stripe(vec2(shear,p.y),vec2(.011,-.119),vec2(.167,-.119)),
    stripe(vec2(shear,p.y),vec2(.167,-.119),vec2(.043,.119)));
  base=mix(base,blue,tape(min(zero,seven),.027,aa*2.));
  float wing=stripe(vec2(abs(p.x),p.y),vec2(.288,-.09),vec2(.592,-.137));
  base=mix(base,accent,tape(wing,.017,aa*2.));

  float seam=tape(join,.012,seamAA);
  float defineRib=1.-smoothstep(.19,.43,seamAA);
  float ribs=mix(.95,.71+.29*pow(max(.0,sin(3.14159265*panel)),.46),defineRib);
  float stitch=tape(join-.027,.0053,seamAA)*(1.-smoothstep(.016,.048,seamAA));
  // Broad woven tape meets a smaller triangular reinforcement at each tie.
  float tab=min(abs(t-.18),min(abs(t-.68),abs(t-.982)));
  float patchAA=.44*seamAA+aa*3.2;
  float eyelet=1.-smoothstep(.036-patchAA,.036+patchAA,join+.83*tab);
  float ridge=cos(34.*join+.72*sin(31.*t+column));
  base*=ribs*(1.-.47*seam)*(1.+.065*ridge*defineRib*exp(-join*6.2));
  if(vPanel.z<-.5) base=mix(base,blue,eyelet*(1.-smoothstep(.032,.17,seamAA)));
  base=mix(base,ivory,stitch*(.53+.3*sin(287.*t)));
  if(vPanel.z<-.5) base*=vec3(.76,.79,.85);
  else if(vPanel.z<.5) base=blue*(.18+1.7*join);
  else if(vPanel.z>2.5) base=mix(blue,accent,tape(t-.64,.18,aa));
  else if(vPanel.z>1.5) base=gold*.78;

  vec2 grid=vec2(u*189.,t*66.);
  vec2 cell=abs(fract(grid+.5)-.5);
  float visible=1.-smoothstep(.08,.42,max(fwidth(grid.x),fwidth(grid.y)));
  float weave=1.-smoothstep(.015,.095,min(cell.x,cell.y));
  return base*(1.+visible*(.071*weave+.016*sin(grid.y*25.)));
}
`
const palette = [0xff7e24, 0xf4642d, 0xdf9b1c, 0xee513b]
const cache = new Map()

export function wingFabric(index) {
  const trim = palette[index % palette.length]
  if (!cache.has(trim)) {
    const mat = new T.MeshStandardMaterial({ roughness: 0.73, side: T.DoubleSide })
    const accent = { value: new T.Color(trim) }
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.accent = accent
      shader.uniforms.twilight = dusk
      shader.vertexShader =
        'attribute vec3 pattern; varying vec3 vPanel;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPanel=pattern;')
      shader.fragmentShader =
        print +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        diffuseColor.rgb*=cloth();
        // Diffuse transmission keeps the graphic legible against the sky.
        float underside=step(vPanel.z,-.5);
        float piping=smoothstep(.977,.988,vPanel.y)*abs(sign(vPanel.z));
        totalEmissiveRadiance+=diffuseColor.rgb*(.041+.12*underside+.46*twilight*piping);
      `,
        )
    }
    cache.set(trim, mat)
  }
  return cache.get(trim)
}

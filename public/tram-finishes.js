import * as T from 'three'
import { enamel, reflective, trimFinish } from './car-finishes.js'
import { dusk } from './daylight.js'
import { wetness } from './rainlight.js'
import { stations, platformFrame } from './paths.js'

function destination() {
  const panel = document.createElement('canvas')
  panel.width = 640
  panel.height = 144
  const c = panel.getContext('2d')
  c.fillStyle = '#131817'
  c.fillRect(0, 0, 640, 144)
  c.fillStyle = '#ffba67'
  c.textAlign = 'center'
  c.font = 'bold 112px "PingFang SC",sans-serif'
  c.fillText('练秋小火车', 320, 111)
  // Draw the LED pitch into the mipmapped texture. It disappears smoothly
  // as the sign shrinks from a windscreen close-up to an entire train.
  c.fillStyle = '#130a044d'
  for (let i = 0; i < 640; i += 7) c.fillRect(i, 0, 1, 144)
  for (let j = 0; j < 144; j += 7) c.fillRect(0, j, 640, 1)
  const map = new T.CanvasTexture(panel)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshBasicMaterial({ map })
}

// A platform lights only the adjacent section of the moving carriage.
// Evaluate the canopy bounce in the station frame so that the bright pools
// pass over the panels. No per-stop point lights or additional scene pass.
const platforms = stations.map(platformFrame)

function livery(mat, stopAxis) {
  const original = mat.onBeforeCompile
  mat.customProgramCacheKey = () => (mat.isMeshPhysicalMaterial ? 'tram-enamel' : 'tram-distant')
  mat.onBeforeCompile = (shader, renderer) => {
    original(shader, renderer)
    shader.uniforms.tramNight = dusk
    shader.uniforms.stopAxis = stopAxis
    shader.vertexShader =
      'varying vec3 vBody; varying vec2 vStation; uniform vec4 stopAxis;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vBody=position;
      vec2 delta=(modelMatrix*vec4(position,1.)).xz-stopAxis.xy;
      vStation=vec2(dot(delta,stopAxis.zw),dot(delta,vec2(-stopAxis.w,stopAxis.z)));
    `,
      )
    shader.fragmentShader =
      'varying vec3 vBody; varying vec2 vStation; uniform float tramNight;\n' +
      shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `
      #include <lights_fragment_end>
      float panel=smoothstep(.18,.46,diffuseColor.r-diffuseColor.g);
      float sash=smoothstep(.61,1.02,vBody.y)*(1.-.35*smoothstep(2.75,3.09,vBody.y));
      float platform=(1.-smoothstep(11.,28.,abs(vStation.x)))*(1.-smoothstep(1.,9.,abs(3.-vStation.y)));
      float lanterns=.68+.32*pow2(.5+.5*cos(vStation.x*1.257));
      vec3 canopy=vec3(1.0,.67,.37)*platform*lanterns*(.38+.24*sash);
      vec3 skyFill=vec3(.174,.193,.22)*(.62+.38*sash)*panel;
      vec3 moon=vec3(.135,.12,.136)*(.65+.35*sash)*panel;
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*mix(skyFill,moon+canopy,tramNight);
      // Thin raking reflections of station lights break at the door jambs.
      float beam=1.-smoothstep(.0,.16,abs(vBody.y-1.8+.14*geometryViewDir.y));
      reflectedLight.indirectSpecular+=canopy*tramNight*panel*beam*.067;
    `,
      )
  }
  return mat
}

function windows() {
  const mat = reflective(
    new T.MeshPhysicalMaterial({
      vertexColors: true,
      ior: 1.52,
      roughness: 0.087,
      metalness: 0.14,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
  )
  const base = mat.onBeforeCompile
  mat.customProgramCacheKey = () => 'tram-windows'
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer)
    shader.uniforms.tramNight = dusk
    shader.uniforms.coachWet = wetness
    shader.vertexShader =
      'varying vec3 vPane;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPane=position;')
    shader.fragmentShader =
      'varying vec3 vPane; uniform float tramNight, coachWet;\n' +
      shader.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `
        #include <normal_fragment_maps>
        #ifndef FLIP_SIDED
          // Beads stay attached to the outside of the moving coach. Stop
          // perturbing the normal once a bead is smaller than a pixel.
          vec2 pane=vec2(abs(vPane.x)<5.6?vPane.x:vPane.z,vPane.y)*vec2(27.,23.);
          vec2 footprint=fwidth(pane);
          float pixel=max(footprint.x,footprint.y);
          float film=coachWet*(1.-smoothstep(.09,.31,pixel));
          if(film>.001){
            vec3 seed=fract(floor(pane).xyx*vec3(.1031,.1079,.0973));
            seed+=dot(seed,seed.yzx+33.33);
            vec3 bead=fract((seed.xxy+seed.yzz)*seed.zyx);
            vec2 p=fract(pane)-(.26+.48*bead.xy);
            float r=.041+.114*bead.z*bead.z;
            float bulge=1.-smoothstep(.61*r,r+pixel*.38,length(p));
            vec3 up=viewMatrix[1].xyz;
            vec3 right=normalize(cross(up,normal));
            normal=normalize(normal+film*bulge*(p.x*right+p.y*up)*(.57/r));
          }
        #endif
        `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      // A lit interior remains legible through the tinted windows. At a
      // glancing angle the reflected sky still eclipses the far seats.
      float grazing=1.-saturate(dot(geometryNormal,geometryViewDir));
      float reflectance=.042+.958*pow(grazing,5.);
      float wall=step(abs(vPane.x),5.6);
      float absorption=mix(.71,.51,wall)-tramNight*mix(.18,.37,wall);
      #ifdef FLIP_SIDED
        // Looking out, keep a clear front windscreen and a mild tint on
        // passenger windows. Exterior reflections retain their full weight.
        absorption=mix(.145,.285,wall)*(1.-.47*tramNight);
      #endif
      diffuseColor.a=1.-(1.-absorption)*pow2(1.-reflectance);
      float ceiling=smoothstep(1.41,2.86,vPane.y);
      float falloff=.74+.26*cos(vPane.x*2.61);
      vec3 glow=vec3(1.,.68,.36)*falloff*(.15+.43*ceiling)*tramNight*wall;
      #ifdef FLIP_SIDED
        outgoingLight=.19*totalSpecular+glow*.76;
      #else
        outgoingLight=totalDiffuse*.30+totalSpecular*(1.22-.3*reflectance)/diffuseColor.a+glow;
      #endif
      #include <opaque_fragment>
      `,
        )
  }
  return mat
}

// Inside a moving carriage, the ceiling and wall lamps do not enter the
// static shadow map. Bake their warm bounce into coach-local coordinates.
function saloon() {
  const mat = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.night = dusk
    const varyings = 'varying vec3 vCoach, vRoofRay;\n'
    shader.vertexShader =
      varyings +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vCoach=position;
        // This batch is rigid. Keep the ray unnormalised for exact
        // interpolation on the flat planks and aisle.
        vec3 eyeToSeat=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;
        vRoofRay=reflect(eyeToSeat*mat3(modelMatrix),normal);
      `,
      )
    shader.fragmentShader =
      varyings +
      'uniform float night;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        float wood=smoothstep(.04,.10,diffuseColor.r-diffuseColor.g)*(1.-smoothstep(.032,.082,diffuseColor.b));
        float brass=smoothstep(.42,.51,diffuseColor.r)*(1.-smoothstep(.16,.22,diffuseColor.b));
        float band=dot(vCoach.yz,vec2(21.,16.));
        float grain=16.*band+1.27*sin(vCoach.x*1.85+.51*band)+.41*sin(vCoach.x*6.1+1.9*band);
        float woodAA=1.-smoothstep(.7,3.0,fwidth(grain));
        diffuseColor.rgb*=1.+wood*woodAA*(.115*sin(grain)+.056*sin(grain*1.63)*woodAA);
        // Stagger the embossed rubber studs and filter them out before
        // they turn into moving moire bands at the end of the aisle.
        float rubber=smoothstep(.799,.804,vCoach.y)*(1.-smoothstep(.812,.824,vCoach.y));
        vec2 pitch=vCoach.xz*50.;
        vec2 px=fwidth(pitch);
        float detail=1.-smoothstep(.25,.68,max(px.x,px.y));
        pitch.x+=.5*mod(floor(pitch.y),2.);
        float stud=rubber*detail*(1.-smoothstep(.15,.35,length(fract(pitch)-.5)));
        diffuseColor.rgb*=1.+.52*stud;
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor=mix(mix(mix(.56,.302,wood),.195,brass),.405+.09*stud,rubber);',
        )
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=.593*brass;')
        .replace(
          '#include <normal_fragment_maps>',
          `
        #include <normal_fragment_maps>
        normal=normalize(normal-.087*rubber*vec3(dFdx(stud),dFdy(stud),.0));
        `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        float arch=smoothstep(.7,3.15,vCoach.y);
        float lightStrip=1.-smoothstep(.09,.73,abs(abs(vCoach.z)-.65));
        float wash=(.54+.33*arch+.18*lightStrip)*(.87+.13*cos(3.2*vCoach.x));
        float cove=1.-.5*smoothstep(.88,1.30,abs(vCoach.z));
        vec3 tint=mix(vec3(.87,.94,1.),vec3(1.0,.73,.44),night);
        vec3 cabin=tint*diffuseColor.rgb*(.31+1.35*night)*wash*cove*(1.+.66*wood);
        float floorLight=1.-smoothstep(.81,.88,vCoach.y);
        float sheen=1.-smoothstep(.08,.7,abs(vCoach.z));
        float reflection=.03+.07*pow2(1.-abs(dot(geometryViewDir,geometryNormal)));
        cabin+=tint*reflection*floorLight*sheen*(.49+.68*night)*(1.-.46*stud);
        cabin*=1.-.46*floorLight*smoothstep(.48,.82,abs(vCoach.z));
        cabin+=tint*wood*.048*(.49+.51*night);
        // Reflect the pair of ceiling diffusers on clear-coated timber.
        // The rubber floor has a broader, weaker lobe, broken by the studs.
        vec2 spot=vCoach.xz+vRoofRay.xz*(2.982-vCoach.y)/max(vRoofRay.y,.08);
        float bounds=smoothstep(-5.52,-5.12,spot.x)*(1.-smoothstep(4.06,4.46,spot.x));
        float line=abs(abs(spot.y)-.65);
        float strip=1.-smoothstep(.04,.28+.38*rubber,line);
        float gleam=strip*bounds*smoothstep(.01,.15,vRoofRay.y);
        float polish=.135*wood+.05*rubber*(1.-.81*stud);
        cabin+=vec3(1.,.774,.484)*polish*gleam*(.42+.58*night);
        outgoingLight=.26*totalDiffuse+.33*mix(totalSpecular,min(vec3(.67),totalSpecular),wood)+cabin;
        #include <opaque_fragment>
      `,
        )
  }
  return mat
}

export function tramFinishes() {
  // Same campus probe and Fresnel response as the vehicle fleet. Tram paint
  // is a solid vermilion enamel, less metallic than the automotive finishes.
  const stopAxis = { value: new T.Vector4() }
  const paint = enamel(0xffffff, T.DoubleSide)
  paint.roughness = 0.19
  paint.metalness = 0.243
  paint.clearcoat = 0.78
  paint.clearcoatRoughness = 0.105
  const head = new T.MeshBasicMaterial({ vertexColors: true })
  const tail = new T.MeshBasicMaterial({ vertexColors: true })
  const strip = new T.MeshBasicMaterial({ vertexColors: true })
  const display = destination()
  const far = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.36,
    metalness: 0.17,
  })
  const farWindows = new T.MeshStandardMaterial({
    color: 0x24373e,
    emissive: 0xffb369,
    metalness: 0.33,
    roughness: 0.16,
  })
  return {
    paint: livery(paint, stopAxis),
    glass: windows(),
    trim: trimFinish,
    inside: saloon(),
    head,
    tail,
    strip,
    display,
    far: livery(far, stopAxis),
    farWindows,
    update(position) {
      let nearest,
        distance = Infinity
      for (const p of platforms) {
        const d = (p.x - position.x) ** 2 + (p.z - position.z) ** 2
        if (d < distance) {
          nearest = p
          distance = d
        }
      }
      stopAxis.value.set(nearest.x, nearest.z, nearest.dx, nearest.dz)
      head.color.setScalar(1.3 + 3.6 * dusk.value)
      tail.color.set(0xff200e).multiplyScalar(0.85 + 1.55 * dusk.value)
      strip.color.setScalar(0.92 + 1.61 * dusk.value)
      display.color.setScalar(1.24 + 1.65 * dusk.value)
      farWindows.emissiveIntensity = 0.47 * dusk.value
    },
  }
}

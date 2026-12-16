import * as T from 'three'
import { rain, wetness, streetMirror, reflectionUniforms, wetFinish } from './rainlight.js'
import { pavingGLSL, pavingGrain } from './paving.js'
import { dusk, sunDirection } from './daylight.js'
import { finishes } from './surfaces.js'
import { streets } from './paths.js'
import { bridges, bridgeHeight, bridgeZ, deckBounds } from './lake.js'

const avenue = streets.find((path) => path.kind === 'boulevard')

// The street atlas measures perpendicular distance. The collision strip uses
// Z offsets instead. Convert at the approaches and reserve a footway over water.
export function station(x, z) {
  let nearest = Infinity,
    along = 0
  for (const e of avenue.segments) {
    const dx = x - e.x,
      dz = z - e.z
    const s = T.MathUtils.clamp(dx * e.dx + dz * e.dz, 0, e.length)
    const d2 = (dx - s * e.dx) ** 2 + (dz - s * e.dz) ** 2
    if (d2 >= nearest) continue
    nearest = d2
    along = e.along + s
  }
  return [along, Math.sqrt(nearest)]
}

export function runningSurface(span) {
  const { x, d, bend } = span
  const { from, to } = deckBounds(span)
  const w = to - from
  const surface = new T.PlaneGeometry(w, d, 2 * w, bend ? 8 : 2)
    .rotateX(-Math.PI / 2)
    .translate((from + to) / 2 - x, 0, 0)
  const { position, uv } = surface.attributes
  const offset = []
  for (let i = 0; i < position.count; i++) {
    const dx = position.getX(i),
      dz = position.getZ(i)
    const centre = bridgeZ(span, x + dx)
    if (bend) {
      // At a curve, the outer lane can already be on the next centreline segment.
      const [along, distance] = station(x + dx, centre + dz)
      const approach = 1 - T.MathUtils.smoothstep(Math.min(x + dx - from, to - x - dx), 0, 14)
      uv.setXY(i, along, T.MathUtils.lerp(dz, Math.sign(dz) * distance, approach))
    }
    offset.push(dz)
    position.setY(i, bridgeHeight(span, x + dx) + 0.022)
    position.setZ(i, dz + centre - span.z)
  }
  surface.setAttribute('lateral', new T.Float32BufferAttribute(offset, 1))
  surface.computeVertexNormals()
  const mesh = new T.Mesh(surface, paving(span))
  mesh.name = span.name + ' · 铺装'
  mesh.receiveShadow = true
  return mesh
}

// Keep the same physical texture scale and orientation across the expansion
// joint. Only the boulevard carries lane paint. The two promenades use stone.
export function paving(span) {
  const mat = new T.MeshStandardMaterial({ roughness: 0.74 })
  if (span.bend) mat.defines.BOULEVARD = 1
  if (span === bridges[0]) mat.defines.PEARL_DECK = 1
  mat.onBeforeCompile = (shader) => {
    const { paving, asphalt } = finishes
    Object.assign(shader.uniforms, {
      night: dusk,
      uWet: wetness,
      uRain: rain,
      uGrain: { value: pavingGrain },
      mPave: { value: paving.albedo },
      nPave: { value: paving.normal },
      aPave: { value: paving.arm },
      mTar: { value: asphalt.albedo },
      nTar: { value: asphalt.normal },
      ...streetMirror,
      roadHalf: { value: avenue.width / 2 },
      deckHalf: { value: span.d / 2 },
    })
    const coords = 'varying vec2 vRoute, vSite; varying float vSide, vElevation;\n'
    shader.vertexShader =
      coords +
      'attribute float lateral;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vSite = (modelMatrix * vec4(position,1.)).xz;
      vRoute = uv;
      vSide = lateral;
      vElevation = (modelMatrix * vec4(position,1.)).y;
      `,
      )
    shader.fragmentShader =
      coords +
      `
      uniform float roadHalf, deckHalf, night;
      ${reflectionUniforms}
      ${pavingGLSL}
    ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        vec2 p=vSite;
        vec4 land=texture2D(uGrain,p*.018);
        vec4 weather=texture2D(uGrain,turnPaving*p*.063);
        vec4 detail=texture2D(uGrain,p*.405);
        float grit=.21*(detail.a-.5)+.11*(detail.b-.5);
        float rail=deckHalf-abs(vSide);
        float trim=rail-1.65;
        float road=0.;
        Finish face=flagstones(p);
        face.color*=.885+grit*.62+.14*weather.g+.095*detail.r;
        #ifdef PEARL_DECK
          face.color=min(face.color*vec3(1.82,1.94,2.12),vec3(.89));
        #endif
        #ifdef BOULEVARD
          float curb=abs(vRoute.y)-roadHalf;
          float edgeAA=clamp(.55*fwidth(curb),.002,.24);
          road=1.-smoothstep(-edgeAA,edgeAA,curb);
          float along=abs(mod(vRoute.x+1.5,12.)-6.);
          Finish tar=asphaltFinish(p,curb,vRoute.y,along,1.,-4.,1.,grit,0.,weather);
          face.color=mix(face.color,tar.color,road)*(1.-.22*band(curb,.077,edgeAA));
          face.slope=mix(face.slope,tar.slope,road);
          face.roughness=mix(face.roughness,tar.roughness,road);
          face.depression=mix(face.depression,tar.depression,road);
          trim=curb-.14;
        #endif
        float aa=clamp(.55*fwidth(trim),.002,.24);
        face.color=mix(face.color,vec3(.105,.129,.135),band(trim,.12,aa));
        face.color=mix(face.color,vec3(.54,.47,.37),band(trim,.014,aa)*.65);
        face.color*=.72+.28*smoothstep(.05,.55,rail);
        face.depression+=.031*(1.-smoothstep(.1,.69,rail))-.07*grit;
        vec3 wp=vec3(p.x,vElevation,p.y);
        vec3 normalDeck=cross(dFdx(wp),dFdy(wp));
        float grade=length(normalDeck.xz)/max(1.e-8,abs(normalDeck.y));
        float pool,film;
        waterFilm(face,1.,road,land,weather,detail,1.-smoothstep(.016,.076,grade),pool,film);
        float vGround=vElevation;
        float paveRough=face.roughness;
        vec2 slope=face.slope*(1.-pool);
        diffuseColor.rgb*=face.color;
        totalEmissiveRadiance+=night*face.color*vec3(.71,.47,.24)*exp(-rail*1.65);
      `,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = face.roughness;')
        .replace(
          '#include <normal_fragment_maps>',
          `vec3 surfaceUp=normalize(inverseTransformDirection(normal,viewMatrix)+vec3(slope.x,0.,slope.y));
           normal=mat3(viewMatrix)*surfaceUp;`,
        )
        .replace('#include <opaque_fragment>', wetFinish)
  }
  return mat
}

export const coat = { cable: 1, white: 2, navy: 3 }

// Painted steel, matte sheathing and bare fittings share one draw. Their
// roughness and metallic response still feed the same environment probe.
export function bridgeFinish(painted) {
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.26 })
  if (painted) mat.defines.PAINTED_STEEL = 1
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.night = dusk
    shader.uniforms.sunDir = sunDirection
    shader.uniforms.uWet = wetness
    const varyings = `
      varying vec3 vWash;
      #ifdef PAINTED_STEEL
        flat varying float vCoat;
        varying float vGrazing;
      #endif
    `
    shader.vertexShader =
      varyings +
      `
        attribute vec3 wash;
        #ifdef PAINTED_STEEL
          attribute float coating;
          uniform vec3 sunDir;
        #endif
      ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vWash = wash;
        #ifdef PAINTED_STEEL
          vCoat = coating;
          // The inner radius picks up more sunlight on the rising leg.
          vGrazing = smoothstep(3.2,17.7,-position.x * sunDir.x);
        #endif
      `,
      )
    shader.fragmentShader =
      varyings +
      'uniform float night, uWet;\n' +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          #ifdef PAINTED_STEEL
            bool cable = vCoat == ${coat.cable}.;
            bool white = vCoat == ${coat.white}.;
            bool navy = vCoat == ${coat.navy}.;
            if(cable) roughnessFactor = .81;
            if(white || navy) roughnessFactor = (navy ? .50 : .42) - .13*uWet;
          #endif
        `,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `
          #include <metalnessmap_fragment>
          #ifdef PAINTED_STEEL
            if(vCoat > .5) metalnessFactor = navy ? .105 : .025;
          #endif
        `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
          #ifdef PAINTED_STEEL
            if(cable) outgoingLight -= .84*totalSpecular;
            if(navy) {
              outgoingLight -= .67*totalSpecular;
              outgoingLight += (1.-night)*vGrazing*vec3(.048,.072,.128);
            }
            // Light bouncing off the water keeps the white arches legible
            // against the skyline even on the shaded side of the avenue.
            if(white) outgoingLight += (1.-night)*diffuseColor.rgb*vec3(.56,.59,.61);
          #endif
          outgoingLight+=night*vWash;
          #include <opaque_fragment>
        `,
        )
  }
  return mat
}

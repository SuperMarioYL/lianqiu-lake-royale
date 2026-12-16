// One draw per layer: a travelling light with braided trails, then a surface
// response. All distances are local scene units in the shared game world.
import * as T from 'three'
import { groundY } from './world.js'
import { PULSE_RANGE, pulseDuration, pulseReach } from './pulse-path.js'

const varyings = /* glsl */ `
  varying vec2 st;
  varying vec3 colorFx;
  varying float opacityFx;
  varying float part;
  varying float life;`

const palette =
  varyings +
  /* glsl */ `
  attribute vec4 startPoint;
  attribute vec4 endPoint;
  attribute vec4 style;
  const float tau = 6.283185307;
  vec3 aurora(float own) {
    return mix(vec3(1.,.174,.009), vec3(.008,.685,1.), own);
  }
  float viewScale(vec3 p) {
    return max(.001, -p.z / projectionMatrix[1][1]);
  }`

const ribbon =
  palette +
  /* glsl */ `
  void main() {
    // position.x travels along the trail; the other two strips wrap its
    // centre. Both ends taper back to the time-sampled axis.
    part = position.z;
    st = position.xy;
    life = style.x;
    vec3 path = endPoint.xyz - startPoint.xyz;
    float span = max(.0001,length(path));
    vec3 axis = path / span;
    vec3 side = cross(axis,cameraPosition-startPoint.xyz);
    if(dot(side,side)<.000001) side = vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
    side = normalize(side);
    vec3 up = cross(side,axis);
    float age = style.w;
    float f = part < 3. ? position.x : 1.;
    // Stray points of light stay behind the pulse and peel away from it.
    float seed = fract(part*.61803+style.z);
    if(part>3.) f = .09+.75*seed;
    float progress = mix(startPoint.w,endPoint.w,f);
    vec3 p = startPoint.xyz+path*progress;
    vec3 viewP = (viewMatrix*vec4(p,1.)).xyz;
    float scale = viewScale(viewP);
    float radius = min(.081*scale,.134+.0072*scale);
    colorFx = aurora(style.y);
    opacityFx = (1.-life)*smoothstep(.08,.38,-viewP.z);
    if(part<3.) {
      float lengthFx = span*(endPoint.w-startPoint.w);
      float alpha = smoothstep(0.,.13,f)*(.33+.67*sqrt(f));
      float thickness = min(.031*scale,.078+.005*scale);
      if(part<.5) {
        // Connect the centre strand to the emitter's flash before the
        // tail detaches. The outer strands always taper at the socket.
        float spark = 1.-smoothstep(.014,.061,age);
        alpha = max(alpha,.73*spark*(1.-smoothstep(0.,.21,f)));
      } else {
        float phase = f*(5.9+min(8.,.37*lengthFx))-19.*age+part*3.14159+style.z*tau;
        float curl = sin(3.14159*f)*min(1.22*radius,.058*lengthFx);
        p += (side*cos(phase)+up*sin(phase))*curl;
        thickness *= .62;
        colorFx = mix(colorFx, mix(vec3(1.,.63,.17),vec3(.29,.12,1.),style.y),.88*(part-1.));
        alpha *= .76;
      }
      p += side * position.y * thickness * (.51+.49*f);
      viewP = (viewMatrix*vec4(p,1.)).xyz;
      opacityFx *= alpha;
    } else {
      float size = radius*2.55;
      if(part>3.) {
        float angle=part*2.39996+style.z*tau;
        viewP.xy+=vec2(cos(angle),sin(angle))*radius*(.34+.97*seed)*(1.-f);
        size*= .072+.067*seed;
        opacityFx*=.35+.33*seed;
      }
      viewP.xy += st*size;
    }
    gl_Position=projectionMatrix*vec4(viewP,1.);
  }`

const ribbonLight = /* glsl */ `
  void main() {
    float light;
    vec3 col = colorFx;
    if(part<2.5){
      float d = abs(st.y);
      float core = 1.-smoothstep(.01,.165+min(.4,.42*fwidth(st.y)),d);
      float fringe = 1.-smoothstep(.11,1.,d);
      light = core+.37*fringe*fringe;
      if(part<.5) col=mix(col,vec3(1.),core*.68)*1.86;
    } else {
      float d=dot(st,st);
      float core=exp(-39.*d);
      float fringe=exp(-5.8*d);
      float nimbus = 1.-smoothstep(.0,.061,abs(sqrt(d)-.283));
      light = core+.68*fringe+nimbus*.31;
      col=mix(col,vec3(1.),core)*2.8;
    }
    glow(col,light);
  }`

const response =
  palette +
  /* glsl */ `
  varying float surface;
  varying float angle;
  void main() {
    st=position.xy;
    part=position.z;
    life=startPoint.w;
    surface=style.x; // 0 stone, 1 water, 2 field, 3 shield
    float own=style.y;
    float finish=style.w;
    angle=style.z*tau;
    vec3 normalFx=endPoint.xyz;
    bool water=surface==1.;
    bool screen=surface>=2.;
    vec3 col=water ? vec3(.056,.825,1.) : aurora(own);
    if(surface==2.) col=mix(vec3(1.,.32,.11),vec3(1.,.66,.146),own);
    if(surface==3.) col=mix(vec3(1.,.47,.182),vec3(.234,.46,1.),own);
    colorFx=mix(col,vec3(1.,.665,.172),finish);
    vec3 centre=startPoint.xyz;
    vec3 origin=(viewMatrix*vec4(centre,1.)).xyz;
    float scale=viewScale(origin);
    // Limit the apparent extent at very short range, where a full-size
    // billboarding effect would otherwise fill the player's view.
    float width=min(.245*scale,.64+scale*.009)*(1.+.34*finish);
    opacityFx=(1.-smoothstep(.48,1.,life))*smoothstep(.06,.71,-origin.z);
    if(part<.5) {
      float size=width*(water?2.05:(screen?1.25:.81));
      if(screen) origin.xy+=st*size;
      else {
        vec3 t=abs(normalFx.y)>.95?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),normalFx));
        vec3 b=cross(normalFx,t);
        vec3 p=centre+(st.x*t+st.y*b)*size;
        origin=(viewMatrix*vec4(p,1.)).xyz;
      }
    } else if(part<1.5) {
      origin.xy+=st*width*(.88+finish*.66);
      opacityFx*=1.-smoothstep(.05,.52,life);
    } else {
      // Irregular luminous shards. Their lift, thinning and colour shift
      // share a seed, so different cameras see the same material response.
      float h=fract(part*.38197+style.z);
      float k=fract(part*.65473-style.z*3.36);
      float f=min(1.,life*(1.27+1.48*k));
      float a=part*2.39996+angle;
      vec2 side=vec2(cos(a),sin(a));
      float radius=(.04+f*(1.75-.86*f))*(.33+1.26*h);
      vec3 offset=vec3(side.x,0.,side.y)*radius;
      offset.y=water?4.*f*(1.-f)*(.13+.53*k):radius*(k*1.5-.38)-f*f*.27;
      if(!screen&&!water) offset+=normalFx*radius*.52;
      vec2 dir = side;
      if(screen) origin.xy+=side*radius*width;
      else {
        vec3 delta=mat3(viewMatrix)*offset;
        origin+=width*delta;
        dir=delta.xy/max(.0001,length(delta.xy));
      }
      float size=width*(.061+.037*k)*(1.-f*.69);
      origin.xy+=size*(st.x*dir+st.y*vec2(-dir.y,dir.x)*.344);
      opacityFx *= (1.-smoothstep(.35,1.,f))*(.42+.58*k);
      colorFx=mix(colorFx,vec3(1.),h*.82);
    }
    gl_Position=projectionMatrix*vec4(origin,1.);
  }`

const responseLight = /* glsl */ `
  varying float surface;
  varying float angle;
  float lineFx(float x,float width,float aa){
    return 1.-smoothstep(width,width+aa,abs(x));
  }
  float hex(vec2 p){
    p=abs(p);
    return max(p.x,dot(p,vec2(.5,.8660254)));
  }
  void main(){
    float d=length(st);
    float aa=clamp(fwidth(d),.004,.145);
    float light;
    vec3 col=colorFx;
    if(part<.5){
      if(surface>.5 && surface<1.5){
        float radius=.062+.845*life*(1.62-.62*life);
        float a=atan(st.y,st.x+.000001)+angle;
        float contour=d+.014*sin(a*6.+life*8.)+.006*sin(a*14.);
        float crest=lineFx(contour-radius,.009,aa);
        float echo=lineFx(contour-radius+.124,.006,aa);
        float arcs=.4+.6*pow(.5+.5*cos(4.*a+life*3.),2.);
        light=(crest+.51*echo)*arcs*min(1.,.068/aa)+.23*exp(-5.*d)*exp(-life*4.);
        col=mix(col,vec3(.81,.96,1.),crest*.54);
      } else if(surface>2.5){
        float radius=.08+.844*(1.-pow(1.-life,3.));
        vec2 tile=vec2(1.,1.73205);
        vec2 q=st*4.5;
        vec2 a=mod(q,tile)-tile*.5;
        vec2 b=mod(q+tile*.5,tile)-tile*.5;
        float seam=hex(dot(a,a)<dot(b,b)?a:b);
        float mesh=lineFx(seam-.5,.023,.017+aa*2.4);
        float rim=lineFx(hex(st)-radius,.01,aa);
        float wave=exp(-9.*abs(d-radius*.89));
        light=wave*(.21+mesh*.91)+rim*.67;
        col=mix(col,vec3(.26,.99,1.),.48*mesh);
      } else {
        // Decaying broken arcs, with small radial marks at the outer edge.
        float radius=.1+.65*sqrt(life);
        float a=atan(st.y,st.x+.000001)+angle;
        float block=smoothstep(-.3,.0,sin(5.*a+life*3.));
        float ring=lineFx(d-radius,.012,aa);
        float marks=lineFx(d-radius-.087,.037,aa)*smoothstep(.93,.98,sin(17.*a));
        light=(ring*block*.9+marks*.72+exp(-d*5.)*.5)*(1.-life);
      }
      light*=1.-smoothstep(.84,1.,d);
      col*=1.62;
    } else if(part<1.5) {
      float core=exp(-54.*d*d);
      float rays=exp(-abs(st.y)*80.-abs(st.x)*4.)+.72*exp(-abs(st.x)*98.-abs(st.y)*6.);
      light=core+.51*exp(-4.3*d*d)+rays;
      col=mix(col,vec3(1.),core)*3.6;
    } else {
      light=1.-smoothstep(.52,1.,abs(st.x)+abs(st.y));
      col*=2.34;
    }
    glow(col,light);
  }`

const maxPulses = 192
const minimumTravel = 0.052
const tailDuration = 0.069
const surfaces = ['stone', 'water', 'field', 'shield']
const responseDuration = [0.49, 0.86, 0.32, 0.435]

function batch(scene, name, vertexShader, fragmentShader, sections, quads) {
  // position.z selects the strip or sprite in the shader. A single
  // interleaved instance record drives every vertex of a given effect.
  const g = new T.InstancedBufferGeometry(),
    positions = [],
    indices = []
  for (let i = 0; i < sections.length + quads; i++) {
    const n = sections[i] || 1
    for (let j = 0; j <= n; j++) {
      const k = positions.length / 3,
        x = n === 1 ? j * 2 - 1 : j / n
      positions.push(x, -1, i, x, 1, i)
      if (j) indices.push(k - 2, k - 1, k, k, k - 1, k + 1)
    }
  }
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  const buffer = new T.InstancedInterleavedBuffer(new Float32Array(maxPulses * 12), 12)
  buffer.setUsage(T.DynamicDrawUsage)
  for (const [index, key] of ['startPoint', 'endPoint', 'style'].entries()) {
    g.setAttribute(key, new T.InterleavedBufferAttribute(buffer, 4, index * 4))
  }
  const mat = new T.ShaderMaterial({
    vertexShader,
    fragmentShader:
      varyings +
      /* glsl */ `
      void glow(vec3 col, float light) {
        gl_FragColor=vec4(col,clamp(opacityFx*light,0.,1.));
        #include <colorspace_fragment>
        #include <premultiplied_alpha_fragment>
        gl_FragColor.a *= .69;
      }
      ${fragmentShader}`,
    // Premultiplied light carries more energy than its opacity, but can
    // still tint an already bright background in daylight.
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    side: T.DoubleSide,
    forceSinglePass: true,
  })
  const mesh = new T.Mesh(g, mat)
  mesh.name = name
  mesh.visible = mesh.frustumCulled = false
  g.instanceCount = 0
  scene.add(mesh)
  let count = 0
  return {
    emit(a, left, b, right, phase, owner, seed, gain) {
      const v = buffer.array,
        i = count++ * 12
      a.toArray(v, i)
      v[i + 3] = left
      b.toArray(v, i + 4)
      v[i + 7] = right
      v[i + 8] = phase
      v[i + 9] = owner
      v[i + 10] = seed
      v[i + 11] = gain
    },
    finish() {
      mesh.visible = count > 0
      g.instanceCount = count
      if (count) buffer.needsUpdate = true
      count = 0
    },
  }
}

function slot() {
  return {
    origin: new T.Vector3(),
    start: new T.Vector3(),
    end: new T.Vector3(),
    contact: new T.Vector3(),
    normal: new T.Vector3(),
    code: null,
  }
}

// A late contact can arrive on its own after a spectator joins. Never replay a
// whole path in that case and never create a contact from a guessed end point.
export function createAurora(scene, remoteOrigin) {
  const paths = batch(scene, '极光 · 螺旋光尾', ribbon, ribbonLight, [12, 36, 36], 7)
  const sparks = batch(scene, '极光 · 光晕与涟漪', response, responseLight, [], 18)
  const slots = Array.from({ length: maxPulses }, slot)
  const byNumber = new Map()
  let cursor = 0,
    serial = 0

  function allocate(code, owner, mine, at) {
    const p = slots[cursor++ % maxPulses]
    byNumber.delete(p.code)
    p.code = code
    byNumber.set(code, p)
    p.owner = owner
    p.mine = mine ? 1 : 0
    p.seed = ((code * 0.61803399) % 1) + 1
    p.at = at
    p.age = 0
    p.contactAge = -1
    p.hit = null
    p.surface = -1
    p.finish = 0
    p.first = true
    return p
  }

  function measure(p) {
    p.distance = Math.min(PULSE_RANGE, p.end.distanceTo(p.origin))
    p.travel = pulseDuration(p.distance)
    p.duration = p.distance > 0.005 ? Math.max(minimumTravel, p.travel) : 0
  }

  function touch(p, surface, hit) {
    p.surface = Math.max(0, surfaces.indexOf(surface))
    p.hit = hit
    p.normal.subVectors(p.origin, p.end).normalize()
    if (
      surface === 'water' ||
      (surface === 'stone' && Math.abs(p.end.y - groundY(p.end.x, p.end.z)) < 0.17)
    ) {
      p.normal.set(0, 1, 0)
    }
    if (!p.normal.lengthSq()) p.normal.set(0, 1, 0)
    p.contact.copy(p.end).addScaledVector(p.normal, Math.min(0.04, p.distance * 0.15))
  }

  function event(e, me) {
    if (e.type === 'shot') {
      if (byNumber.has(e.n)) return
      const p = allocate(e.n, e.id, e.id === me?.id, e.at)
      p.origin.set(e.x, e.y, e.z)
      p.end.set(e.tx, e.ty, e.tz)
      p.start.copy(p.origin)
      measure(p)
    } else if (e.type === 'impact') {
      let p = byNumber.get(e.pulse)
      const missing = !p
      if (missing) p = allocate(e.pulse, e.id, e.id === me?.id, e.at)
      if (p.surface >= 0) return
      p.origin.set(e.x, e.y, e.z)
      p.end.set(e.tx, e.ty, e.tz)
      measure(p)
      p.duration = missing ? 0 : Math.min(p.duration, p.age + minimumTravel)
      if (missing) p.first = false
      touch(p, e.surface, e.hit)
    } else if (e.type === 'kill') {
      const p = byNumber.get(e.pulse)
      if (p && p.owner === e.id && p.hit === e.victim) p.finish = 1
    }
  }

  // Preview entries use negative keys so they can coexist with network events.
  function demo(start, end, surface = 'shield', time = null) {
    const p = allocate(--serial, 'exhibit', true, time)
    p.origin.copy(start)
    p.end.copy(end)
    p.start.copy(p.origin)
    measure(p)
    touch(p, surface, null)
    return p.code
  }

  function update(dt, time, origin) {
    for (const p of slots) {
      if (p.code === null) continue
      const first = p.first
      p.first = false
      if (first && p.code > 0) {
        // Record the displayed light source once. Turning the camera cannot
        // pull an already released strand back around a corner.
        const source = p.mine ? origin : remoteOrigin?.(p.owner)
        if (source && source.distanceToSquared(p.origin) < 16) p.start.copy(source)
        else {
          p.start.y -= Math.min(p.mine ? 0.135 : 0.22, p.distance * 0.2)
        }
      }
      const delta = Math.max(0, Math.min(dt, first ? 0.024 : 0.08))
      // Keep one visible frame, then smoothly absorb clock skew without
      // skips or reversals when worldTime is corrected by a new snapshot.
      const skew = first || p.at == null ? 0 : time - p.at - p.age - 0.034
      p.age += delta + Math.min(delta * 0.45, Math.max(0, skew))
      const after = p.age - p.duration
      if (p.duration > 0 && after < tailDuration) {
        const front = p.age >= p.duration ? 1 : pulseReach((p.travel * p.age) / p.duration) / p.distance
        const back = pulseReach((p.travel * Math.max(0, p.age - tailDuration)) / p.duration) / p.distance
        paths.emit(
          p.start,
          Math.min(1, back),
          p.end,
          Math.min(1, front),
          Math.max(0, after / tailDuration),
          p.mine,
          p.seed,
          p.age,
        )
      }
      // Contacts can arrive a network tick behind a short path. Give the
      // initial flash a frame even if the front has already faded away.
      if (p.surface >= 0 && after >= 0) {
        p.contactAge = p.contactAge < 0 ? 0 : p.contactAge + delta
        if (p.contactAge < responseDuration[p.surface]) {
          sparks.emit(
            p.contact,
            p.contactAge / responseDuration[p.surface],
            p.normal,
            0,
            p.surface,
            p.mine,
            p.seed,
            p.finish,
          )
          continue
        }
      }
      if (after >= tailDuration) {
        byNumber.delete(p.code)
        p.code = null
      }
    }
    paths.finish()
    sparks.finish()
  }

  function clear() {
    byNumber.clear()
    for (const p of slots) p.code = null
    paths.finish()
    sparks.finish()
  }

  return { event, update, demo, clear }
}

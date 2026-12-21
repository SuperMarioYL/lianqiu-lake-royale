import { stats } from './performance.js'
import * as T from 'three'
import { sunDirection, amber, dusk } from './daylight.js'
import { rain, wetness } from './rainlight.js'

// Capture the actual campus for metalwork and curved glazing. Only the static
// environment is visible at this point, so there are no cars baked into the sky.
export async function captureCampus(renderer, scene, shore, quality, checkpoint, own) {
  const rt = new T.WebGLCubeRenderTarget(quality === 'high' ? 256 : 128, { type: T.HalfFloatType })
  const probe = new T.CubeCamera(0.25, 340, rt)
  probe.position.set(-4, 4, 27)
  const pmrem = new T.PMREMGenerator(renderer)
  const clear = renderer.autoClear
  try {
    shore.setQuality('low')
    renderer.autoClear = true
    renderer.shadowMap.needsUpdate = true
    // Render the same six CubeCamera faces, yielding between submissions.
    // The target has no mipmaps and is only sampled after all faces are ready.
    probe.updateMatrixWorld()
    probe.coordinateSystem = renderer.coordinateSystem
    probe.updateCoordinateSystem()
    renderer.setRenderTarget(rt, 0)
    await renderer.compileAsync(scene, probe.children[0])
    for (const [face, camera] of probe.children.entries()) {
      await checkpoint(true)
      renderer.setRenderTarget(rt, face)
      renderer.render(scene, camera)
    }
    renderer.setRenderTarget(null)
    await checkpoint(true)
    const result = own(pmrem.fromCubemap(rt.texture))
    scene.environment = result.texture
  } finally {
    renderer.setRenderTarget(null)
    shore.setQuality(quality)
    renderer.autoClear = clear
    rt.dispose()
    pmrem.dispose()
  }
}

const vertex = `
varying vec2 uv0;
void main(){
  uv0=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`
const depth = `
uniform highp sampler2D depths;
uniform vec2 planes, invSize, rayScale;
uniform vec3 sunRay, up;
uniform float altitude;
varying vec2 uv0;
float readZ(vec2 uv){
  float d=texture2D(depths,uv).x;
  return 1./((1.-d)/planes.x+d/planes.y);
}
vec3 unprojectPoint(vec2 p){
  // Use the centre of the actual depth texel even on odd-sized buffers.
  vec2 uv=(floor(p/invSize+.001)+.5)*invSize;
  return vec3((uv*2.-1.)*rayScale,-1.)*readZ(uv);
}`
// Reconstruct view-space normals from the flatter side of discontinuities.
// The same half-resolution pass handles contact and visible sunlit mist.
const obscurance =
  depth +
  `
#include <packing>
uniform mat4 shadowFromView;
uniform sampler2D lightDepth;
uniform float shafts;
vec3 axis(vec3 p,vec2 d){
  vec3 a=unprojectPoint(uv0+d)-p;
  vec3 b=p-unprojectPoint(uv0-d);
  return abs(a.z)<abs(b.z)?a:b;
}
// Integrate only the visible segment of each ray. At altitude and outside
// the solar lobe the contribution is negligible, so skip the shadow reads.
float scattering(vec3 p,float jitter){
  if(shafts<.01)return 0.;
  float dist=length(p);
  vec3 ray=p/dist;
  if(dot(ray,sunRay)<.4)return 0.;
  float limit=min(dist,152.);
  float height=max(0.,altitude+.5*limit*dot(ray,up));
  float mist=exp(-.032*height)*(1.-exp(-limit*.009));
  if(mist<.004)return 0.;
  vec3 delta=mat3(shadowFromView)*ray*(limit/float(BEAM_STEPS));
  vec3 q=shadowFromView[3].xyz+jitter*delta;
  float beam=0.;
  for(int i=0;i<BEAM_STEPS;i++){
    if(any(greaterThan(abs(q-.5),vec3(.5))))break;
    float block=unpackRGBAToDepth(texture2D(lightDepth,q.xy));
    beam+=step(q.z-.00008,block);
    q+=delta;
  }
  return shafts*mist*beam/float(BEAM_STEPS);
}
// The district shadow map covers 436 metres. Trace the first few decimetres
// toward the sun in screen space to keep small feet, kerbs and rails grounded.
float contact(vec3 p,vec3 normal,float jitter){
  float incidence=dot(normal,sunRay);
  if(shafts<.01 || -p.z>52. || incidence<.04)return 0.;
  float pixel=-2.*p.z*invSize.y*rayScale.y;
  float thickness=.022+pixel;
  vec3 origin=p+normal*(.005+.8*pixel);
  vec3 stepRay=sunRay*(.26+4.*pixel);
  float hit=0.;
  for(int i=0;i<CONTACT_STEPS;i++){
    float f=(float(i)+.36+.58*jitter)/float(CONTACT_STEPS);
    vec3 q=origin+stepRay*f;
    if(-q.z<planes.x)break;
    vec2 uv=.5-.5*q.xy/(q.z*rayScale);
    if(any(greaterThan(abs(uv-.5),vec2(.5))))break;
    float dz=-q.z-readZ(uv);
    float cover=smoothstep(.4*thickness,thickness,dz)*(1.-smoothstep(2.*thickness,.13+3.*thickness,dz));
    hit=max(hit,cover*(1.-.67*f*f));
  }
  return hit*shafts*smoothstep(.04,.32,incidence)*(1.-smoothstep(23.,52.,-p.z));
}
void main(){
  vec3 p=unprojectPoint(uv0);
  float dist=-p.z;
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float beam=scattering(p,jitter);
  if(dist>178.){gl_FragColor=vec4(1.,dist,beam,0.);return;}
  vec3 n=cross(axis(p,vec2(invSize.x*2.,0.)),axis(p,vec2(0.,invSize.y*2.)));
  vec3 N=n*inversesqrt(max(dot(n,n),1.e-18));
  float phi=jitter*6.2831853;
  vec2 turn=vec2(cos(phi),sin(phi));
  mat2 rot=mat2(-.7374,.6755,-.6755,-.7374);
  float radius=clamp(.41+.021*dist,.48,2.25);
  vec2 disk=min(.11,radius*.5/dist)/rayScale;
  float occ=0.;
  for(int i=0;i<AO_SAMPLES;i++){
    turn=rot*turn;
    float ratio=(float(i)+.5)/float(AO_SAMPLES);
    vec2 offset=turn*(1.6*invSize+ratio*ratio*disk);
    vec3 delta=unprojectPoint(uv0+offset)-p;
    float len=length(delta);
    float cosine=dot(N,delta)/max(.001,len);
    occ+=max(0.,cosine-.085)*(1.-smoothstep(.035,radius,len));
  }
  float amount=1.-smoothstep(85.,178.,dist);
  float ao=1.-min(.55,occ*3.14/float(AO_SAMPLES))*amount;
  gl_FragColor=vec4(ao,dist,beam,contact(p,N,jitter));
}`
const grade =
  depth +
  `
uniform highp sampler2D hdr,ambient,bloomA,bloomB;
uniform float golden,night,wet;
uniform vec3 air;
uniform vec2 aoStep,fogRange;
const vec3 luma=vec3(.2126,.7152,.0722);
vec3 atmosphere(float z){
  if(z>178.)return vec3(1.,texture2D(ambient,uv0).b,0.);
  // Never interpolate depths across silhouettes before comparing them.
  vec2 center=floor(uv0/aoStep)+.5;
  vec4 sum=vec4(0.);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 texel=center+vec2(float(i),float(j));
    vec4 c=texture2D(ambient,texel*aoStep);
    vec2 k=texel-uv0/aoStep;
    float weight=exp2(-.98*dot(k,k)-abs(c.g-z)*106./(.75+z));
    sum+=vec4(c.rba,1.)*weight;
  }
  return sum.w<.0001?vec3(1.,0.,0.):sum.rgb/sum.w;
}
// The scene's smoothstep fog already reaches the horizon colour. Preserve
// its endpoint, restore mid-distance contrast and add low-lying moisture.
vec3 aerial(vec3 color,float z,vec3 ray){
  if(z>planes.y*.998 || fogRange.y-fogRange.x<300.)return color;
  float distance=z/max(.15,-ray.z);
  float height=max(0.,altitude+distance*dot(ray,up));
  float density=exp(-.009*(max(0.,altitude)+height));
  float veil=1.-exp(-max(0.,distance-7.)*(.00015+.00010*wet)*density);
  float fog=smoothstep(fogRange.x,fogRange.y,z);
  return mix(color,air,veil-.45*fog);
}
vec3 light(vec2 uv){return texture2D(hdr,uv).rgb;}
vec3 film(vec3 c){
  return c*(1.88*c+.112)/(c*(1.88*c+.707)+.142);
}
void main(){
  float z=readZ(uv0);
  vec3 color=max(vec3(0.),light(uv0));
  vec2 d=invSize*1.05;
  vec3 soft=.25*(light(uv0+d)+light(uv0-d)+light(uv0+d*vec2(1.,-1.))+light(uv0+d*vec2(-1.,1.)));
  // Limit sharpening in proportion to the source, especially dark branches
  // against bright sky. The occlusion pass should not extinguish emissives.
  color+=.34*clamp(color-soft,-.22*color,.24*color);
  vec3 visibility=atmosphere(z);
  float diffuse=1.-.84*smoothstep(.28,1.1,dot(color,luma));
  color*=mix(1.,visibility.r*(1.-.31*visibility.b),diffuse);
  vec3 ray=normalize(vec3((uv0*2.-1.)*rayScale,-1.));
  color=aerial(color,z,ray);
  float facing=clamp(dot(ray,sunRay),0.,1.);
  float phase=.014*pow(facing,5.)+.066*pow(facing,30.)+.126*pow(facing,190.);
  vec3 solar=mix(vec3(1.,.917,.785),vec3(1.,.648,.306),golden);
  color+=solar*visibility.g*phase*(.91+1.72*golden)*(1.+.43*wet);
  vec3 bloom=texture2D(bloomA,uv0).rgb*.66+texture2D(bloomB,uv0).rgb*.54;
  // Keep a luminous core and a wider, lower-energy halo around lamps.
  color+=bloom*(.15+.235*night+.035*golden);
  color=max(vec3(0.),color*(.885+.19*night-.016*golden));
  // Blend hue-preserving and per-channel shoulders. Both approach white
  // asymptotically, retaining the warm tint of bright stone and reflections.
  float peak=max(.00001,max(color.r,max(color.g,color.b)));
  vec3 hue=color*(film(vec3(peak)).x/peak);
  color=mix(film(color),hue,.46-.37*smoothstep(.74,4.5,peak));
  float lum=dot(color,luma);
  color=mix(vec3(lum),color,1.055-.052*night);
  // Place the lower midtones a little below the linear ramp. Split only
  // the darks and upper mids, leaving the white point neutral.
  float toe=1.-smoothstep(.0,.32,lum);
  float shoulder=smoothstep(.24,.72,lum)*(1.-smoothstep(.76,1.,lum));
  color*=mix(vec3(1.),vec3(.88,.932,1.018),toe*(.82-.53*night));
  color+=vec3(.012,.004,-.007)*shoulder;
  color*=1.-.324*dot(uv0-.5,uv0-.5);
  color=max(color,vec3(0.));
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  gl_FragColor.rgb+=grain*.005;
}`

const diffuseHighlights = `
varying vec2 uv0;
uniform sampler2D source;
uniform vec2 delta;
uniform float threshold;
void main(){
  vec3 sum=vec3(0.);
  float weight=0.;
  for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){
    vec2 offset=vec2(float(i),float(j));
    float w=exp(-.54*dot(offset,offset));
    vec3 c=texture2D(source,uv0+delta*offset).rgb;
    // Diffuse only excess radiance, with a soft knee at the threshold.
    // The second, wider pass uses all the energy in that first extraction.
    if(threshold>0.){
      float energy=dot(c,vec3(.26,.64,.10));
      float knee=.42*threshold;
      float excess=energy-threshold;
      float soft=clamp(excess+knee,0.,2.*knee);
      float bright=max(excess,soft*soft/(4.*knee));
      c*=min(bright,7.)/max(.0001,energy);
    }
    sum+=c*w;
    weight+=w;
  }
  gl_FragColor=vec4(sum/weight,1.);
}`
export function lighting(renderer, sun) {
  // r180 PCFSoft uses a fixed bilinear kernel. Keep its offset below one
  // street-level texel so shadows stay attached to narrow posts.
  sun.shadow.bias = -0.000105
  const available = renderer.extensions.has('EXT_color_buffer_float')
  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    samples: 2,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  })
  const ao = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
  const bloomA = ao.clone(),
    bloomB = ao.clone()
  const u = {
    source: { value: target.texture },
    delta: { value: new T.Vector2() },
    threshold: { value: 1 },
    bloomA: { value: bloomA.texture },
    bloomB: { value: bloomB.texture },
    lightDepth: { value: null },
    shadowFromView: { value: new T.Matrix4() },
    shafts: { value: 0 },
    sunRay: { value: new T.Vector3() },
    up: { value: new T.Vector3() },
    altitude: { value: 0 },
    wet: wetness,
    air: { value: new T.Color() },
    fogRange: { value: new T.Vector2() },
    golden: amber,
    night: dusk,
    depths: { value: target.depthTexture },
    hdr: { value: target.texture },
    ambient: { value: ao.texture },
    planes: { value: new T.Vector2() },
    rayScale: { value: new T.Vector2() },
    aoStep: { value: new T.Vector2() },
    invSize: { value: new T.Vector2() },
  }
  const screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const plane = new T.PlaneGeometry(2, 2)
  const pass = (fragment) =>
    new T.Mesh(
      plane,
      new T.ShaderMaterial({
        uniforms: u,
        vertexShader: vertex,
        fragmentShader: fragment,
        depthTest: false,
        depthWrite: false,
      }),
    )
  const shade = pass(obscurance),
    final = pass(grade),
    diffuse = pass(diffuseHighlights)
  const size = new T.Vector2()
  let enabled
  function resize(quality) {
    enabled = available && quality !== 'low'
    if (!enabled) return
    const high = quality === 'high'
    const samples = high ? 16 : 12
    if (shade.material.defines.AO_SAMPLES !== samples) {
      shade.material.defines = {
        AO_SAMPLES: samples,
        BEAM_STEPS: high ? 14 : 9,
        CONTACT_STEPS: high ? 6 : 4,
      }
      shade.material.needsUpdate = true
    }
    renderer.getDrawingBufferSize(size)
    const x = Math.ceil(size.x / 2),
      y = Math.ceil(size.y / 2)
    target.setSize(size.x, size.y)
    bloomA.setSize(Math.ceil(size.x / 4), Math.ceil(size.y / 4))
    bloomB.setSize(Math.ceil(size.x / 12), Math.ceil(size.y / 12))
    ao.setSize(x, y)
    u.invSize.value.set(1 / size.x, 1 / size.y)
    u.aoStep.value.set(1 / x, 1 / y)
  }
  function draw(scene, camera) {
    renderer.setRenderTarget(enabled ? target : null)
    renderer.clear()
    const start = stats && performance.now()
    renderer.render(scene, camera)
    const post = stats && performance.now()
    if (stats) stats.sample('worldIncludingLake', post - start)
    if (!enabled) return
    const p = camera.projectionMatrix.elements
    u.rayScale.value.set(1 / p[0], 1 / p[5])
    u.planes.value.set(camera.near, camera.far)
    u.sunRay.value.copy(sunDirection.value).transformDirection(camera.matrixWorldInverse)
    u.up.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse)
    u.altitude.value = camera.matrixWorld.elements[13]
    u.air.value.copy(scene.fog.color)
    u.fogRange.value.set(scene.fog.near, scene.fog.far)
    const daylight = 1 - T.MathUtils.smoothstep(dusk.value, 0.05, 0.75)
    u.shafts.value =
      sun.shadow.map && u.altitude.value < 400
        ? daylight * Math.min(1, sun.intensity) * (1 - 0.48 * rain.value)
        : 0
    u.lightDepth.value = sun.shadow.map?.texture || null
    u.shadowFromView.value.multiplyMatrices(sun.shadow.matrix, camera.matrixWorld)
    renderer.setRenderTarget(ao)
    renderer.render(shade, screen)
    u.source.value = target.texture
    u.delta.value.copy(u.invSize.value).multiplyScalar(2.36)
    u.threshold.value = 1.02 - 0.676 * dusk.value + 0.08 * amber.value
    renderer.setRenderTarget(bloomA)
    renderer.render(diffuse, screen)
    u.source.value = bloomA.texture
    u.delta.value.copy(u.invSize.value).multiplyScalar(7)
    u.threshold.value = 0
    renderer.setRenderTarget(bloomB)
    renderer.render(diffuse, screen)
    renderer.setRenderTarget(null)
    renderer.render(final, screen)
    if (stats) stats.sample('post', performance.now() - post)
  }
  async function prepare(scene, camera) {
    if (!enabled) return renderer.compileAsync(scene, camera)
    // Offscreen lighting uses linear output. Compiling for the default
    // framebuffer would leave the HDR variants to block the first draw.
    renderer.setRenderTarget(target)
    try {
      await Promise.all([
        renderer.compileAsync(scene, camera),
        renderer.compileAsync(shade, screen),
        renderer.compileAsync(diffuse, screen),
      ])
    } finally {
      renderer.setRenderTarget(null)
    }
    await renderer.compileAsync(final, screen)
  }
  function dispose() {
    for (const rt of [target, ao, bloomA, bloomB]) rt.dispose()
    for (const pass of [shade, final, diffuse]) pass.material.dispose()
    plane.dispose()
  }
  return { resize, draw, prepare, available, dispose }
}

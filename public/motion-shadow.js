import * as T from 'three'
import { groundY, isWater } from './world.js'
import { sunDirection, dusk } from './daylight.js'
import { rain } from './rainlight.js'

// The large static shadow map is cached. Draw a small moving silhouette
// for the local character and bike without rendering the campus again.
// The proxy meshes share the animated skeletons and geometry of the caster.
export function movingShadow(scene, renderer, own) {
  const size = 384
  const texture = new T.WebGLRenderTarget(size, size, { depthBuffer: false })
  own(texture)
  const mask = new T.Scene()
  const camera = new T.OrthographicCamera(-3.2, 3.2, 3.2, -3.2, 0.05, 20)
  const ink = new T.MeshBasicMaterial({ side: T.DoubleSide, depthTest: false, depthWrite: false })
  const cache = new WeakMap()
  const projection = { value: new T.Matrix4() },
    strength = { value: 0 }
  const material = new T.ShaderMaterial({
    uniforms: { silhouette: { value: texture.texture }, projection, strength },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform mat4 projection;
      varying vec2 p;
      varying vec2 area;
      void main(){
        vec4 w=modelMatrix*vec4(position,1.);
        p=(projection*w).xy*.5+.5;
        area=uv*2.-1.;
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: `
      uniform sampler2D silhouette;
      uniform float strength;
      varying vec2 p;
      varying vec2 area;
      void main(){
        float falloff=1.-smoothstep(.62,.98,length(area));
        if(falloff<.001 || any(greaterThan(abs(p-.5),vec2(.49))))discard;
        float w=(.76+1.28*length(area))/float(textureSize(silhouette,0).x);
        vec2 delta=vec2(w,0.);
        float shade=texture2D(silhouette,p).a*4.;
        for(int i=0;i<4;i++){
          shade+=2.*texture2D(silhouette,p+delta).a;
          shade+=texture2D(silhouette,p+delta+vec2(-delta.y,delta.x)).a;
          delta=vec2(-delta.y,delta.x);
        }
        gl_FragColor=vec4(.007,.011,.029,strength*falloff*shade/16.);
        #include <colorspace_fragment>
      }`,
  })
  const receiver = new T.Mesh(new T.PlaneGeometry(7, 7).rotateX(-Math.PI / 2), material)
  receiver.name = '近景动态投影'
  receiver.visible = false
  scene.add(receiver)
  function gather(source) {
    if (!source.isMesh || source.material.transparent) return
    let proxy = cache.get(source)
    if (!proxy) {
      proxy = source.clone(false)
      proxy.material = ink
      proxy.frustumCulled = proxy.matrixAutoUpdate = false
      proxy.castShadow = proxy.receiveShadow = false
      proxy.layers.set(0)
      cache.set(source, proxy)
    }
    proxy.geometry = source.geometry
    proxy.matrix.copy(source.matrixWorld)
    mask.add(proxy)
  }
  const direction = new T.Vector3()
  function draw(root, deck) {
    receiver.visible = false
    if (!root?.visible) return
    const { x, y, z } = root.position
    if (!deck && isWater(x, z)) return
    const floor = deck ? y : groundY(x, z, y)
    if (y - floor > 1.3) return
    const tilt = (dx, dz) =>
      deck
        ? 0
        : Math.atan2(
            T.MathUtils.clamp(groundY(x + dx, z + dz, y) - groundY(x - dx, z - dz, y), -0.18, 0.18),
            0.6,
          )
    receiver.rotation.set(-tilt(0, 0.3), 0, tilt(0.3, 0))
    receiver.position.set(x, floor + 0.037, z)
    direction.copy(sunDirection.value)
    direction.y = Math.max(0.56, direction.y)
    camera.position.copy(receiver.position).addScaledVector(direction, 7)
    camera.lookAt(receiver.position)
    camera.updateMatrixWorld()
    projection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    strength.value = (0.47 - 0.26 * dusk.value) * (1 - 0.53 * rain.value)
    mask.clear()
    root.updateMatrixWorld(true)
    root.traverseVisible(gather)
    const target = renderer.getRenderTarget()
    const alpha = renderer.getClearAlpha()
    try {
      renderer.setRenderTarget(texture)
      renderer.setClearAlpha(0)
      renderer.clear()
      renderer.render(mask, camera)
    } finally {
      renderer.setClearAlpha(alpha)
      renderer.setRenderTarget(target)
    }
    receiver.visible = true
  }
  return draw
}

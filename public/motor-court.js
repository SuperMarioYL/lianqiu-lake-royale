import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { finishes } from './surfaces.js'

// Visible only when inspecting a model. The separate reflection layer
// draws the selected body once, without capturing the lake or the entire city.
export const court = { x: 5, z: 149, y: 0.275 }
export function buildCourt(scene, exhibits) {
  const group = new T.Group()
  group.name = '湖畔展车台'
  group.position.set(court.x, 0, court.z)
  const detailLayer = 2
  for (const exhibit of exhibits) exhibit.root.traverse((o) => o.layers.enable(detailLayer))
  for (const obj of scene.children) if (obj.isLight) obj.layers.enable(detailLayer)
  const granite = finishes.stone
  const floor = new T.MeshStandardMaterial({
    map: granite.albedo,
    normalMap: granite.normal,
    roughnessMap: granite.arm,
    color: 0xc6cbc7,
    roughness: 0.72,
    metalness: 0.12,
    normalScale: new T.Vector2(0.26, 0.26),
  })
  const gold = new T.MeshStandardMaterial({ metalness: 0.78, roughness: 0.28, color: 0xdaa969 })
  const basalt = new T.MeshStandardMaterial({ metalness: 0.31, roughness: 0.56, color: 0x383d40 })
  const geometry = new T.CircleGeometry(5.88, 144)
  const uv = geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3.7, uv.getY(i) * 3.7)
  const mesh = new T.Mesh(geometry, floor)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = court.y
  mesh.receiveShadow = true
  group.add(mesh)
  const drum = new T.Mesh(new T.CylinderGeometry(5.91, 5.97, court.y + 0.05, 144), basalt)
  drum.position.y = court.y / 2 - 0.033
  group.add(drum)
  for (const [radius, w, mat] of [
    [3.61, 0.025, gold],
    [3.66, 0.115, basalt],
    [3.795, 0.022, gold],
    [5.81, 0.046, gold],
  ]) {
    const rim = new T.Mesh(new T.RingGeometry(radius, radius + w, 144), mat)
    rim.rotation.x = -Math.PI / 2
    rim.position.y = court.y + 0.002
    group.add(rim)
  }
  const shader = {
    name: 'Satin granite',
    uniforms: { textureMatrix: { value: null }, color: { value: null }, tDiffuse: { value: null } },
    vertexShader: `varying vec4 lookup;
    varying vec3 eye;
    uniform mat4 textureMatrix;
    void main(){
      lookup=textureMatrix*vec4(position,1.);
      eye=cameraPosition-(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `varying vec4 lookup;
    varying vec3 eye;
    uniform sampler2D tDiffuse;
    void main(){
      vec2 uv=lookup.xy/lookup.w;
      vec2 d=vec2(.0019,.0038);
      vec3 c=texture2D(tDiffuse,uv).rgb*.4;
      c+=.15*(texture2D(tDiffuse,uv+d).rgb+texture2D(tDiffuse,uv-d).rgb+
              texture2D(tDiffuse,uv+vec2(d.x,-d.y)).rgb+texture2D(tDiffuse,uv+vec2(-d.x,d.y)).rgb);
      float glancing=pow(1.-max(0.,normalize(eye).y),3.);
      gl_FragColor=vec4(min(c,vec3(1.15)),.085+.31*glancing);
      #include <colorspace_fragment>
    }`,
  }
  const mirror = new Reflector(new T.CircleGeometry(5.88, 144), {
    textureWidth: 640,
    textureHeight: 384,
    multisample: 0,
    shader,
  })
  mirror.rotation.x = -Math.PI / 2
  mirror.position.y = court.y + 0.004
  mirror.material.transparent = true
  mirror.material.depthWrite = false
  mirror.camera.layers.set(detailLayer)
  group.add(mirror)
  group.visible = false
  scene.add(group)
  return group
}

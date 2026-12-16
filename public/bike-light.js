import * as T from 'three'
import { dusk } from './daylight.js'
import { wetness } from './rainlight.js'
import { free, groundY, trace } from './world.js'
import { pavingGrain } from './paving.js'
import { finishes } from './surfaces.js'

const { clamp } = T.MathUtils

// Project only the two local light pools. Real spot lights would shade every
// building and add a shadow pass for a pair of small, moving lenses.
function roadLight() {
  return new T.ShaderMaterial({
    uniforms: {
      front: { value: new T.Vector3() },
      rear: { value: new T.Vector3() },
      brake: { value: 0 },
      night: dusk,
      wet: wetness,
      grain: { value: pavingGrain },
      asphalt: { value: finishes.asphalt?.normal ?? pavingGrain },
    },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      attribute vec3 beam;
      varying vec3 pool, site;
      void main() {
        pool=beam;
        site=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform vec3 front, rear;
      uniform float brake, night, wet;
      uniform sampler2D grain, asphalt;
      varying vec3 pool, site;
      void main() {
        bool head=pool.y>0.;
        float d=abs(pool.y), u=abs(pool.x);
        vec3 lamp=head ? front : rear;
        vec3 direction=lamp-site;
        vec3 eye=normalize(cameraPosition-site);
        vec3 up=normalize(cross(dFdx(direction),dFdy(direction)));
        // Sample the same mineral relief, orientation and scale as the road
        // shader. The wet highlights stay on the aggregate as the bike moves.
        const mat2 paving=mat2(.8,.6,-.6,.8);
        vec2 slope=transpose(paving)*(texture2D(asphalt,paving*site.xz*.205).rg-.5);
        vec4 grit=texture2D(grain,site.xz*.173);
        float film=smoothstep(.28,.78,.56*grit.r+.31*grit.g+.13*grit.b);
        vec2 ripple=slope*mix(.72,.15,film)+.063*(grit.ba-.5);
        vec3 n=normalize(up+vec3(ripple.x,0.,ripple.y));
        float alignment=max(0.,dot(reflect(-normalize(direction),n),eye));
        float sheen=wet*(.67*pow(alignment,5.)+(.85+3.4*film)*pow(alignment,96.));
        float mineral=.72+.28*grit.a+.20*grit.b-.15*wet;
        float envelope;
        vec3 color;
        if(head){
          // Twin projectors with a broad peripheral spill and a softer
          // long-throw core. Keep the first metre visible from a low camera.
          float core=exp(-8.5*(u-.17)*(u-.17));
          float near=.53*exp(-.91*d)*exp(-1.1*u*u);
          float beam=smoothstep(.14,2.5,d)*(.34+.66*core)/(1.+.027*d*d);
          envelope=(near+beam)*(1.-smoothstep(9.,15.,d));
          color=mix(vec3(.126,.171,.221),vec3(.21,.252,.273),core);
        } else {
          float spread=exp(-3.6*u*u);
          envelope=(.36+.64*spread)*(1.-smoothstep(.1,4.,d))/(1.+.55*d*d);
          color=vec3(.142,.006,.0028)*(1.+2.6*brake);
        }
        float fade=smoothstep(.008,.48+.44*u*u,d)*(1.-smoothstep(.47,1.,u));
        float gain=pool.z*fade*envelope*smoothstep(.025,.83,night);
        gl_FragColor=vec4(color*(mineral+sheen),gain);
        #include <colorspace_fragment>
      }`,
  })
}

// A short series of rays bounds the light at walls and railings. Between
// them sample the same surface the wheels use, ending each strip at water
// or a drop from the edge of a deck. Never connect two disconnected banks.
const headlight = { columns: 28, rows: 34, length: 15, width: 0.82, spread: 0.43 }
const taillight = { columns: 16, rows: 14, length: 4, width: 0.48, spread: 0.53 }

export function createBikeLight(scene) {
  const count = (b) => (b.columns + 1) * (b.rows + 1)
  const size = count(headlight) + count(taillight)
  const geometry = new T.BufferGeometry()
  const dynamic = (array, n) => new T.BufferAttribute(array, n).setUsage(T.DynamicDrawUsage)
  const position = dynamic(new Float32Array(size * 3), 3)
  const beam = dynamic(new Float32Array(size * 3), 3)
  const index = dynamic(new Uint16Array(size * 6), 1)
  geometry.setAttribute('position', position)
  geometry.setAttribute('beam', beam)
  geometry.setIndex(index)
  const light = new T.Mesh(geometry, roadLight())
  const { front, rear, brake } = light.material.uniforms
  light.name = '澜影 R1 · 路面灯光'
  light.visible = false
  // The moving world-space buffer cannot reuse an automatically fitted sphere.
  geometry.boundingSphere = new T.Sphere(front.value, 19)
  scene.add(light)

  let vertex, used
  function project(b, lamp, dx, dz, grade) {
    const { columns, rows, length, width, spread } = b
    const sign = b === headlight ? 1 : -1
    let previous = 0
    for (let i = 0; i <= columns; i++) {
      const side = (2 * i) / columns - 1
      const x = lamp.x - dz * side * width,
        z = lamp.z + dx * side * width
      const sx = dx - dz * side * spread,
        sz = dz + dx * side * spread
      const blocked = side !== 0 && trace(lamp.x, lamp.y, lamp.z, x - lamp.x, 0, z - lamp.z, 1) < 1
      const limit = blocked ? 0 : trace(x, lamp.y, z, sx, grade - 0.024, sz, length)
      let end = -1,
        lastY,
        lastD
      for (let j = 0; j <= rows; j++) {
        const t = j / rows
        const d = length * t * (0.56 + 0.44 * t)
        if (d > limit) break
        const u = x + sx * d,
          v = z + sz * d,
          y = groundY(u, v)
        if (y < 0 || (j && Math.abs(y - lastY) > 0.07 + 0.35 * (d - lastD))) break
        // Cover thin posts that fit between two neighbouring rays.
        const margin = 0.042 + (0.62 * (width + d * spread)) / columns
        if (!free(u, v, margin)) break
        // Bridge paving stands 22 mm above its analytical height.
        position.setXYZ(vertex + j, u, y + 0.034, v)
        beam.setXYZ(vertex + j, side, sign * (d + 0.001), 1)
        lastY = y
        lastD = d
        end = j
      }
      if (end >= 0 && end < rows) beam.setZ(vertex + end, 0)
      if (i) {
        const common = Math.min(previous, end)
        for (let j = 0; j < common; j++) {
          const c = vertex + j,
            a = c - rows - 1
          index.array[used++] = a
          index.array[used++] = c
          index.array[used++] = a + 1
          index.array[used++] = c
          index.array[used++] = c + 1
          index.array[used++] = a + 1
        }
      }
      previous = end
      vertex += rows + 1
    }
  }

  const forward = new T.Vector3()
  // The caller supplies the occupied bike only. Passing no bike clears a
  // previous frame when dismounting or changing to a showroom camera.
  return (bike, steer, braking = 0) => {
    light.visible = false
    if (!bike?.root.visible || dusk.value <= 0.025) return
    const { mount, root } = bike
    mount.updateWorldMatrix(true, false)
    front.value.set(0, 0.842, -1.022).applyMatrix4(mount.matrixWorld)
    rear.value.set(0, 0.832, 0.895).applyMatrix4(mount.matrixWorld)
    forward.set(0, 0, -1).transformDirection(root.matrixWorld)
    const horizontal = Math.hypot(forward.x, forward.z)
    const dx = forward.x / horizontal,
      dz = forward.z / horizontal
    const angle = steer == null ? -mount.userData.steeringAngle * 0.78 : 0.19 * clamp(steer, -1, 1)
    const c = Math.cos(angle),
      s = Math.sin(angle)
    vertex = used = 0
    project(headlight, front.value, dx * c - dz * s, dz * c + dx * s, forward.y / horizontal)
    project(taillight, rear.value, -dx, -dz, -forward.y / horizontal)
    brake.value = clamp(braking, 0, 1)
    geometry.setDrawRange(0, used)
    position.needsUpdate = beam.needsUpdate = index.needsUpdate = true
    light.visible = used > 0
  }
}

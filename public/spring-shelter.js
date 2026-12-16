import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { columnOffsets, platformPoint } from './paths.js'
import { dusk } from './daylight.js'
import { finishes } from './surfaces.js'
import { at } from './shore-parts.js'

const walnut = 0x8a522c,
  cedar = 0xb97738,
  honey = 0xda9b42,
  bronze = 0xcea56f,
  limestone = 0xf0eee3
const span = 3.75,
  rise = 0.83,
  radius = ((span * span) / 4 + rise * rise) / (2 * rise)
const front = 1.29,
  rear = 5.64
const position = (v) => front + (rear - front) * v

// Eight shallow circular vaults share a continuous crossfall to the back.
// Build each bay separately so its normals break at the valley gutter.
function vault(s, v) {
  const u = s - (Math.floor(s / span) + 0.5) * span
  const arch = Math.sqrt(radius * radius - u * u) - radius + rise
  return 4.2 - 0.28 * v + 1.18 * v * (1 - v) + arch
}

function roof(sample, deck, lights) {
  const point = (p, v, h) => at(p, position(v), vault(p.s, v) + h)
  for (let bay = -4; bay < 4; bay++) {
    const path = Array.from({ length: 17 }, (_, i) => sample((bay + i / 16) * span))
    deck.sheet(path, 7, (p, v) => point(p, v, 0), 0xfffdf5)
    deck.sheet(path, 7, (p, v) => point(p, 1 - v, -0.085), 0xebe5d5)
    for (const edge of [0, 1]) {
      const inward = edge ? -0.04 : 0.04
      deck.sheet(path, 1, (p, j) => point(p, edge, 0.014 - j * 0.109), limestone)
      deck.sheet(path, 1, (p, j) => point(p, edge, -0.095 - j * 0.097), walnut)
      deck.sheet(path, 1, (p, j) => point(p, edge + j * inward, -0.192), cedar)
      deck.sheet(path, 1, (p, j) => point(p, edge + inward, -0.192 + j * 0.107), walnut)
      lights.sheet(path, 1, (p, j) => point(p, edge + inward * (0.51 + j * 0.24), -0.195), 0xffd1a2)
    }
    // The deep curved glulam beam ties adjacent timber forks together.
    for (const v of [0.3, 0.706]) {
      for (const side of [-1, 1])
        deck.sheet(path, 1, (p, j) => point(p, v + 0.019 * side, -0.077 - 0.154 * j), walnut)
      deck.sheet(path, 1, (p, j) => point(p, v + 0.019 * (2 * j - 1), -0.231), cedar)
    }
    // Standing seams catch the light across the white shell.
    for (const i of [4, 8, 12]) {
      const s = path[i].s
      deck.sheet([sample(s - 0.012), sample(s + 0.012)], 7, (p, v) => point(p, v, 0.007), 0xddd9cd)
    }
  }
  for (let i = -4; i <= 4; i++) {
    const s = i * span,
      p = sample(s)
    if (Math.abs(i) === 4) deck.sheet([0, -0.09], 7, (h, v) => point(p, v, h), limestone)
    const seam = [sample(s - 0.041), sample(s + 0.041)]
    deck.sheet(seam, 7, (p, v) => point(p, v, 0.008), 0x80543a)
    deck.sheet(seam, 7, (p, v) => point(p, v, -0.113), walnut)
  }
}

function support(stop, s, sample, pieces) {
  const { x, z } = platformPoint(stop, s, 4.36)
  const angle = Math.atan2(-stop.dz, stop.dx)
  // Preserve the 23 cm square pillar in the collision model. The stone shoe
  // and its cap are independent of the timber's orientation in the curve.
  for (const [y, width, h, color] of [
    [0.21, 0.414, 0.09, 0xb6b4aa],
    [0.39, 0.342, 0.28, limestone],
    [0.55, 0.38, 0.055, 0xd9d7cd],
    [0.596, 0.281, 0.046, 0x514032],
    [0.639, 0.256, 0.042, bronze],
    [3.15, 0.269, 0.106, bronze],
  ])
    pieces.box(color, x, y, z, width, h, width, 0, angle)
  const beam = (a, b, h, w, color = walnut) => pieces.beam(color, a, b, h, w, 'cedar')
  const along = (u, v) => at(sample(u), position(v), vault(u, v) - 0.194)
  pieces.piece('cedar', honey, x, 2.155, z, 3.05, 0.229, 0.229, 0, angle, Math.PI / 2)
  for (const side of [-1, 1]) {
    const joint = platformPoint(stop, s, 4.36 + side * 0.116)
    pieces.box(0xbd7c32, joint.x, 1.905, joint.z, 0.032, 2.44, 0.009, 0, angle)
    const end = along(s + side * 1.36, 0.706)
    beam({ x, y: 3.05, z }, end, 0.162, 0.178, cedar)
    const foot = platformPoint(stop, s, 4.36 + side * 0.082)
    beam({ ...foot, y: 2.89 }, along(s + side * 0.061, side < 0 ? 0.145 : 0.93), 0.145, 0.081)
  }
  // Two timber cheeks straddle a transverse saddle at the head of the post.
  for (const offset of [-0.078, 0.078]) {
    const rib = (v) => at(sample(s + offset), position(v), vault(s + offset, v) - 0.168)
    for (let i = 0; i < 6; i++) beam(rib(i / 6), rib((i + 1) / 6), 0.158, 0.065, cedar)
  }
}

const lampReach = 0.46
const lampHeight = 3.34
const lampWoodLine = 0.3

// Two bent bronze arms hang from a common stem. The turned socket conceals
// the top of the opal diffuser and its narrow brass retaining collar.
function pendant() {
  const v = (x, y) => new T.Vector3(x, y, 0)
  const bow = new T.CatmullRomCurve3([
    v(0, 0.105),
    v(0.105, 0.103),
    v(0.21, 0.179),
    v(0.36, 0.174),
    v(0.451, 0.104),
    v(lampReach, 0.025),
  ])
  const socket = new T.LatheGeometry(
    [
      [0, -0.12],
      [0.088, -0.12],
      [0.115, -0.104],
      [0.117, -0.08],
      [0.085, -0.066],
      [0.059, -0.021],
      [0.057, 0.007],
      [0.039, 0.016],
      [0.036, 0.047],
      [0, 0.047],
    ].map(([r, y]) => new T.Vector2(r, y)),
    10,
  )
  return mergeGeometries([new T.TubeGeometry(bow, 9, 0.021, 6), socket.translate(lampReach, 0, 0)])
}

function pendantRow(sample, pieces) {
  const arm = position(lampWoodLine)
  for (const s of [-12.5, -7.5, -2.5, 2.5, 7.5, 12.5]) {
    const p = sample(s),
      yaw = Math.atan2(-p.dz, p.dx)
    const centre = at(p, arm, lampHeight)
    const top = vault(s, lampWoodLine) - 0.216
    pieces.beam(bronze, at(p, arm, lampHeight + 0.036), at(p, arm, top), 0.047, 0.047)
    pieces.box(bronze, centre.x, top - 0.012, centre.z, 0.165, 0.073, 0.147, 0, yaw)
    pieces.box(0xc49648, centre.x, lampHeight + 0.078, centre.z, 0.094, 0.119, 0.094, 0, yaw)
    for (const side of [-1, 1]) {
      const head = at(p, arm, lampHeight - 0.253, side * lampReach)
      pieces.piece('bronze', bronze, centre.x, centre.y, centre.z, 1, 1, 1, 0, yaw + (side < 0 ? Math.PI : 0))
      pieces.piece('opal', 0xfff2cf, head.x, head.y, head.z, 0.219, 0.389, 0.219)
    }
  }
}

export function springShelter(stop, sample, pieces, deck, lights) {
  roof(sample, deck, lights)
  pendantRow(sample, pieces)
  for (const s of columnOffsets) support(stop, s, sample, pieces)
}

// Local X is the length axis of each laminated post and rafter. Keep the
// grain aligned to the member, including on the two slopes of each fork.
function springWood() {
  const wood = new T.MeshStandardMaterial({ roughness: 0.42, metalness: 0 })
  wood.onBeforeCompile = (shader) => {
    shader.uniforms.night = dusk
    shader.vertexShader =
      'varying vec2 vTimber;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float lengthwise=position.x*length(instanceMatrix[0].xyz);
        float across=position.y*length(instanceMatrix[1].xyz)+position.z*length(instanceMatrix[2].xyz);
        vTimber=vec2(lengthwise,across)+instanceMatrix[3].xz;
      `,
      )
    shader.fragmentShader =
      'uniform float night; varying vec2 vTimber;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        float growth=vTimber.y*112.+2.1*sin(vTimber.x*1.83+vTimber.y*13.);
        float shade=sin(growth)+.31*sin(growth*2.7+.7*cos(vTimber.x*4.));
        diffuseColor.rgb*=1.+.18*shade*(1.-smoothstep(.7,2.3,fwidth(growth)));
        totalEmissiveRadiance+=night*diffuseColor.rgb*vec3(.48,.26,.14);
      `,
      )
  }
  return wood
}

export function springMaterials() {
  const opal = new T.MeshStandardMaterial({ roughness: 0.34 })
  opal.onBeforeCompile = (shader) => {
    shader.uniforms.night = dusk
    shader.fragmentShader =
      'uniform float night;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=vec3(1.,.765,.46)*(.20+night*3.5);
    `,
      )
  }
  return {
    cedar: { material: springWood() },
    bronze: {
      geometry: pendant(),
      material: new T.MeshStandardMaterial({ metalness: 0.593, roughness: 0.196 }),
    },
    opal: { geometry: new T.SphereGeometry(0.5, 10, 7), material: opal, castShadow: false },
  }
}

export function springFinish(stop, finish) {
  const material = finish.clone()
  material.onBeforeCompile = (shader) => {
    shader.uniforms.stationFrame = { value: new T.Vector4(stop.x, stop.z, stop.dx, stop.dz) }
    shader.uniforms.night = dusk
    shader.uniforms.paving = { value: finishes.paving?.albedo }
    shader.vertexShader =
      'uniform vec4 stationFrame; varying vec3 vStop;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec2 delta=position.xz-stationFrame.xy;
        vStop=vec3(dot(delta,stationFrame.zw),dot(delta,vec2(-stationFrame.w,stationFrame.z)),position.y);
      `,
      )
    shader.fragmentShader =
      'uniform sampler2D paving; uniform float night; varying vec3 vStop;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        float bay=abs(mod(vStop.x,5.)-2.5);
        float cover=1.-smoothstep(14.6,15.6,abs(vStop.x));
        float spot=exp(-.48*bay*bay-.45*pow(abs(vStop.y-2.66),2.))*cover;
        if(vStop.z<.2) {
          vec2 uv=vStop.xy/vec2(.624,.312);
          vec2 seam=abs(fract(uv)-.5);
          vec2 halfPixel=clamp(fwidth(uv),vec2(.001),vec2(.38));
          vec2 grout=smoothstep(.487-halfPixel,.50+halfPixel,seam);
          diffuseColor.rgb*=(.77+.53*texture2D(paving,vStop.xy*.217).rgb)*(1.-.29*max(grout.x,grout.y));
          totalEmissiveRadiance+=night*(spot+.18*cover)*vec3(.37,.185,.072);
        } else {
          totalEmissiveRadiance+=night*diffuseColor.rgb*vec3(.31,.165,.069)*(.46+spot);
        }
      `,
      )
  }
  return material
}

export function springSigns(sample, pieces, sign) {
  const board = new T.PlaneGeometry(2.21, 0.548)
  const faces = []
  // Mount the names under two crests. They clear the train's silhouette
  // from the lakeside path while facing the arrival court on the reverse.
  for (const s of [-1.5 * span, 1.5 * span]) {
    const p = sample(s),
      yaw = Math.atan2(-p.dz, p.dx)
    const v = 0.058,
      mid = at(p, position(v), 4.225)
    pieces.box(0x34241b, mid.x, mid.y, mid.z, 2.282, 0.607, 0.137, 0, yaw)
    for (const side of [-1, 1]) {
      const q = at(p, position(v) + 0.07 * side, mid.y)
      const face = new T.Mesh(board, sign)
      face.position.set(q.x, q.y, q.z)
      face.rotation.y = yaw + (side < 0 ? Math.PI : 0)
      faces.push(face)
      const u = s + side * 0.813
      pieces.beam(
        bronze,
        at(p, position(v), 4.514, side * 0.813),
        at(sample(u), position(v), vault(u, v) - 0.068),
        0.028,
        0.035,
      )
      pieces.box(bronze, mid.x, mid.y + side * 0.292, mid.z, 2.293, 0.027, 0.164, 0, yaw)
    }
  }
  return faces
}

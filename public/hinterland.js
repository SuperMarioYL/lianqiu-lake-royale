import * as T from 'three'
import { campusEdge } from './districts.js'
import { touches } from './footprints.js'
import { insert, keyAt } from './paths.js'
import { dusk } from './daylight.js'

// A single low-cost silhouette for outlying houses. The roof gets shallower
// on the few taller residential blocks. All dimensions are local metres.
function homes() {
  const position = [],
    uv = []
  const a = [-0.5, 0, 0.5],
    b = [0.5, 0, 0.5],
    c = [0.5, 0, -0.5],
    d = [-0.5, 0, -0.5]
  const e = [-0.5, 1, 0.5],
    f = [0.5, 1, 0.5],
    g = [0.5, 1, -0.5],
    h = [-0.5, 1, -0.5]
  const i = [-0.5, 1.19, 0],
    j = [0.5, 1.19, 0]
  function quad(p, q, r, s) {
    position.push(...p, ...q, ...r, ...p, ...r, ...s)
    uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1)
  }
  quad(a, b, f, e)
  quad(b, c, g, f)
  quad(c, d, h, g)
  quad(d, a, e, h)
  quad(e, f, j, i)
  quad(i, j, g, h)
  position.push(...e, ...i, ...h, ...g, ...j, ...f)
  uv.push(0, 1, 0.5, 1, 1, 1, 0, 1, 0.5, 1, 1, 1)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.computeVertexNormals()
  const material = new T.MeshLambertMaterial()
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDusk = dusk
    shader.vertexShader =
      'varying vec4 dwelling;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      float height = length(instanceMatrix[1].xyz);
      float width = length(instanceMatrix[abs(normal.x) > .5 ? 2 : 0].xyz);
      transformed.y = min(1.,position.y) + max(0.,position.y - 1.) * (1. - smoothstep(8.,25.,height));
      // A small window count per facade avoids subpixel stripes.
      vec2 bays = max(vec2(1.), floor(vec2(width / 3.7, height / 3.2)));
      dwelling = vec4(uv * bays, fract(dot(instanceMatrix[3].xz, vec2(.137,.317))), normal.y);
    `,
      )
    shader.fragmentShader =
      'varying vec4 dwelling; uniform float uDusk;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        float seed = dwelling.z;
        float roof = step(.5, dwelling.w);
        vec2 st = dwelling.xy;
        vec2 footprint = max(fwidth(st), vec2(.001));
        vec2 edge = abs(fract(st) - .5);
        vec2 pane = 1.-smoothstep(vec2(.23,.20)-footprint*.45, vec2(.23,.20)+footprint*.45, edge);
        float odds = fract(sin(dot(floor(st),vec2(11.3,64.9))+seed*45.)*3417.);
        float resolved = 1.-smoothstep(.22,1.2,max(footprint.x,footprint.y));
        float on = step(.73-.21*seed, odds);
        float lights = mix(.029 + .059*seed, pane.x*pane.y*on, resolved);
        vec3 tile = mix(vec3(.19,.25,.30),vec3(.41,.22,.15),smoothstep(.56,.96,seed));
        diffuseColor.rgb *= mix(vec3(.95-.49*resolved*pane.x*pane.y),tile,roof);
        vec3 warmth = mix(vec3(1.,.49,.18),vec3(.56,.78,1.),step(.79,seed));
        totalEmissiveRadiance += warmth * uDusk * (1.-roof) * lights * (.64 + seed);
      `,
      )
  }
  return { geometry, material }
}

// Point-size attenuation keeps the gaps between lamps visible, even along
// an oblique view. Fade additive light to black at the same fog distance
// as the rest of the scene.
function lanterns(scene, locations, colours) {
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(locations, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colours, 3))
  const material = new T.ShaderMaterial({
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), uDusk: dusk },
    fog: true,
    vertexColors: true,
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec3 tint;
      #include <fog_pars_vertex>
      void main(){
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(1140.*projectionMatrix[1][1]/max(1.,-mvPosition.z),1.3,5.);
        tint = color;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uDusk;
      varying vec3 tint;
      #include <fog_pars_fragment>
      void main(){
        vec2 p = gl_PointCoord * 2. - 1.;
        float light = exp(-3.7*dot(p,p));
        #ifdef USE_FOG
          light *= 1. - smoothstep(fogNear,fogFar,vFogDepth);
        #endif
        gl_FragColor = vec4(tint, light*uDusk);
        #include <colorspace_fragment>
      }`,
  })
  const points = new T.Points(geometry, material)
  points.name = 'garden.countryLights'
  scene.add(points)
  return points
}

// Scenic, unlabelled groups outside the play area. Share the channel map
// with the ground shader. R stores bank distance, G crop maturity, B soil
// brightness and A the diffuse pools cast by small clusters of windows.
export function countryside(scene, water, boughs) {
  const { data, width: n } = water.map.image
  const unit = water.unit
  let seed = 739213
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const location = [],
    colours = []
  const houses = [],
    trees = [],
    yards = new Map()
  const vacant = (x, z, radius) => {
    const nearby = yards.get(keyAt(x, z))
    return (
      !nearby || nearby.every((yard) => (x - yard.x) ** 2 + (z - yard.z) ** 2 > (radius + yard.radius) ** 2)
    )
  }
  const up = new T.Vector3(0, 1, 0)
  const rot = new T.Quaternion(),
    matrix = new T.Matrix4()
  const vector = (x, y, z) => new T.Vector3(x, y, z)
  function instance(list, x, y, z, w, h, d, yaw, color) {
    matrix.compose(vector(x, y, z), rot.setFromAxisAngle(up, yaw), vector(w, h, d))
    list.push([matrix.clone(), color])
  }
  function mount(list, shape, name) {
    const mesh = new T.InstancedMesh(shape.geometry, shape.material, list.length)
    for (let i = 0; i < list.length; i++) {
      mesh.setMatrixAt(i, list[i][0])
      mesh.setColorAt(i, list[i][1])
    }
    mesh.name = 'garden.' + name
    scene.add(mesh)
  }
  function brush(x, z, radius, shade, light) {
    const u = x / unit + n / 2 - 0.5,
      v = z / unit + n / 2 - 0.5
    const r = radius / unit
    for (let j = Math.ceil(v - r); j <= v + r; j++)
      for (let i = Math.ceil(u - r); i <= u + r; i++) {
        const k = (j * n + i) * 4
        const t = 1 - ((i - u) ** 2 + (j - v) ** 2) / (r * r)
        if (t <= 0 || data[k] < 130) continue
        data[k + 2] = Math.min(data[k + 2], 149 - shade * t)
        data[k + 3] = Math.max(data[k + 3], light * t * t)
      }
  }
  function tree(x, z, h) {
    if (water.distance(x, z) < 6 || touches(campusEdge, x, z, 72)) return
    const w = h * (0.52 + rand() * 0.33)
    const color = new T.Color(rand() < 0.24 ? 0x738348 : 0x536b43).multiplyScalar(0.74 + rand() * 0.46)
    instance(trees, x, h * 0.47, z, w, h * 0.68, w * 0.93, rand() * 6.28, color)
    brush(x, z, w * 1.7, 79, 0)
  }

  // Each cluster has its own skew, rotation and paddies. Bake once and
  // use hardware mip filtering, so small plots merge gently at the horizon.
  function plot(x, z, w, d, angle, maturity) {
    const c = Math.cos(angle),
      s = Math.sin(angle)
    const u = x / unit + n / 2 - 0.5,
      v = z / unit + n / 2 - 0.5
    const rx = w / (unit * 2),
      rz = d / (unit * 2),
      r = Math.ceil(rx + rz)
    const skew = (rand() - 0.5) * 0.18,
      tone = 90 + rand() * 76
    for (let j = Math.ceil(v - r); j <= v + r; j++)
      for (let i = Math.ceil(u - r); i <= u + r; i++) {
        const a = (i - u) * c + (j - v) * s,
          b = (j - v) * c - (i - u) * s
        const margin = Math.min(rx - Math.abs(a + b * skew), rz - Math.abs(b))
        if (margin < 0) continue
        const k = 4 * (j * n + i)
        data[k + 1] = maturity
        data[k + 2] = Math.max(35, tone - 43 * Math.max(0, 1 - margin) + a * 0.23)
      }
  }
  for (let g = 0; g < 435; g++) {
    const x = (rand() - 0.5) * 4460,
      z = (rand() - 0.5) * 4240 - 308
    if (touches(campusEdge, x, z, 150)) continue
    const angle = (rand() - 0.5) * 1.21 + 0.31 * Math.sin(z * 0.005)
    const c = Math.cos(angle),
      s = Math.sin(angle)
    const rows = 2 + Math.floor(rand() * 4),
      crop = rand() ** 1.4 * 181 + 19
    let across = -rows * 27
    for (let r = 0; r < rows; r++) {
      const depth = 32 + rand() * 52
      let along = -118 - rand() * 78
      while (along < 104) {
        const width = 50 + rand() * 121
        const a = along + width * 0.5,
          b = across + depth * 0.5
        plot(x + a * c - b * s, z + a * s + b * c, width, depth, angle, Math.min(251, crop + rand() * 47))
        along += width + 3.1
      }
      across += depth + 3 + rand() * 6
    }
  }
  // Populate discontinuous stretches of bank. The broad, low crowns carry
  // the tree line beyond the distance where individual twigs are culled.
  for (let i = 0; i < water.shore.length; i += 16 + Math.floor(rand() * 18)) {
    const { x, z, r } = water.shore[i],
      angle = rand() * 6.28
    const dx = Math.cos(angle),
      dz = Math.sin(angle),
      distance = r + 13 + rand() * 44
    const count = 5 + Math.floor(rand() * 10)
    for (let j = 0; j < count; j++) {
      const a = (j - count * 0.5) * 8.5,
        b = distance + (rand() - 0.5) * 19
      tree(x + dx * b + dz * a, z + dz * b - dx * a, 7 + rand() * 9)
    }
  }

  function village(p, dx, dz, urban) {
    const yaw = Math.atan2(-dz, dx),
      side = rand() < 0.5 ? -1 : 1
    const count = urban ? 3 + Math.floor(rand() * 3) : 5 + Math.floor(rand() * 5)
    const palette = [0xb8afa2, 0xa59e8e, 0xc5c1ae, 0x8e9695, 0xa09884]
    for (let i = 0; i < count; i++) {
      const along = (i - count * 0.5) * (urban ? 39 : 20)
      const across = (urban ? 33 : 17) + rand() * 10
      const x = p.x + dx * along - dz * across * side,
        z = p.z + dz * along + dx * across * side
      const w = urban ? 23 + rand() * 10 : 8 + rand() * 9,
        d = urban ? 12 + rand() * 7 : 7 + rand() * 5
      const clearance = Math.hypot(w, d) * 0.5 + 4
      if (water.distance(x, z) < clearance || touches(campusEdge, x, z, urban ? 249 : 132)) continue
      const h = urban ? 16 + rand() ** 1.6 * 39 : 4.5 + rand() * 6.3
      const color = new T.Color(palette[Math.floor(rand() * palette.length)])
      const angle = yaw + (rand() - 0.5) * 0.14
      const radius = Math.hypot(w, d) * 0.5
      const offset = radius + 7
      if (rand() < 0.47) tree(x - dz * side * offset, z + dx * side * offset, 7 + rand() * 8)
      if (!vacant(x, z, radius)) continue
      // Pad each local cell lookup by the largest possible neighbouring plot.
      const pad = radius + 20
      insert(yards, { x, z, radius }, x - pad, z - pad, x + pad, z + pad)
      instance(houses, x, 0.075, z, w, h, d, angle, color)
      brush(x, z, w * 1.4, 88, urban ? 82 : 41)
    }
  }
  // Sparse hamlets and occasional taller groups along curving country lanes.
  // These are atmospheric scenery and do not extend the playable road graph.
  function lane(...knots) {
    const path = new T.CatmullRomCurve3(knots.map(([x, z]) => vector(x, 0, z)))
    const points = path.getSpacedPoints(Math.ceil(path.getLength() / unit))
    let settlement = 13 + rand() * 38,
      lamp = 10 + rand() * 6
    for (let i = 1; i < points.length; i++) {
      const p = points[i],
        prev = points[i - 1]
      if (water.distance(p.x, p.z) < 3 || touches(campusEdge, p.x, p.z, 90)) continue
      brush(p.x, p.z, 7.5, 75, 9)
      if (i >= settlement) {
        const length = p.distanceTo(prev)
        village(p, (p.x - prev.x) / length, (p.z - prev.z) / length, rand() < 0.23)
        settlement = i + 46 + rand() * 74
      }
      if (i >= lamp) {
        const warm = rand() < 0.83
        const brightness = 0.43 + rand() * 0.95
        location.push(p.x, 4.1, p.z)
        colours.push(brightness, brightness * (warm ? 0.57 : 0.84), brightness * (warm ? 0.24 : 1.27))
        brush(p.x, p.z, 15, 53, 63 + rand() * 65)
        lamp = i + 5 + rand() * 5 + (rand() < 0.17 ? rand() * 27 : 0)
      }
    }
  }
  lane([-901, 1596], [-854, 650], [-1111, -144], [-965, -912], [-1384, -1701])
  lane([-530, 1372], [-471, 555], [-516, -315], [-559, -933], [-118, -1380], [492, -1793])
  lane([862, 1498], [931, 709], [516, 224], [618, -524], [509, -1167], [729, -1973])
  lane([1594, 937], [1321, 486], [1451, -466], [1274, -1150], [1523, -1682])
  lane([-1910, -386], [-1168, -455], [-901, -631], [-539, -642])
  lane([582, -239], [888, -416], [1487, -341], [2028, -684])
  lane([414, -1657], [810, -1432], [1259, -1544], [2066, -1374])
  lane([-1418, 881], [-708, 935], [-187, 1027], [320, 948], [1152, 1216])
  mount(houses, homes(), 'hamlets')
  // Trim after all lanes meet. A late group may otherwise grow through a
  // building placed on a different bank or at a junction.
  const clearTrees = trees.filter(([m]) => {
    const e = m.elements
    return vacant(e[12], e[14], Math.hypot(e[0], e[2]) * 0.58)
  })
  mount(clearTrees, boughs, 'riverGrove')
  return { lights: lanterns(scene, location, colours), vacant }
}

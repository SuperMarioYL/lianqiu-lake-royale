import * as T from 'three'
import { campusEdge } from './districts.js'
import { contains } from './footprints.js'
import { onRoad } from './paths.js'
import { isLake } from './lake.js'
import { finishes } from './surfaces.js'
import { Batch } from './garden-batch.js'
import { dusk } from './daylight.js'
import { countryside } from './hinterland.js'

const n = 1536,
  unit = 4.5,
  extent = n * unit

// Scenic channels continue the five outlets beyond the playable survey.
// Each sample carries a half-width. A shared distance texture keeps both
// banks, the meadow shading and the woodland clear of the same water.
function waterways() {
  const data = new Uint8Array(n * n * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255
    data[i + 1] = 59
    data[i + 2] = 133
  }
  const shore = []
  function channel(...points) {
    const curve = new T.CatmullRomCurve3(points.map(([x, z, r = 8]) => new T.Vector3(x, r, z)))
    for (const { x, y: r, z } of curve.getPoints(Math.ceil(curve.getLength() / unit))) {
      const u = x / unit + n / 2 - 0.5,
        v = z / unit + n / 2 - 0.5
      const reach = (r + 35) / unit
      for (let j = Math.max(0, Math.floor(v - reach)); j < Math.min(n, v + reach); j++) {
        for (let i = Math.max(0, Math.floor(u - reach)); i < Math.min(n, u + reach); i++) {
          const q = (j * n + i) * 4
          const d = unit * Math.sqrt((i - u) ** 2 + (j - v) ** 2) - r
          data[q] = Math.min(data[q], Math.max(0, 128 + d * 3))
        }
      }
      if (Math.abs(x) < 1380 && Math.abs(z + 342) < 1560) shore.push({ x, z, r })
    }
  }
  channel(
    [-1040, 3490, 70],
    [-791, 1043, 32],
    [-607, 600, 51],
    [-595, 283, 47],
    [-704, -176, 41],
    [-636, -572, 29],
    [-744, -982, 36],
    [-630, -1449, 59],
    [-820, -3490, 52],
  )
  channel([-345, 255, 11], [-416, 256, 13], [-495, 272, 14], [-618, 257, 21])
  channel([-98, -1079, 12], [-133, -1113, 14], [-309, -1278, 20], [-539, -1304, 17], [-642, -1341, 21])
  channel([-26, 802, 29], [-26, 850, 27], [-58, 954, 24], [-12, 1190, 40], [-296, 3480, 52])
  channel([357, 346, 11], [437, 346, 11], [614, 383, 14], [783, 361, 22], [3480, 640, 28])
  channel([370, -787, 11], [433, -787, 10], [602, -731, 17], [945, -802, 27], [3480, -746, 35])
  channel([3490, -2088, 42], [753, -1716, 18], [245, -1644, 28], [-50, -1470, 18], [-312, -1277, 15])
  channel(
    [1320, -3475, 34],
    [851, -1675, 22],
    [882, -1119, 24],
    [733, -551, 39],
    [816, -118, 26],
    [778, 371, 15],
    [1047, 3480, 48],
  )
  // Secondary creeks and irrigation cuts break up the more distant fields.
  channel([-1805, 764], [-1313, 655], [-1128, 281], [-1150, -96], [-876, -642], [-697, -816])
  channel([-681, -297], [-925, -201], [-1104, -212], [-1705, -66])
  channel([864, -1166], [1155, -1100], [1284, -854], [1376, -422], [1810, 69])
  channel([726, -560], [1121, -606], [1494, -502], [1832, -605])
  channel([840, 299], [1028, 91], [1402, 143], [1872, 512])
  const map = new T.DataTexture(data, n, n)
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return {
    map,
    unit,
    shore,
    distance(x, z) {
      return (data[4 * (Math.floor(z / unit + n / 2) * n + Math.floor(x / unit + n / 2))] - 128) / 3
    },
  }
}

function alluvium(scene, water) {
  const half = extent / 2
  const shape = new T.Shape([
    new T.Vector2(-half, -half),
    new T.Vector2(-half, half),
    new T.Vector2(half, half),
    new T.Vector2(half, -half),
  ])
  shape.holes.push(new T.Path(campusEdge.map(([x, z]) => new T.Vector2(x, -z))))
  const geometry = new T.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, 0.075, 0)
  // At long oblique distances the 7.5 cm lift is less than one depth
  // unit. A constant bias keeps the flat base from bleeding through without
  // applying the much larger slope-dependent offset at grazing angles.
  const material = new T.MeshLambertMaterial({
    polygonOffset: true,
    polygonOffsetFactor: 0,
    polygonOffsetUnits: -1,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDusk = dusk
    shader.uniforms.uChannels = { value: water.map }
    shader.uniforms.uSward = { value: finishes.grass.albedo }
    shader.vertexShader =
      'varying vec2 soilXZ;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      soilXZ = position.xz;
    `,
      )
    shader.fragmentShader =
      'varying vec2 soilXZ; uniform sampler2D uChannels, uSward; uniform float uDusk;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        vec2 p = soilXZ;
        vec4 district = texture2D(uChannels, p / ${extent.toFixed(1)} + .5);
        float bank = (district.r * 255. - 128.) / 3.;
        float width = max(fwidth(p.x), fwidth(p.y));
        float close = 1. - smoothstep(.27, 1.3, width);
        float far = smoothstep(5., 28., width);
        vec3 turf = texture2D(uSward, p * .107).rgb;
        vec3 fine = texture2D(uSward, p * .0167).rgb;
        vec2 swivel = mat2(.82,.572,-.572,.82) * p;
        vec3 wide = texture2D(uSward, swivel * .00163 + .11*fine.rb).rgb;
        float mottling = .19 * (wide.g - .13) + .09 * (fine.g - .13);
        float crop = clamp(district.g + mottling, 0., 1.);
        vec3 spring = vec3(.044,.127,.053);
        vec3 straw = vec3(.233,.207,.082);
        vec3 field = mix(spring, vec3(.128,.218,.068), smoothstep(.03,.58,crop));
        field = mix(field, straw, smoothstep(.54,.95,crop));
        float cover = mix(district.b,.49,.56*far);
        float grain = dot(turf, vec3(.31,.63,.06));
        field *= (.40 + 1.17*cover) * (.81 + .84*grain + .54*fine.g);
        field *= mix(1.,.88+.39*wide.g,far);
        field = mix(field,vec3(.073,.143,.077),far*.41);
        // At long range a ripple can cross a whole pixel. Filter both the
        // specular detail and the wet edge with the projected pixel size.
        bank += 2.3 * (fine.g - .16);
        float ripple = close*(.012*sin(2.4*p.y+.7*p.x) + .009*sin(.82*p.x-.19*p.y));
        float aa = clamp(.51*width, .52, 6.);
        vec3 stream = mix(vec3(.026,.102,.139),vec3(.088,.193,.183),smoothstep(-32.,-1.,bank));
        stream += vec3(.65,.82,1.) * ripple;
        field = mix(field, vec3(.083,.144,.055), .69*(1.-smoothstep(0.,8.,bank)));
        field = mix(field, vec3(.258,.241,.138), .52*(1.-smoothstep(.0,2.+aa,abs(bank-.72)))*(1.-far));
        float dry = smoothstep(-aa,aa,bank);
        diffuseColor.rgb = mix(stream,field,dry);
        // Diffuse amber light under isolated hamlets and a cool, low sky
        // reflection on the creeks. The scene resolves the final fog colour.
        float lamps = district.a * dry;
        totalEmissiveRadiance += uDusk * (vec3(.148,.068,.022) * lamps +
          vec3(.0027,.0065,.011) * (1.-dry) * (.76 + wide.g));
      `,
      )
  }
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'garden.floodplain'
  mesh.renderOrder = 1
  mesh.receiveShadow = true
  scene.add(mesh)
}

export function floodplain(scene, parts, rand) {
  const water = waterways()
  const { lights, vacant } = countryside(scene, water, parts.boughs)
  alluvium(scene, water)
  const v = (x, y, z) => new T.Vector3(x, y, z)
  const up = v(0, 1, 0)
  const trees = new Batch(parts.boughs.geometry, parts.boughs.material, 'outerCrown', {
    reach: 645,
    panorama: true,
  })
  const trunks = new Batch(new T.CylinderGeometry(0.42, 1, 1, 6, 1, true), parts.bark, 'outerTrunks', {
    reach: 284,
  })
  const hues = [0x577736, 0x557746, 0x5b793d, 0x647e42, 0x83943e, 0x466640, 0x7e993f]
  const haze = new T.Color(0x808b74)
  function copse(cx, cz, count, scale) {
    const hue = new T.Color(hues[Math.floor(rand() * hues.length)])
    const spin = rand() * 6.28,
      stretch = 0.56 + rand() * 0.91
    for (let k = 0; k < count; k++) {
      const r = (5.3 + 3.7 * rand()) * Math.sqrt(k),
        a = k * 2.4 + spin + rand() * 0.5
      const x = cx + r * Math.cos(a),
        z = cz + r * stretch * Math.sin(a)
      if (contains(campusEdge, x, z) || isLake(x, z) || onRoad(x, z, 8) || water.distance(x, z) < 5) continue
      const low = rand() < 0.23
      const h = low ? 1.3 + rand() * 2.1 : (7.5 + rand() * 9) * scale
      const width = low ? h * 1.14 : h * (0.29 + 0.23 * rand())
      const color = hue
        .clone()
        .lerp(haze, 0.17)
        .multiplyScalar(0.69 + rand() * 0.58)
      if (!vacant(x, z, width * 0.85)) continue
      if (!low) {
        const bark = Math.min(0.44, h * 0.022)
        trunks.add(v(x, h * 0.31 + 0.075, z), v(bark, h * 0.64, bark), 0xbca98d)
      }
      for (let j = 0; j < (low ? 1 : 2); j++) {
        const yaw = a + j * 2.7
        const size = j ? width * 0.85 : width
        const p = v(
          x + Math.cos(yaw) * width * 0.22,
          h * (low ? 0.38 : j ? 0.77 : 0.55),
          z + Math.sin(yaw) * width * 0.2,
        )
        trees.add(
          p,
          v(size, h * (low ? 0.68 : 0.46), size * 0.92),
          color.clone().multiplyScalar(j ? 1.24 : 0.83),
          new T.Quaternion().setFromAxisAngle(up, yaw),
        )
      }
      parts.shadow(x, z, width * 2.42, width * 2.2, 0.101)
    }
  }
  // Sample outward from each actual survey segment. Cluster depth and breaks
  // vary independently. Additional groups follow the branching streams.
  for (let i = 0; i < campusEdge.length; i++) {
    const [x, z] = campusEdge[i],
      [a, b] = campusEdge[(i + 1) % campusEdge.length]
    const length = Math.hypot(a - x, b - z),
      dx = (a - x) / length,
      dz = (b - z) / length
    for (let u = rand() * 12; u < length; u += 6 + rand() * 16) {
      const depth = 12 + rand() ** 1.6 * 133
      const cx = x + dx * u - dz * depth,
        cz = z + dz * u + dx * depth
      const size = 0.72 + 0.17 * Math.sin(cx * 0.039 + cz * 0.012) + rand() * 0.41
      copse(cx, cz, 10 + rand() * 28, size)
    }
  }
  for (let i = 0; i < water.shore.length; i += 5 + Math.floor(rand() * 13)) {
    const { x, z, r } = water.shore[i]
    const a = rand() * 6.28,
      d = r + 8 + rand() * 56
    copse(x + Math.cos(a) * d, z + Math.sin(a) * d, 9 + rand() * 18, 0.84 + rand() * 0.51)
  }
  const layers = [trees.mount(scene), trunks.mount(scene)]
  return (p) => {
    lights.visible = dusk.value > 0.01
    for (const show of layers) show(p)
  }
}

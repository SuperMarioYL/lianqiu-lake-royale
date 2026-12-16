import * as T from 'three'
import { cellMaterial, screenMaterial } from './charge-face.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

// The close-up model is built in millimetres. Each group shares its own
// finish and keeps all the bolts, insets and bevels in one draw.
const crystalTip = -436
export const pulseOrigin = Object.freeze([0, 0, crystalTip / 1000])

const pi = Math.PI,
  tau = 2 * pi
const carbon = 0x222832,
  rubber = 0x0c1016,
  ink = 0x131920,
  soot = 0x333c46
const pewter = 0x788895,
  titanium = 0x586371
const ceramic = 0xdedfd6,
  chalk = 0xf4f0e2,
  satin = 0x92a8b0,
  bronze = 0xbe8958,
  vermilion = 0xf26626,
  saffron = 0xffb64d,
  ice = 0x60edff
const axisY = new T.Vector3(0, 1, 0)
const Q = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x, y, z))
const top = Q(-pi / 2, 0, 0)
const vec = (x, y, z) => new T.Vector3(x, y, z)

// All rounded details have the same topology. Welding the unit template
// once avoids expanding every small bevel into 324 separate vertices.
const bevel = mergeVertices(
  new T.BufferGeometry().copy(new RoundedBoxGeometry(1, 1, 1, 1, 0.25).deleteAttribute('uv')),
)

function rounded(w, h, d, radius) {
  const g = bevel.clone()
  // Keep a strip between opposite bevels, even on the thinnest trim.
  const r = Math.min(radius, 0.48 * Math.min(w, h, d))
  const { position: p, normal: n } = g.attributes
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(
      i,
      Math.sign(p.getX(i)) * (w / 2 - r) + n.getX(i) * r,
      Math.sign(p.getY(i)) * (h / 2 - r) + n.getY(i) * r,
      Math.sign(p.getZ(i)) * (d / 2 - r) + n.getZ(i) * r,
    )
  }
  return g
}

class Batch {
  chunks = []
  add(g, color, at, q) {
    if (q) g.applyQuaternion(q)
    if (at) g.translate(...at)
    g.deleteAttribute('uv')
    const n = g.attributes.position.count
    if (!g.index) {
      const index = Uint16Array.from({ length: n }, (_, i) => i)
      g.setIndex(new T.BufferAttribute(index, 1))
    }
    // Preserve dark linear colours and smooth bevels with 16-bit channels.
    const paint = new T.BufferAttribute(new Uint16Array(n * 3), 3, true)
    const c = new T.Color(color)
    for (let i = 0; i < n; i++) paint.setXYZ(i, c.r, c.g, c.b)
    g.setAttribute('color', paint)
    const normals = new T.BufferAttribute(new Int16Array(n * 3), 3, true)
    const src = g.attributes.normal
    for (let i = 0; i < n; i++) normals.setXYZ(i, src.getX(i), src.getY(i), src.getZ(i))
    g.setAttribute('normal', normals)
    this.chunks.push(g)
  }
  block(color, at, w, h, d, radius = 0, rotation) {
    this.add(radius ? rounded(w, h, d, radius) : new T.BoxGeometry(w, h, d), color, at, rotation)
  }
  plate(color, at, footprint, depth, bevel, q) {
    const shape = new T.Shape(footprint.map(([x, y]) => new T.Vector2(x, y)))
    const g = new T.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelSegments: 1,
      bevelSize: bevel,
      bevelThickness: bevel,
    })
    this.add(g, color, at, q)
  }
  cell(at, w, h, d, index, count, rotation) {
    const g = new T.BoxGeometry(w, h, d)
    const threshold = new Float32Array(g.attributes.position.count)
    threshold.fill((index + 0.001) / count)
    g.setAttribute('threshold', new T.BufferAttribute(threshold, 1))
    this.add(g, 0xffffff, at, rotation)
  }
  pin(color, at, radius, h, q, n = 12) {
    this.add(new T.CylinderGeometry(radius, radius, h, n).rotateX(pi / 2), color, at, q)
  }
  tube(color, a, b, r1, r2 = r1, n = 10) {
    const line = b.clone().sub(a)
    const q = new T.Quaternion().setFromUnitVectors(axisY, line.clone().normalize())
    this.add(new T.CylinderGeometry(r2, r1, line.length(), n), color, a.clone().lerp(b, 0.5).toArray(), q)
  }
  route(color, path, radius, n, sides = 5) {
    const curve = new T.CatmullRomCurve3(path.map((p) => vec(...p)))
    this.add(new T.TubeGeometry(curve, n, radius, sides), color)
  }
  geometry() {
    const geom = mergeGeometries(this.chunks)
    this.chunks = []
    return geom
  }
  build(material) {
    return new T.Mesh(this.geometry(), material)
  }
}

// A single small tiling texture stores stipple, brushed striations, scuffs
// and the raised threads of the glove. Mips suppress shimmer when moving.
function finishMap() {
  const n = 512,
    data = new Uint8Array(n * n * 4)
  let state = 71213
  function rand() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  for (let y = 0; y < n; y++) {
    const band = rand()
    for (let x = 0; x < n; x++) {
      const i = (x + y * n) * 4
      data[i] = rand() * 255
      data[i + 1] = 171 * band + 84 * rand()
      const x1 = (x + 2 * Math.floor(y / 4)) % 8
      const y1 = y % 8
      data[i + 3] = 55 + 177 * (y1 < 4 ? Math.sin((x1 * pi) / 8) ** 3 : Math.sin((y1 * pi) / 8) ** 3)
    }
  }
  for (let k = 0; k < 225; k++) {
    const x = rand() * n,
      y = rand() * n,
      angle = rand() * tau
    const length = 6 + rand() ** 3 * 92
    const strength = 45 + rand() * 210
    for (let j = 0; j < length; j++) {
      const a = Math.floor(x + Math.cos(angle) * j) & 511,
        b = Math.floor(y + Math.sin(angle) * j) & 511
      data[(a + b * n) * 4 + 2] = Math.sin((j / length) * pi) * strength
    }
  }
  const map = new T.DataTexture(data, n, n)
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 4
  map.generateMipmaps = map.needsUpdate = true
  return map
}

function finish(map, style, state) {
  const cloth = style === 'cloth',
    machined = style === 'metal'
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: cloth ? 0.81 : machined ? 0.39 : 0.54,
    metalness: cloth ? 0.025 : machined ? 0.84 : 0.32,
  })
  material.customProgramCacheKey = () => 'lq-finish-' + style
  material.onBeforeCompile = (shader) => {
    shader.uniforms.surfaceDetail = { value: map }
    shader.uniforms.gearFlash = state.flash
    shader.uniforms.gearEnergy = state.energy
    shader.uniforms.gearRefill = state.recharge
    const channels = 'varying vec3 panelP,panelN;\n'
    shader.vertexShader =
      channels +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\npanelP = position; panelN = normal;',
      )
    shader.fragmentShader =
      channels +
      'uniform sampler2D surfaceDetail; uniform float gearFlash,gearEnergy,gearRefill;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        vec3 wt = pow(abs(normalize(panelN)),vec3(5.));
        wt /= max(dot(wt,vec3(1.)),.0001);
        vec3 coord = panelP * ${cloth ? '.0063' : '.0038'};
        vec4 surfaceTex = texture2D(surfaceDetail,coord.zy)*wt.x
                        + texture2D(surfaceDetail,coord.zx)*wt.y
                        + texture2D(surfaceDetail,coord.xy)*wt.z;
        float grain = surfaceTex.r-.5;
        float brushing = surfaceTex.g-.5;
        float scuff = surfaceTex.b;
        float thread = surfaceTex.a-.5;
        float curvature = smoothstep(.03,.55,length(fwidth(panelN)));
        float distress = min(.86, scuff * .96 + (.10+.47*surfaceTex.r)*curvature);
        float enamel=smoothstep(.22,.72,min(diffuseColor.r,diffuseColor.g));
        float weave=smoothstep(.15,.75,thread+.5);
        ${
          cloth
            ? `
          diffuseColor.rgb *= .95 + grain*.31 + thread*.86;
          diffuseColor.rgb += vec3(.009,.012,.016)*weave;
          float rib=sin((panelP.x-.29*panelP.z)*.86)*.5+.5;
          diffuseColor.rgb *= .88+rib*.19;
        `
            : `
          diffuseColor.rgb *= .985 + grain*.24 + brushing * ${machined ? '.56' : '.19'};
          vec3 undercoat=mix(vec3(.42,.48,.52),vec3(.115,.132,.146),enamel);
          diffuseColor.rgb=mix(diffuseColor.rgb,undercoat,distress*${machined ? '.54' : '.42'});
        `
        }
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + .19*grain + .13*brushing - .17*distress - enamel*.106, .18, 1.);
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        #include <normal_fragment_maps>
        vec3 dpdx = dFdx(-vViewPosition);
        vec3 dpdy = dFdy(-vViewPosition);
        vec3 uSurf = normalize(dpdx + vec3(1e-8)), vSurf = normalize(dpdy + vec3(1e-8));
        float relief = ${cloth ? 'thread*.32 + grain*.11' : 'brushing*.05 + grain*.052 - scuff*.16'};
        normal = normalize(normal - uSurf*dFdx(relief) - vSurf*dFdy(relief));
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        // Local occlusion along the three casing joints and the recessed dial.
        vec3 pp = panelP;
        float edgeDist=min(abs(pp.z-82.),min(abs(pp.z+36.),abs(pp.z+163.)));
        float casingMask=1.-smoothstep(80.,106.,abs(pp.x));
        float joint=exp(-edgeDist*.22)*casingMask;
        float rim=length(pp.xy-vec2(0.,7.));
        float shadowAtRim = smoothstep(124.,131.,pp.z) * (1.-smoothstep(131.,137.,pp.z))
                          * (1.-smoothstep(40.,52.,rim));
        float contact = 1.-.42*joint-.48*shadowAtRim;
        outgoingLight *= max(.32,contact);
        float lightWell=length(vec3(max(abs(pp.x)-13.,0.), pp.y-70., max(abs(pp.z-20.)-39.,0.)));
        float rimFalloff=length(vec2(rim-31.,pp.z-147.));
        float crystalLight=max(0.,1.-length(pp - vec3(0.,13.,-306.))/151.);
        float spill=.095*exp(-rimFalloff*.18)+.14*exp(-lightWell*.14)
            + crystalLight*(.11+gearFlash*.6);
        vec3 tint=mix(vec3(.015,.68,1.),vec3(1.,.31,.045),step(gearEnergy,.2)*step(gearRefill,0.));
        float rimLight=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.2);
        vec3 edge=vec3(.084,.126,.166)*rimLight*(.41+.59*surfaceTex.g);
        outgoingLight+=edge+tint*spill*(.41+.88*gearEnergy+.9*gearRefill);
        // Warm reflected light in the recessed bronze neck and glove seam.
        float returnLight=abs(pp.z-86.)+.77*abs(abs(pp.x)-63.);
        outgoingLight+=vec3(.14,.045,.009)*exp(-returnLight*.082);
        #include <opaque_fragment>
      `,
        )
  }
  return material
}

function rivet(b, at, face, k = 1) {
  const faceAt = (offset) =>
    vec(0, 0, offset * k)
      .applyQuaternion(face)
      .add(vec(...at))
      .toArray()
  b.armour.pin(rubber, faceAt(0.19), 4.1 * k, 0.62 * k, face)
  b.metal.pin(pewter, faceAt(0.64), 3.04 * k, 0.54 * k, face)
  b.armour.pin(ink, faceAt(0.965), 1.41 * k, 0.23 * k, face, 6)
}

function housing(b) {
  const { armour: a, metal: m, light: l } = b
  // Three separate shells with inset graphite gaskets and exposed alloy rims.
  a.block(ink, [0, -7, -49], 112, 107, 353, 9)
  a.block(carbon, [0, -64, 49], 83, 53, 154, 12, Q(-0.24, 0, 0))
  a.block(soot, [0, -68, 109], 73, 41, 77, 6, Q(-0.24, 0, 0))
  a.block(ink, [0, -74, 140], 71, 26, 26, 4)
  m.block(titanium, [0, -68, 151], 64, 6, 6, 1.5)
  for (let i = -3; i <= 3; i++) a.block(i === 0 ? vermilion : rubber, [i * 7, -68, 154.1], 3, 4, 1.8)
  a.block(rubber, [0, -78, 153], 62, 7, 2, 0.9)
  a.block(0x4a5865, [0, -2, 20], 132, 118, 101, 10)
  a.block(carbon, [0, -1, -99], 122, 113, 113, 7)
  a.block(0x303b45, [0, 0, -194], 112, 102, 53, 6)
  for (const [z, w, h] of [
    [82, 125, 115],
    [-36, 120, 110],
    [-163, 109, 100],
  ]) {
    a.block(rubber, [0, -2, z], w, h, 20, 6)
    m.block(titanium, [0, -2, z + 4], w + 3, h + 3, 3.5, 4)
    a.block(ink, [0, -2, z - 4], w + 4, h + 4, 4, 5)
    l.block(z === 82 ? 0xff7027 : 0x30dafa, [0, -2, z - 0.8], w + 1, h + 1, 2.6, 4)
  }

  // The soft inserts sit under the two palm contacts of the runner rig.
  for (const [x, z] of [
    [-64, -144],
    [65, 84],
  ]) {
    const tilt = Q(0, 0, Math.sign(x) * 0.31)
    a.block(rubber, [x, -48, z], 34, 33, 82, 9, tilt)
    a.block(soot, [x, -55, z], 30, 25, 71, 8, tilt)
    for (const dz of [-26, -13, 0, 13, 26]) a.block(ink, [x, -64, z + dz], 24, 9, 5, 1.8, tilt)
  }
  // Seen from above, these swept-in shoulder pieces leave a dark recessed
  // centre channel. All sweeps terminate against the gaskets.
  for (const s of [-1, 1]) {
    const side = Q(0, (s * pi) / 2, 0)
    const cheek = [
      [-57, -21],
      [-45, -35],
      [39, -35],
      [49, -25],
      [49, 17],
      [31, 34],
      [-39, 34],
      [-57, 16],
    ]
    a.plate(ink, [62 * s, 7, 16], cheek, 6, 1.6, side)
    a.plate(ceramic, [67 * s, 7, 16], cheek, 3, 0.95, side)
    a.block(rubber, [71 * s, 4, 13], 2, 42, 76, 0.75)
    a.block(carbon, [72 * s, 3, 13], 2.4, 38, 70, 0.65)
    a.block(vermilion, [73 * s, 29, 2], 1.9, 3.4, 33)
    for (const dz of [-25, 55]) rivet(b, [71 * s, -13, dz], side, 0.88)

    const crown = [
      [-15, -50],
      [7, -50],
      [16, -40],
      [16, 34],
      [4, 47],
      [-14, 47],
    ]
    a.plate(rubber, [s * 43, 51, 19], crown, 9, 1.8, top)
    a.plate(chalk, [s * 43, 59, 19], crown, 4, 0.95, top)
    for (let j = 0; j < 5; j++) {
      const z = j * 10 - 14
      const tilt = Q(0, -0.34 * s, 0)
      a.block(ink, [s * 43, 64, z], 22, 1.5, 5.4, 0.6, tilt)
      m.block(titanium, [s * 43, 64.9, z + 0.94], 20, 1.5, 1.7, 0.46, tilt)
    }
    rivet(b, [s * 43, 64, 54], top)
    a.block(titanium, [s * 61, 42, 19], 15, 18, 83, 3, Q(0, 0, -0.72 * s))
    a.block(vermilion, [s * 65, 45, 19], 9, 12, 75, 2, Q(0, 0, -0.72 * s))
    m.block(titanium, [s * 63, 35, -96], 12, 18, 112, 3)
    a.block(ceramic, [s * 64, 44, -100], 11, 11, 99, 2)
    a.block(carbon, [s * 60, 6, -97], 14, 51, 113, 4)
    m.block(titanium, [s * 67, 17, -103], 2.3, 18, 83, 0.8)
    for (let i = 0; i < 7; i++) a.block(ink, [s * 68, 17, -133 + i * 10], 3, 13, 6, 1, Q(0.46, 0, 0))
    for (const z of [-147, -50]) rivet(b, [s * 67, 9, z], side, 0.89)
    a.block(0xc9ced0, [s * 49, 48, -101], 22, 25, 109, 4, Q(0, 0, -s * 0.58))
    m.block(pewter, [s * 51, 57, -101], 7, 8, 94, 2)
    // Separate ivory cheek and dark ceramic rail. The hinge end stays
    // square while the front narrows into the exposed energy cage.
    const cheekRail = [
      [-156, 29],
      [-128, 42],
      [-70, 42],
      [-48, 27],
      [-47, 16],
      [-63, 23],
      [-145, 23],
    ]
    a.plate(
      ceramic,
      [67 * s, 0, 0],
      cheekRail.map(([z, y]) => [-s * z, y]),
      4,
      0.9,
      side,
    )
    m.block(bronze, [72 * s, 32, -75], 2, 12, 4, 0, Q(0.52, 0, 0))
    for (const z of [-120, -100, -80]) a.block(ink, [72 * s, 32, z], 2, 11, 5, 0, Q(0.52, 0, 0))
    a.block(carbon, [73 * s, 15, -143], 4, 28, 43, 1.8)
    a.block(ink, [75 * s, 15, -143], 3, 18, 33, 1)
    l.block(ice, [77 * s, 15, -143], 2, 6, 19)
    for (const z of [-157, -129]) rivet(b, [77 * s, 15, z], side, 0.65)
    m.block(titanium, [64 * s, 47, -194], 12, 12, 71, 2)
    a.block(chalk, [65 * s, 52, -198], 11, 6, 54, 1)
    a.block(vermilion, [65 * s, 51, -174], 13, 8, 8, 1)
    a.block(carbon, [s * 19, 74, 17], 8, 13, 96, 2)
    m.block(bronze, [s * 19, 80, 17], 4, 3, 93)
    l.block(ice, [s * 23.5, 73, 10], 1.45, 3, 58)
    for (const z of [-26, 57]) m.block(satin, [s * 22, 73, z], 9, 11, 8, 1.4)
  }
  // Recessed banks of radiating fins, separated by a luminous central strip.
  a.block(rubber, [0, 53, -102], 73, 19, 110, 4)
  for (let j = 0; j < 10; j++) {
    const z = -145 + j * 9
    m.block(j % 3 === 0 ? pewter : titanium, [0, 59, z], 64, 14, 4.8, 1.2, Q(0.39, 0, 0))
  }
  a.block(ink, [0, 66, -102], 23, 9, 105, 2)
  l.block(ice, [0, 70, -103], 5, 3, 89)
  for (let i = 0; i < 4; i++) a.block(carbon, [0, 72, -134 + i * 21], 15, 2, 3)
  a.block(ink, [0, 58, 18], 51, 19, 100, 3)
  a.block(0x152634, [0, 66, 18], 42, 7, 93, 2)
  a.block(ink, [0, 71, 19.5], 34, 4.6, 87, 1.3)
  for (let i = 0; i < 12; i++) {
    b.signal.cell([0, 74, -19 + 7 * i], 29, 1.65, 4.3, i, 12)
  }
}

function crystal(b) {
  const { armour: a, metal: m, light: l } = b
  // The two floating points and magnetic loops give the device an open silhouette.
  a.pin(rubber, [0, 0, -226], 47, 14, null, 32)
  m.pin(pewter, [0, 0, -235], 42, 5, null, 32)
  // Faceted core with a narrow luminous spine. Independent interfaces
  // rotate around the core, leaving the centre of its tip stationary.
  a.add(new T.OctahedronGeometry(1).scale(28, 40, 97), 0x116c7c, [0, 15, -323])
  l.add(new T.OctahedronGeometry(1).scale(17, 36, 105), ice, [0, 21, -323])
  // A faceted floating jewel and broken copper orbit are visible when
  // viewing the runner from the front. The jewel tip is the light anchor.
  a.add(new T.IcosahedronGeometry(1).scale(23, 20, 27), 0x008694, [0, 4, -405])
  l.add(new T.OctahedronGeometry(1).scale(14, 13, 20), 0xc8fcff, [0, 0, crystalTip + 20])
  for (const angle of [-0.65, pi - 0.65]) {
    const tilt = Q(0.18, -0.29, angle)
    m.add(new T.TorusGeometry(26, 2.7, 6, 16, pi * 0.72), bronze, [0, 5, -404], tilt)
    l.add(new T.TorusGeometry(23.4, 1.35, 5, 16, pi * 0.72), ice, [0, 5, -404], tilt)
  }
  for (const s of [-1, 1]) {
    a.block(rubber, [s * 35, 45, -286], 10, 24, 100, 1.7, Q(0.11, 0, -s * 0.15))
    m.block(satin, [s * 34, 58, -283], 9, 11, 109, 2, Q(0.11, 0, -s * 0.15))
    l.block(ice, [s * 32, 62, -285], 5, 6, 99, 1.3, Q(0.11, 0, -s * 0.15))
    a.block(vermilion, [s * 36, 62, -245], 10, 7, 18, 1.7, Q(0.11, 0, -s * 0.15))
    for (const z of [-324, -279]) rivet(b, [s * 34, 62 + (z + 283) * -0.11, z], top, 0.72)
  }
  for (let i = 0; i < 3; i++) {
    const z = -254 - i * 39
    const tilt = Q(0, (i - 1) * 0.12, 0)
    m.add(new T.TorusGeometry(39 - i * 3, 3.7, 6, 32), titanium, [0, 6, z], tilt)
    l.add(new T.TorusGeometry(36 - i * 3, 1.3, 5, 32), ice, [0, 6, z], tilt)
  }
  for (const s of [-1, 1]) {
    const face = Q(0, (s * pi) / 2, 0)
    const fin = [
      [-416, 47],
      [-384, 64],
      [-273, 43],
      [-214, 30],
      [-197, -26],
      [-236, -44],
      [-351, -20],
    ].map(([z, y]) => [-s * z, y])
    a.plate(0x333e47, [34 * s, 0, 0], fin, 19, 2.4, face)
    a.plate(
      chalk,
      [52 * s, 0, 0],
      [
        [-405, 47],
        [-382, 58],
        [-294, 40],
        [-315, 29],
        [-379, 23],
      ].map(([z, y]) => [-s * z, y]),
      3,
      1.3,
      face,
    )
    // The outer cheek is exposed in a side or three-quarter view.
    const panel = [
      [-355, 13],
      [-302, 22],
      [-276, 18],
      [-291, -18],
      [-318, -18],
      [-352, -8],
    ].map(([z, y]) => [-s * z, y])
    a.plate(ink, [55 * s, 0, 0], panel, 1.4, 1, face)
    m.block(pewter, [57 * s, 9, -324], 2, 3, 53, 0.8, Q(0.15, 0, 0))
    for (let i = 0; i < 4; i++) {
      const z = -342 + i * 10
      a.block(titanium, [s * 57, -3, z], 3, 12, 6, 0.8, Q(0.29, 0, 0))
      l.block(i === 3 ? saffron : ice, [s * 59, -1, z], 1.2, 7, 2.5, 0, Q(0.29, 0, 0))
    }
    a.block(vermilion, [56 * s, 2, -252], 5, 53, 27, 1.7, Q(-0.32, 0, 0))
    a.block(rubber, [59 * s, 2, -252], 2, 44, 9, 0.8, Q(-0.32, 0, 0))
    m.block(bronze, [60 * s, 2, -252], 2, 37, 5, 0.8, Q(-0.32, 0, 0))
    for (const z of [-228, -295]) rivet(b, [55.5 * s, 7, z], face)
    l.block(ice, [43 * s, 51.9, -348], 6, 3, 102, 0, Q(0.18, 0, 0))
    m.block(bronze, [43 * s, 60, -385], 11, 3, 20, 0, Q(0.18, 0, 0))
    for (let j = 0; j < 3; j++) a.block(ink, [56 * s, 33 + j * 3, -355 - j * 11], 3, 20, 4, 0, Q(-0.43, 0, 0))
  }
}

function serial() {
  if (typeof document === 'undefined') return
  const canvas = document.createElement('canvas')
  canvas.width = 384
  canvas.height = 190
  const ctx = canvas.getContext('2d')
  ctx.scale(0.384, 0.384)
  paintSerial(ctx)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  const m = new T.MeshStandardMaterial({
    map,
    transparent: true,
    depthWrite: false,
    roughness: 0.57,
    metalness: 0.3,
  })
  const faces = [-1, 1].map((side) =>
    new T.PlaneGeometry(63, 31).rotateY((side * pi) / 2).translate(side * 73.35, 3, 13),
  )
  return new T.Mesh(mergeGeometries(faces), m)
}

function paintSerial(c) {
  c.fillStyle = '#d1dcd8'
  c.font = '900 170px sans-serif'
  c.fillText('LQ / 07', 30, 199)
  c.fillStyle = '#ed7223'
  c.fillRect(35, 242, 922, 20)
  c.fillStyle = '#dde0dd'
  c.font = 'bold 72px monospace'
  c.fillText('FLUX  •  MK.VI', 22, 373)
  for (let j = 0; j < 24; j++) c.fillRect(676 + j * 12, 307, 3 + ((j * 11) % 7), 70)
}

function bezel(b) {
  const { armour: a, metal: m, light: l } = b
  const outline = [
    [-76, -37],
    [-62, -57],
    [61, -57],
    [76, -37],
    [76, 27],
    [55, 55],
    [34, 66],
    [-32, 66],
    [-55, 55],
    [-76, 27],
  ]
  const section = (s) => outline.map(([x, y]) => [s * x, s * y])
  a.plate(ink, [0, 0, 83], section(0.965), 24, 3)
  m.plate(titanium, [0, 0, 106], section(0.996), 8, 1)
  a.plate(vermilion, [0, 0, 114], section(0.995), 3, 1.1)
  a.plate(0x566470, [0, 0, 118], outline, 8, 2)
  a.plate(rubber, [0, 0, 127], section(0.913), 3, 1)
  a.plate(0x333c46, [0, 0, 131], section(0.872), 2, 1)
  a.block(ink, [0, 55, 104], 48, 26, 34, 6)
  m.block(0x606c72, [0, 64, 105], 42, 13, 25, 3)
  for (let j = 0; j < 4; j++) a.block(ink, [0, 70, 97 + 5 * j], 30, 2, 3, 0.6)

  for (const s of [-1, 1]) {
    const face = Q(0, (s * pi) / 2, 0)
    a.block(0xb9c4c3, [s * 73, 0, 97], 12, 48, 27, 3)
    a.block(carbon, [s * 79, 2, 98], 3, 31, 17, 1)
    rivet(b, [s * 80.3, 0, 98], face)
    const corner = (points) => points.map(([x, y]) => [s * x, y])
    const sideWing = corner([
      [44, -19],
      [34, -34],
      [38, -44],
      [55, -44],
      [70, -29],
      [70, 20],
      [52, 44],
      [38, 44],
      [43, 32],
      [47, 21],
    ])
    a.plate(rubber, [0, 0, 133.5], sideWing, 1, 1.4)
    a.plate(s === 1 ? ceramic : chalk, [0, 0, 135.5], sideWing, 2, 0.64)
    a.plate(
      vermilion,
      [0, 0, 135],
      corner([
        [24, -39],
        [32, -33],
        [44, -46],
        [29, -46],
      ]),
      3,
      0.85,
    )
    for (const y of [-34, 31]) rivet(b, [s * 52, y, 138.2], Q(0, 0, 0), 1.26)
    a.block(ink, [s * 56, 0, 138.1], 16, 49, 3, 1.2)
    m.block(bronze, [s * 64, 0, 139.3], 1, 41, 1)
    a.block(ink, [s * 29, 48, 134], 17, 10, 3, 0.8)
    for (let i = 0; i < 6; i++) {
      const y = -21 + 8 * i
      a.block(rubber, [s * 56, y, 139], 13, 6, 2)
      m.block(pewter, [s * 56, y + 1.7, 140], 11, 1, 2)
      b.signal.cell([s * 56, y - 0.55, 140.78], 9.8, 2.63, 1.1, i, 6)
    }
    l.block(s === 1 ? saffron : ice, [s * 29, 48, 135.75], 10, 1.6, 1)
  }

  // The optical readout is seated inside a knurled alloy bezel. Fine ticks
  // and moving light use analytic antialiasing, not a segmented circle mesh.
  a.pin(rubber, [0, 7, 134], 45, 7, null, 72)
  m.pin(0x8d989f, [0, 7, 138], 42, 5, null, 72)
  a.pin(ink, [0, 7, 143], 40, 6, null, 72)
  for (const s of [-1, 1]) {
    a.block(rubber, [s * 48, -44, 133.1], 13, 3, 2)
    m.block(satin, [s * 62, -34, 136.5], 3, 10, 2, 0.6, Q(0, 0, -s * 0.7))
  }
  for (let i = 0; i < 68; i++) {
    const t = (tau * i) / 68
    m.block(
      i % 17 === 0 ? vermilion : titanium,
      [40 * Math.cos(t), 7 + 40 * Math.sin(t), 142],
      2.2,
      2,
      4,
      0,
      Q(0, 0, t),
    )
  }
  m.add(new T.TorusGeometry(37, 2, 7, 80), bronze, [0, 7, 146])
  a.add(new T.TorusGeometry(34.7, 1.66, 6, 72), rubber, [0, 7, 146])
}

// Cross-sections run from the fingertips to the wrist along +Z.
// A consistently oriented, softly squared edge models a padded glove.
function palm(rows) {
  const n = 18,
    xyz = [],
    indices = []
  const power = (x) => Math.sign(x) * Math.abs(x) ** 0.79
  for (const [z, x, y, w, h] of rows) {
    for (let i = 0; i < n; i++) {
      const t = (tau * i) / n
      const dx = w * power(Math.cos(t))
      xyz.push(x + dx, y + h * power(Math.sin(t)) + 0.11 * dx, z)
    }
  }
  const last = n * (rows.length - 1)
  for (let i = 0; i < last; i++) {
    const j = i % n === n - 1 ? i + 1 - n : i + 1
    indices.push(i, j, i + n, j, j + n, i + n)
  }
  for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, last, last + i, last + i + 1)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

function glovePatch(b, center, tilt, scale = 1) {
  const at = (x, y, z) => vec(x, y, z).multiplyScalar(scale).applyQuaternion(tilt).add(center).toArray()
  b.cloth.block(ink, at(0, 0, 0), 29 * scale, 5 * scale, 40 * scale, 2.3 * scale, tilt)
  b.armour.block(0x55636b, at(0, 2, 0), 27 * scale, 7 * scale, 37 * scale, 3.2 * scale, tilt)
  for (let i = -1; i <= 1; i++)
    b.armour.block(
      i === -1 ? vermilion : carbon,
      at(0, 5.5, i * 8),
      19 * scale,
      2.2 * scale,
      3.45 * scale,
      1 * scale,
      tilt,
    )
}

function supportArm(b, cloth) {
  const { cloth: c, armour: a, metal: m } = b
  const elbow = vec(-482, -224, 210)
  const wrist = vec(-127, -77, -96)
  const axis = wrist.clone().sub(elbow).normalize()
  const up = vec(0.04, 0.87, 0.53)
  up.addScaledVector(axis, -up.dot(axis)).normalize()
  const cross = vec().crossVectors(up, axis)
  const align = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(axis, cross, up))
  function point(t, u = 0, v = 0) {
    return elbow.clone().lerp(wrist, t).addScaledVector(cross, u).addScaledVector(up, v)
  }
  c.tube(soot, elbow, wrist, 83, 47, 28)
  c.tube(ink, point(0.53), point(0.84), 71, 61, 26)
  c.tube(0x283540, point(0.12), point(0.57), 87, 72, 26)
  c.tube(rubber, point(0.49), point(0.522), 78, 77, 26)
  c.tube(0xc6541c, point(0.522), point(0.565), 77, 75, 26)
  m.tube(titanium, point(0.565), point(0.575), 74, 73, 26)
  for (let j = 0; j < 10; j++) {
    const t = 0.805 + 0.015 * j
    c.tube(j === 2 ? 0xbc551e : carbon, point(t), point(t + 0.012), 63 - j * 1.05, 62 - j * 1.05, 20)
  }
  // Piped seams and short stitches are raised geometry along the sleeve.
  for (const side of [-1, 1]) {
    const seam = (t, w = 0) => {
      const angle = 0.65 * side + w,
        r = 91 - 33 * t
      return point(t, r * Math.sin(angle), r * Math.cos(angle))
    }
    c.tube(rubber, seam(0.18), seam(0.49), 3.1, 2.7)
    for (let j = 0; j < 16; j++) {
      const t = 0.18 + j * 0.019
      c.tube(0xaf9879, seam(t, 0.055), seam(t + 0.011, 0.055), 0.85, 0.85, 4)
    }
  }
  for (const side of [-1, 1]) {
    const guard = (x, y, z) => point(x, side * y, z).toArray()
    const dir = align.clone().multiply(Q(-side * 0.66, 0, 0))
    a.block(ink, guard(0.691, 49, 48), 115, 26, 12, 4, dir)
    a.block(side === -1 ? titanium : 0x485962, guard(0.691, 51, 51), 108, 22, 11, 3.2, dir)
    for (let i = 0; i < 5; i++) {
      const t = 0.602 + i * 0.043
      a.block(i === 4 ? vermilion : rubber, guard(t, 55, 55), 7, 14, 2.5, 0.5, dir)
    }
    c.route(0x927963, [guard(0.175, 46, 72), guard(0.325, 44, 66), guard(0.49, 40, 62)], 0.9, 12)
  }
  const band = point(0.718, 0, 66)
  const pad = (x, y, z) => vec(x, y, z).applyQuaternion(align).add(band).toArray()
  a.block(rubber, pad(0, 0, -6), 90, 81, 23, 6, align)
  m.block(titanium, pad(0, 0, 6), 81, 72, 9, 4, align)
  a.block(ink, pad(0, 0, 10), 75, 66, 7, 3, align)
  a.block(rubber, pad(2, 0, 13), 66, 57, 3, 1, align)
  a.block(vermilion, pad(-34, 0, 12), 3, 34, 5, 1.3, align)
  m.block(bronze, pad(36, 0, 11), 2.5, 49, 3, 1, align)
  for (const side of [-1, 1]) {
    m.block(titanium, pad(0, side * 33, 13), 51, 4, 4, 1.1, align)
    for (let i = 0; i < 4; i++) a.block(ink, pad(-13 + i * 9, side * 33, 15.3), 5, 3, 1.3, 0, align)
  }
  for (const x of [-34, 34]) for (const y of [-29, 29]) rivet(b, pad(x, y, 13.5), align, 0.64)
  const display = new T.Mesh(new T.PlaneGeometry(58, 48), screenMaterial(b.state, true))
  display.position.set(...pad(2, 0, 14.65))
  display.quaternion.copy(align)
  b.root.add(display)

  // Tapered dorsal panels and short gussets keep the wrist articulated.
  c.tube(0x2e3a47, wrist, vec(-119, -57, -126), 50, 38, 21)
  c.add(
    palm([
      [-211, -102, -54, 16, 16],
      [-198, -103, -59, 27, 28],
      [-176, -103, -63, 32, 33],
      [-138, -104, -66, 37, 35],
      [-121, -109, -69, 40, 40],
      [-90, -122, -74, 39, 38],
      [-78, -125, -76, 32, 31],
    ]),
    0x242d39,
  )
  c.tube(ink, vec(-127, -60, -118), vec(-114, -22, -143), 26, 21, 15)
  c.tube(0x374655, vec(-114, -22, -143), vec(-96, 10, -171), 21, 17, 14)
  // Pivot the padded tip around its knuckle. Keep its unposed coordinates
  // in the same space as the rest of the glove for the material projection.
  const thumb = new T.Group()
  thumb.name = '左拇指 · 触点'
  thumb.position.set(-96, 10, -171)
  const tip = new Batch()
  tip.tube(ink, thumb.position, vec(-66, 17, -197), 17, 13.4, 14)
  tip.add(new T.SphereGeometry(14, 14, 10), 0x323b41, [-66, 17, -197])
  const thumbPad = tip.build(cloth)
  thumbPad.position.copy(thumb.position).negate()
  thumb.add(thumbPad)
  b.root.add(thumb)
  c.add(new T.SphereGeometry(17, 14, 9), ink, thumb.position.toArray())
  glovePatch(b, vec(-108, 18, -173), Q(0.28, -0.55, 0.57), 0.9)
  glovePatch(b, vec(-138, -29, -119), Q(0.49, -0.25, 0.75), 1.12)
  c.route(
    0xc2a585,
    [
      [-144, -54, -98],
      [-148, -39, -112],
      [-140, -27, -134],
      [-128, -10, -156],
      [-117, 8, -166],
      [-99, 25, -187],
    ],
    1.05,
    16,
  )
  c.route(
    0x151a24,
    [
      [-131, -48, -104],
      [-126, -22, -122],
      [-112, -18, -138],
      [-108, -9, -148],
    ],
    3.5,
    10,
  )
  for (let i = 0; i < 4; i++) {
    const z = -196 + 23 * i,
      w = 12.4 - 0.62 * i,
      bend = i * 2
    c.route(
      i % 2 ? 0x27313a : 0x1b2128,
      [
        [-119, -49, z + 7],
        [-111, -67, z],
        [-74, -83 - bend, z - 1],
        [-39, -79 - bend, z - 3],
        [-22 - bend, -63, z],
      ],
      w,
      9,
      9,
    )
    a.block(0x4a5561, [-130, -48 - i * 3, z + 7], 12, 33, 19, 4, Q(0.15, -0.29, -0.39))
    a.block(ink, [-135, -48 - i * 3, z + 7], 5, 18, 15, 2, Q(0.15, -0.29, -0.39))
    c.tube(0x635e52, vec(-130, -48 - i * 3, z - 4), vec(-137, -39 - i * 3, z - 3), 0.8, 0.8, 4)
    m.block(i === 0 ? bronze : pewter, [-136, -39 - i * 3, z + 6], 4, 3, 12, 0.75)
  }
  return thumb
}

function rightGlove(b) {
  const { cloth: c, armour: a, metal: m } = b
  const hand = vec(132, -80, 67),
    elbow = vec(269, -227, 315)
  const sleeve = (t) => hand.clone().lerp(elbow, t)
  c.tube(0x343b45, hand, elbow, 54, 85, 26)
  c.tube(ink, sleeve(0.045), sleeve(0.39), 59, 71, 26)
  c.tube(vermilion, sleeve(0.21), sleeve(0.257), 66, 68, 26)
  m.tube(titanium, sleeve(0.35), sleeve(0.38), 71, 72, 26)
  c.tube(carbon, hand, vec(75, -51, 55), 47, 51, 20)
  c.add(new T.SphereGeometry(1, 15, 9).scale(29, 40, 50), 0x28323d, [103, -43, 75])
  c.tube(ink, vec(107, -50, 82), vec(93, -18, 69), 22, 16)
  c.tube(0x33404a, vec(93, -18, 69), vec(88, -12, 40), 16, 14)
  c.add(new T.SphereGeometry(15, 12, 8), carbon, [94, -18, 69])
  c.add(new T.SphereGeometry(14, 14, 9), ink, [88, -12, 40])
  for (let i = 0; i < 4; i++) {
    const z = 58 + i * 13
    c.tube(0x303b46, vec(115, -42 - i * 9, z), vec(52, -67, z - 8), 13, 14)
    glovePatch(b, vec(123 + i * 4, -33 - i * 9, z + 8), Q(-0.61, -0.2, -0.41), 0.71)
  }
  // Three soft pads follow the curve of the glove, with a recessed
  // seam running from the heel of the palm to the thumb joint.
  for (let i = 0; i < 3; i++) {
    const pad = Q(0.19 - i * 0.24, -0.37, 0.35)
    c.block(i === 1 ? 0x303a44 : carbon, [98 - i * 6, -26 - i * 16, 110 + i * 3], 33, 17, 17, 6, pad)
    a.block(i === 0 ? 0x51606d : 0x404d58, [95 - i * 6, -26 - i * 16, 116 + i * 3], 25, 11, 7, 3, pad)
    a.block(i === 0 ? 0xd0602a : ink, [94 - i * 6, -26 - i * 16, 119 + i * 3], 18, 2.3, 3, 0.85, pad)
  }
  c.route(
    0x252d37,
    [
      [118, -47, 98],
      [85, -72, 106],
      [52, -75, 107],
      [22, -72, 94],
    ],
    16,
    11,
    9,
  )
  c.route(
    ink,
    [
      [126, -52, 100],
      [92, -81, 107],
      [54, -86, 112],
      [21, -81, 105],
    ],
    12,
    11,
    9,
  )
  c.route(
    0xb5aa98,
    [
      [113, -29, 114],
      [116, -44, 115],
      [109, -63, 118],
      [90, -77, 120],
      [65, -83, 122],
    ],
    1.12,
    15,
  )
  const side = Q(0.16, 0.18, 0.04)
  a.block(rubber, [156, -59, 132], 69, 21, 73, 9, side)
  m.block(pewter, [156, -54, 132], 68, 17, 66, 8, side)
  a.block(soot, [157, -48, 132], 63, 16, 58, 7, side)
  for (let i = 0; i < 5; i++) {
    const p = vec(0, 9, 8 * i - 16)
      .applyQuaternion(side)
      .add(vec(157, -48, 132))
      .toArray()
    a.block(i === 0 ? vermilion : ink, p, 43, 2.3, 5.8, 0.9, side)
  }
  for (const x of [-23, 23]) {
    const p = vec(x, 9, 0)
      .applyQuaternion(side)
      .add(vec(157, -48, 132))
      .toArray()
    m.block(bronze, p, 1.4, 2.4, 44, 0.5, side)
  }
  c.route(
    0xdebfa2,
    [
      [126, -49, 108],
      [147, -47, 135],
      [177, -70, 172],
      [210, -100, 201],
    ],
    1.2,
    14,
  )
}

function ionLens(b) {
  const core = new Batch()
  const ring = (radius, thickness, start, hue) =>
    core.add(new T.TorusGeometry(radius, thickness, 6, 24, pi * 0.76).rotateZ(start), hue)
  for (const a of [0, pi]) {
    ring(25, 2.3, a, 0xe5b376)
    ring(21, 1.5, a, ice)
  }
  for (const side of [-1, 1]) {
    core.add(new T.OctahedronGeometry(5), saffron, [side * 24, 0, 0])
    b.metal.block(titanium, [29 * side, 48, -303], 8, 28, 13, 2, Q(0, 0, side * 0.26))
  }
  core.add(new T.OctahedronGeometry(1).scale(15, 18, 32), 0xb0fcff)
  return core.geometry()
}

// Build the rigid parts only once. Both cameras and every runner share
// their buffers and surface textures, including the illuminated dial.
function projectorParts() {
  const b = { armour: new Batch(), metal: new Batch(), light: new Batch(), signal: new Batch() }
  housing(b)
  crystal(b)
  bezel(b)
  const lens = ionLens(b)
  return {
    lens,
    body: b.armour.geometry(),
    trim: b.metal.geometry(),
    dial: new T.CircleGeometry(34.4, 84),
    leds: b.signal.geometry(),
    light: b.light.build(new T.MeshBasicMaterial({ vertexColors: true })),
    serial: serial(),
    map: finishMap(),
  }
}

function addHands(group, state, cloth, armour, metal) {
  const arm = new T.Group()
  arm.name = '左手 · 感应腕带'
  const hand = { root: arm, state, cloth: new Batch(), armour: new Batch(), metal: new Batch() }
  const thumb = supportArm(hand, cloth)
  arm.add(hand.cloth.build(cloth), hand.armour.build(armour), hand.metal.build(metal))
  const right = { cloth: new Batch(), armour: new Batch(), metal: new Batch() }
  rightGlove(right)
  group.add(arm, right.cloth.build(cloth), right.armour.build(armour), right.metal.build(metal))
  return (reach, tap, flash) => {
    // Reach the sensor, press, then slide back. Absolute transforms avoid
    // drift if the player switches views in the middle of a refill.
    arm.position.set(-20 * reach + 2 * tap, -8 * reach + 5 * tap, 54 * reach)
    arm.rotation.set(0.073 * reach, 0.022 * reach, 0.037 * reach - 0.025 * tap)
    thumb.rotation.set(
      -0.12 * reach - 0.28 * tap + 0.04 * flash,
      0.145 * reach - 0.105 * tap,
      0.074 * reach - 0.052 * tap,
    )
  }
}

let parts

export function createProjector(withHands = false) {
  parts ??= projectorParts()
  // Uniforms, glow intensity and rotation are specific to this player.
  const state = { clock: { value: 0 }, energy: { value: 1 }, flash: { value: 0 }, recharge: { value: 0 } }
  const root = new T.Group()
  root.name = '极光 · 07'
  root.scale.setScalar(0.001)
  const armour = finish(parts.map, 'armour', state)
  const metal = finish(parts.map, 'metal', state)
  const lens = new T.Mesh(
    parts.lens,
    new T.MeshStandardMaterial({
      roughness: 0.2,
      metalness: 0.32,
      vertexColors: true,
      emissive: 0x095667,
    }),
  )
  lens.position.set(0, 56, -301)
  lens.name = '极光 · 光晶'
  const dial = new T.Mesh(parts.dial, screenMaterial(state))
  dial.position.set(0, 7, 146.8)
  root.add(
    new T.Mesh(parts.body, armour),
    new T.Mesh(parts.trim, metal),
    parts.light.clone(),
    new T.Mesh(parts.leds, cellMaterial(state)),
    lens,
    dial,
  )
  if (parts.serial) root.add(parts.serial.clone())
  const moveHands = withHands && addHands(root, state, finish(parts.map, 'cloth', state), armour, metal)
  for (const part of root.children) {
    if (part.material?.isMeshStandardMaterial) part.receiveShadow = !withHands
  }
  function update(time, flash, recharge = 0, charge = 1) {
    state.clock.value = time
    state.flash.value = flash
    state.energy.value = T.MathUtils.clamp(charge, 0, 1)
    const t = (state.recharge.value = T.MathUtils.clamp(recharge, 0, 1))
    const { smoothstep } = T.MathUtils
    const tap = smoothstep(t, 0.25, 0.41) * (1 - smoothstep(t, 0.54, 0.73))
    if (moveHands) {
      const reach = smoothstep(t, 0.04, 0.31) * (1 - smoothstep(t, 0.72, 0.985))
      moveHands(reach, tap, flash)
    }
    lens.rotation.z = time * 0.48 + tau * 2 * t
    lens.rotation.y = Math.sin(time * 1.71) * 0.32
    lens.position.y = 56 + Math.sin(time * 3.5) * 1.15 + 6 * tap
    lens.material.emissiveIntensity = 0.37 + 0.66 * state.energy.value + 0.28 * tap + flash * 2.2
  }
  return { root, update }
}

export function buildGear(root) {
  const gear = createProjector(true)
  root.add(gear.root)
  return gear.update
}

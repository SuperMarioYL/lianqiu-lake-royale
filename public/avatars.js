import { createRig } from './runner-rig.js'
import { buildGear, createProjector, pulseOrigin } from './field-gear.js'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Local coordinates are in metres. The sole is at y=0 and the runner faces -Z.
const PI = Math.PI
const TAU = PI * 2
const { clamp, damp } = THREE.MathUtils
const graphite = 0x222e3a,
  charcoal = 0x101924,
  rubber = 0x0c1119
const weave = 0x3c4b58,
  slate = 0x667887,
  steel = 0xb4c7d0
const white = 0xe9eee8,
  orange = 0xf96b20,
  cyan = 0x40efff
const jerseys = [
  [white, orange],
  [0xfe5c38, 0xffedb2],
  [0x149baf, 0x9efce9],
  [0xa688ff, 0xffeb79],
  [0xeec345, 0x284772],
  [0x5493ff, 0xff903a],
  [0xdb5277, 0x73e8ee],
  [0x338875, 0xf2d58e],
  [0x9acf61, 0x17768f],
  [0x707cb9, 0xff8f93],
  [0xee9d3d, 0xe8f8ff],
  [0x4498a1, 0xff935a],
  [0xe45943, 0x45eddb],
  [0x9871c7, 0xffbf76],
  [0xe7cda3, 0x2195bf],
  [0x2893e6, 0xe3ff50],
].map(([coat, trim]) => ({ coat, trim }))
const enamel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.25 })
const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
const up = new THREE.Vector3(0, 1, 0)
const origin = [0, 0, 0]

// Cross sections for the small world-space projector casing.
function shell(rows, segments = 12, exponent = 1) {
  const positions = [],
    indices = []
  const curve = (n) => Math.sign(n) * Math.pow(Math.abs(n), exponent)
  for (const [y, w, d, x = 0, z = 0] of rows) {
    for (let j = 0; j < segments; j++) {
      const a = (j * TAU) / segments
      positions.push(x + w * curve(Math.sin(a)), y, z + d * curve(Math.cos(a)))
    }
  }
  const last = (rows.length - 1) * segments
  for (let i = 0; i < last; i++) {
    const j = i % segments === segments - 1 ? i - segments + 1 : i + 1
    indices.push(i, j, i + segments, j, j + segments, i + segments)
  }
  // Separate rim vertices keep the flat caps out of the side's averaged normals.
  const bottom = last + segments,
    top = bottom + segments
  positions.push(...positions.slice(0, segments * 3), ...positions.slice(last * 3))
  for (let i = 1; i < segments - 1; i++) {
    indices.push(bottom, bottom + i + 1, bottom + i, top, top + i, top + i + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

// A rounded rectangle lofted along Z. Each row is [z, half-width, half-height, y].
function casing(rows, segments = 16) {
  return shell(
    rows.map(([z, w, h, y = 0]) => [z, w, h, 0, -y]),
    segments,
    0.48,
  ).rotateX(PI / 2)
}

// Only one draw per articulated part. The different colourways reuse the same
// position, normal and index buffers. No geometry is generated during updates.
function part(draw, material) {
  const pieces = [],
    paints = []
  function add(g, paint, at = origin, rotation) {
    if (Array.isArray(rotation))
      g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)))
    else if (rotation) g.applyQuaternion(rotation)
    g.translate(...at)
    g.deleteAttribute('uv')
    pieces.push(g)
    paints.push([paint, g.attributes.position.count])
  }
  function box(color, at, size, rotation) {
    add(new THREE.BoxGeometry(...size), color, at, rotation)
  }
  function oval(color, at, size, rotation, segments = 10) {
    add(new THREE.SphereGeometry(1, segments, 7).scale(...size), color, at, rotation)
  }
  function tube(color, a, b, r, r2 = r, segments = 8) {
    const start = new THREE.Vector3(...a),
      end = new THREE.Vector3(...b)
    const dir = end.clone().sub(start)
    const g = new THREE.CylinderGeometry(r2, r, dir.length(), segments)
    add(
      g,
      color,
      start.lerp(end, 0.5).toArray(),
      new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()),
    )
  }
  draw({ add, box, oval, tube })
  const base = mergeGeometries(pieces)
  const painted = new Map()
  return (palette = jerseys[0]) => {
    if (!painted.has(palette)) {
      const colors = new Float32Array(base.attributes.position.count * 3)
      let offset = 0
      for (const [paint, n] of paints) {
        const c = new THREE.Color(palette[paint] ?? paint)
        for (let i = 0; i < n; i++, offset += 3) c.toArray(colors, offset)
      }
      const g = new THREE.BufferGeometry()
      g.setIndex(base.index)
      g.setAttribute('position', base.attributes.position)
      g.setAttribute('normal', base.attributes.normal)
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      painted.set(palette, g)
    }
    const mesh = new THREE.Mesh(painted.get(palette), material)
    mesh.castShadow = mesh.receiveShadow = material !== glow
    return mesh
  }
}

// Low-detail world model. Only the close camera needs the full case and dial.
function makeProjector({ add, box, tube }) {
  add(
    casing([
      [-0.264, 0.034, 0.041],
      [-0.24, 0.062, 0.058],
      [-0.213, 0.071, 0.069],
      [-0.034, 0.077, 0.075],
      [0.078, 0.085, 0.071],
      [0.142, 0.058, 0.052, -0.006],
    ]),
    graphite,
  )
  add(
    casing([
      [-0.244, 0.051, 0.033, 0.026],
      [-0.214, 0.073, 0.038, 0.037],
      [-0.084, 0.078, 0.04, 0.041],
      [-0.046, 0.071, 0.033, 0.041],
    ]),
    slate,
  )
  add(
    casing([
      [-0.032, 0.071, 0.054, 0.017],
      [-0.011, 0.087, 0.064, 0.019],
      [0.068, 0.091, 0.071, 0.017],
      [0.12, 0.081, 0.068, 0.004],
      [0.14, 0.064, 0.055, 0.002],
    ]),
    weave,
  )
  add(
    casing([
      [-0.054, 0.075, 0.075],
      [-0.041, 0.077, 0.077],
      [-0.024, 0.074, 0.076],
    ]),
    charcoal,
  )
  add(
    casing([
      [0.092, 0.089, 0.073, 0.009],
      [0.104, 0.086, 0.071, 0.007],
    ]),
    'trim',
  )
  add(
    casing([
      [0.131, 0.072, 0.06],
      [0.141, 0.067, 0.057],
      [0.15, 0.058, 0.051],
    ]),
    rubber,
  )
  add(
    casing(
      [
        [0.008, 0.033, 0.048, -0.074],
        [0.091, 0.058, 0.063, -0.073],
        [0.148, 0.047, 0.036, -0.082],
        [0.191, 0.023, 0.017, -0.104],
      ],
      12,
    ),
    charcoal,
  )
  add(
    casing(
      [
        [0.147, 0.04, 0.022, -0.083],
        [0.17, 0.034, 0.017, -0.094],
      ],
      12,
    ),
    'trim',
  )
  // Floating core, flanked by two asymmetric double-swept fins.
  for (const s of [-1, 1]) {
    add(
      casing(
        [
          [-0.426, 0.009, 0.012, 0.033],
          [-0.389, 0.015, 0.024, 0.022],
          [-0.294, 0.019, 0.042, 0.008],
          [-0.258, 0.022, 0.053],
          [-0.205, 0.017, 0.045, -0.009],
        ],
        12,
      ),
      'coat',
      [s * 0.061, -0.002, 0],
      [0, s * 0.045, 0],
    )
    add(
      casing(
        [
          [-0.371, 0.009, 0.011, -0.027],
          [-0.317, 0.014, 0.022, -0.026],
          [-0.219, 0.019, 0.042, -0.011],
        ],
        10,
      ),
      charcoal,
      [s * 0.061, 0, 0],
    )
    box('trim', [s * 0.071, 0.016, -0.294], [0.009, 0.046, 0.028], [-0.31, 0, 0])
    box(weave, [s * 0.076, 0.028, -0.14], [0.014, 0.05, 0.115], [0, s * 0.02, 0])
    tube(rubber, [s * 0.083, 0.026, -0.169], [s * 0.084, 0.034, -0.102], 0.009)
    box(charcoal, [s * 0.081, 0.013, 0.022], [0.021, 0.064, 0.107])
    box('trim', [s * 0.092, 0.015, 0.021], [0.009, 0.045, 0.088], [-0.09, 0, 0])
    box('trim', [s * 0.047, 0.073, 0.015], [0.017, 0.012, 0.123], [0.013, 0, -s * 0.39])
  }
  tube(steel, [0, 0, -0.273], [0, 0, -0.23], 0.042, 0.051, 12)
  tube(rubber, [0, 0, 0.144], [0, 0, 0.155], 0.046, 0.043, 24)
}

function makeLight({ box, oval, tube }) {
  oval(0x55faff, [0, 0, -0.325], [0.03, 0.031, 0.069], null, 8)
  tube(cyan, [0, 0, -0.298], [0, 0, -0.259], 0.021, 0.034, 12)
  box(cyan, [0, 0.071, -0.039], [0.107, 0.004, 0.01])
  for (const s of [-1, 1]) {
    tube(cyan, [s * 0.038, 0.022, -0.399], [s * 0.034, 0.014, -0.265], 0.0035, 0.005)
    box(cyan, [s * 0.078, 0.017, -0.036], [0.006, 0.067, 0.006])
  }
}

const haloGeometry = new THREE.PlaneGeometry(1, 1)
const haloMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  side: THREE.DoubleSide,
  vertexShader: `
    varying vec2 coord;
    void main(){
      coord = uv - 0.5;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`,
  fragmentShader: `
    varying vec2 coord;
    void main(){
      float l = dot(coord,coord);
      float core = exp(-85.*l);
      float ray = exp(-abs(coord.y)*135.-abs(coord.x)*8.);
      gl_FragColor = vec4(.22 + .78*core, .91, 1., core + exp(-19.*l)*.34 + ray*.62);
      #include <colorspace_fragment>
    }`,
})

function newFlash(parent) {
  const flash = new THREE.Mesh(haloGeometry, haloMaterial)
  flash.position.fromArray(pulseOrigin)
  flash.visible = false
  parent.add(flash)
  return flash
}

function updateFlash(flash, strength, time) {
  flash.visible = strength > 0.01
  if (flash.visible) {
    flash.scale.setScalar((0.69 + 0.17 * Math.sin(time * 142)) * strength)
    flash.rotation.z = Math.sin(time * 31) * 0.28
  }
}

let runnerKit

export function createRunner(index = 0) {
  runnerKit ??= {
    projector: part(makeProjector, enamel),
    light: part(makeLight, glow),
  }
  const slot = index % jerseys.length
  const palette = jerseys[slot] ?? jerseys[0]
  // The rig, hands and light anchor always follow the same frame. Only
  // the casing changes between the two distances.
  const projector = new THREE.Group()
  projector.name = '极光投影器'
  const near = createProjector()
  const far = runnerKit.projector(palette)
  far.add(runnerKit.light())
  far.visible = false
  projector.add(near.root, far)
  const flash = newFlash(projector)
  const emitter = new THREE.Object3D()
  emitter.name = '脉冲光点'
  emitter.position.copy(flash.position)
  projector.add(emitter)
  const rig = createRig(slot, palette, projector)
  return {
    ...rig,
    projector,
    emitter,
    update(dt, speed, fire, air, pitch, time, pose) {
      rig.update(dt, speed, fire, air, pitch, time, pose)
      // Separate entry and exit distances prevent flicker at the boundary.
      const detailed = projector.visible && (pose?.distance ?? 0) <= (near.root.visible ? 9 : 7.5)
      near.root.visible = detailed
      far.visible = projector.visible && !detailed
      if (detailed) near.update(time, fire, pose?.recharge, pose?.charge)
      updateFlash(flash, projector.visible ? fire : 0, time)
    },
  }
}

export function createViewModel() {
  const root = new THREE.Group()
  const updateGear = buildGear(root)
  const flash = newFlash(root)
  root.traverse((node) => {
    node.castShadow = node.receiveShadow = false
  })
  let phase = 0,
    bob = 0,
    push = 0,
    settle = 0

  // The root is an immediate child of the overlay camera. Its local matrix
  // includes the pose and narrow-screen scale before the renderer runs.
  function getOrigin(out) {
    root.updateMatrix()
    return out.copy(flash.position).applyMatrix4(root.matrix)
  }

  function update(dt, speed, fire, focus, recharge, time, charge = 1) {
    // Use the camera's actual aspect when attached. Keep space above the
    // emitter for the reticle, even in portrait or split-screen layouts.
    const aspect = root.parent?.aspect ?? 16 / 9
    const portrait = 1 - THREE.MathUtils.smoothstep(aspect, 0.4, 1)
    const fit = clamp(aspect - 0.4, 0.06, 1) + 0.185 * portrait
    root.scale.setScalar(1 - 0.28 * portrait)
    const pace = clamp(speed / 8.4, 0, 1)
    const load = Math.sin(PI * clamp(recharge, 0, 1)) ** 2
    push = damp(push, fire, fire > push ? 53 : 24, dt)
    settle = damp(settle, push, 14, dt)
    const center = focus * (1 - load)
    const breathe = Math.sin(time * 2.6)
    bob = damp(bob, pace * (1 - 0.84 * center), 8, dt)
    phase = (phase + (4 + 10 * pace) * dt * Math.min(1, bob * 9)) % TAU
    const sway = Math.sin(phase) * bob,
      bounce = Math.cos(phase * 2) * bob
    root.position.set(
      fit * (0.162 - 0.156 * center - 0.083 * load + 0.014 * sway),
      -0.154 + 0.028 * center - 0.009 * bob + 0.0065 * bounce + 0.002 * breathe + 0.012 * load,
      -0.546 + 0.058 * center + 0.037 * push - 0.011 * settle - 0.007 * bounce - 0.041 * (1 - fit),
    )
    root.rotation.set(
      0.038 - 0.048 * center + 0.045 * push - 0.015 * settle - 0.12 * load + 0.002 * breathe,
      fit * (0.254 - 0.248 * center + 0.26 * load) - 0.021 * sway,
      -0.053 * (1 - center) - 0.038 * sway + 0.45 * load,
      'YXZ',
    )
    updateGear(time, fire, recharge, charge)
    updateFlash(flash, fire * (0.71 - 0.12 * center), time)
  }

  update(0, 0, 0, 0, 0, 0)
  return { root, update, getOrigin }
}

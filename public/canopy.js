import * as T from 'three'
import { wingFabric } from './canopy-fabric.js'

// Local coordinates follow the character. The nose faces -Z and each of the
// thirteen inflated chambers has its own curved upper and lower skin.
const cells = 13
const steps = 6
const chord = [0, 0.018, 0.05, 0.11, 0.18, 0.29, 0.4, 0.54, 0.68, 0.79, 0.885, 0.95, 0.982, 1]
const { PI, sin, cos, abs } = Math
const { smoothstep, clamp } = T.MathUtils

function wingShell() {
  const skin = new T.BufferGeometry()
  const points = [],
    faces = [],
    pattern = []
  const variants = Array.from({ length: 5 }, () => [])
  const anchors = []

  // The last five sets of positions represent a reefed wing, independent
  // left/right tail flex and the two quadratures of a travelling wave.
  function add(k, t, side, face) {
    const u = (2 * k) / (steps * cells) - 1
    const r = abs(u),
      rib = k % steps
    const bulge = sin((PI * rib) / steps) ** 0.82
    const thickness = 0.077 + 0.622 * (1 - t) ** 0.46 + 0.365 * Math.sqrt(sin(PI * t))
    const tail = smoothstep(t, 0.55, 1)
    const half = side > 0 ? 0.291 + bulge * 0.141 : -0.18 - bulge * 0.124
    const x = u * (3.6 - 0.12 * r ** 4 * abs(t - 0.34) ** 1.8)
    const y = 0.12 * sin(PI * t) - 0.255 * t - 1.18 * r ** 2.36 + half * thickness * (1 - 0.18 * r * r)
    const z =
      (t - 0.5) * (2.54 - 0.75 * r ** 2.65) +
      0.21 * r * r -
      0.047 * bulge +
      0.056 * (1 - t) ** 15 * (side < 0 ? 1 : 0)
    const id = points.length / 3
    points.push(x, y, z)
    pattern.push(u, t, face)
    variants[0].push(
      x * 0.46,
      y * 0.44 - 0.31 * r,
      z * 0.33 + 0.116 * (1 - 0.76 * r * r) * sin(24 * u + 1.36 * t),
    )
    for (let i = 0; i < 2; i++) {
      const curl = smoothstep((2 * i - 1) * u, -0.22, 0.57) * tail
      variants[i + 1].push(x, y - 0.404 * curl, z - 0.108 * curl)
    }
    for (let i = 0; i < 2; i++) {
      const wave = sin(14 * u + 1.54 * t + (i * PI) / 2) * (0.01 + 0.044 * tail) * (0.39 + 0.61 * r)
      variants[i + 3].push(x, y + wave, z + wave * 0.41)
    }
    return id
  }

  // Duplicate seam vertices permit a crease in the normals without gaps.
  function patch(columns, rows, reverse, vertex) {
    const base = points.length / 3
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        const a = vertex(column, row)
        if (!row || !column) continue
        const b = a - 1,
          c = a - columns - 1,
          d = c - 1
        if (reverse) faces.push(d, c, b, c, a, b)
        else faces.push(d, b, c, c, b, a)
      }
    }
    return base
  }
  for (let i = 0; i < cells; i++) {
    const first = i * steps
    for (const side of [1, -1]) {
      const base = patch(steps, chord.length - 1, side < 0, (col, row) =>
        add(first + col, chord[row], side, side),
      )
      if (side < 0) {
        const picks = (col) => [4, 8, 12].map((row) => base + row * (steps + 1) + col)
        anchors.push(picks(0))
        if (i === cells - 1) anchors.push(picks(steps))
      }
    }
    patch(steps, 1, false, (col, row) => add(first + col, 1, 1 - 2 * row, 2))
    // Open nose pockets. The inner dark planes are inset behind the lips.
    patch(steps, 1, true, (col, row) => add(first + col, chord[3], 1 - 2 * row, 0))
  }
  for (let edge = 0; edge <= cells; edge++) {
    const tip = edge === 0 || edge === cells
    patch(tip ? chord.length - 1 : 3, 1, edge > 0, (col, row) =>
      add(edge * steps, chord[col], 1 - 2 * row, tip ? 3 : 0),
    )
  }
  skin.setIndex(faces)
  skin.setAttribute('pattern', new T.Float32BufferAttribute(pattern, 3))
  const neutral = new T.Float32BufferAttribute(points, 3)
  skin.setAttribute('position', neutral)
  skin.computeVertexNormals()
  const normals = skin.attributes.normal
  skin.morphTargetsRelative = true
  skin.morphAttributes.position = []
  skin.morphAttributes.normal = []
  for (const pose of variants) {
    const position = new T.Float32BufferAttribute(pose, 3)
    skin.setAttribute('position', position)
    skin.deleteAttribute('normal')
    skin.computeVertexNormals()
    const normal = skin.attributes.normal
    for (let i = 0; i < position.array.length; i++) {
      position.array[i] -= neutral.array[i]
      normal.array[i] -= normals.array[i]
    }
    skin.morphAttributes.position.push(position)
    skin.morphAttributes.normal.push(normal)
  }
  skin.setAttribute('position', neutral)
  skin.setAttribute('normal', normals)
  skin.boundingSphere = new T.Sphere(new T.Vector3(), 4.6)
  return { skin, anchors }
}

const dark = 0x223548,
  copper = 0xfaa438,
  line = 0x587387,
  fleck = 0xd1dbdb
const linkShape = new T.CylinderGeometry(1, 1, 1, 5, 1, true)
const straps = new T.MeshStandardMaterial({
  emissive: 0x090f1a,
  roughness: 0.62,
  metalness: 0.12,
  side: T.DoubleSide,
})
let shared

// Both attachment points and the pilot's animated hands are in runner-root
// space. Draw the entire suspension system as a single hardware instance batch.
function harness(wing, anchors, runner) {
  const ties = new T.InstancedMesh(linkShape, straps, 96)
  ties.instanceMatrix.setUsage(T.DynamicDrawUsage)
  ties.boundingSphere = new T.Sphere(new T.Vector3(0, 3.45, 0), 5.45)
  ties.name = '翼伞 · 吊带和分绳'
  const hand = new T.Vector3(),
    shoulder = new T.Vector3(),
    fork = new T.Vector3()
  const junction = new T.Vector3(),
    point = new T.Vector3(),
    waist = new T.Vector3()
  const pin = new T.Vector3(),
    alt = new T.Vector3(),
    axis = new T.Vector3(0, 1, 0)
  const link = new T.Object3D(),
    color = new T.Color()
  let initialized = false,
    used = 0

  function attach(index, row, target) {
    return wing.getVertexPosition(anchors[index][row], target).applyMatrix4(wing.matrix)
  }
  function connect(a, b, w, d, paint) {
    alt.subVectors(b, a)
    const length = alt.length()
    link.position.copy(a).lerp(b, 0.5)
    if (length > 1e-6) link.quaternion.setFromUnitVectors(axis, alt.multiplyScalar(1 / length))
    link.scale.set(w, Math.max(length, 0.0001), d)
    link.updateMatrix()
    ties.setMatrixAt(used, link.matrix)
    if (!initialized) ties.setColorAt(used, color.setHex(paint))
    used++
  }

  function update(spread, bank, brake) {
    used = 0
    wing.updateMatrix()
    for (let i = 0; i < 2; i++) {
      const side = 2 * i - 1
      const pull = Math.max(side * bank, brake, 0)
      const first = i ? 7 : 6
      const palm = runner?.hand?.[i],
        pack = runner?.anchor?.[i]
      if (palm) hand.copy(palm.position)
      else hand.set(side * 0.344, 1.718 - 0.17 * pull, -0.108)
      if (pack) shoulder.copy(pack.position)
      else shoulder.set(side * 0.147, 1.42, 0.108)

      for (let row = 0; row < 2; row++) {
        attach(first + side * 3, row, point)
        fork.copy(shoulder).lerp(point, 0.185)
        fork.z += spread * (row === 0 ? -0.13 : 0.055)
        pin.copy(shoulder).lerp(fork, 0.73)
        connect(shoulder, fork, 0.026, 0.011, dark)
        connect(pin, waist.copy(pin).lerp(fork, 0.34), 0.031, 0.015, row === 0 ? copper : fleck)
        for (let branch = 0; branch < 3; branch++) {
          const base = branch === 2 ? 4 : 2 * branch
          const end = branch === 2 ? 6 : base + 1
          attach(first + side * base, row, point)
          attach(first + side * end, row, junction)
          junction.lerp(point, 0.5).lerp(fork, 0.52)
          connect(fork, junction, 0.012, 0.012, dark)
          for (let k = base; k <= end; k++) {
            attach(first + side * k, row, point)
            connect(junction, point, 0.0103, 0.0103, line)
            connect(waist.copy(point).lerp(junction, 0.058), point, 0.015, 0.012, dark)
          }
        }
      }
      attach(first + side * 5, 2, point)
      junction.copy(hand).lerp(point, 0.47)
      pin.copy(junction).lerp(hand, 0.91)
      connect(hand, pin, 0.024, 0.012, copper)
      connect(pin, junction, 0.009, 0.009, copper)
      for (let k = 3; k <= 6; k++) {
        attach(first + side * k, 2, point)
        connect(junction, point, 0.009, 0.009, dark)
      }
    }
    initialized = true
    ties.count = used
    ties.instanceMatrix.needsUpdate = true
  }
  return { ties, update }
}

export function createCanopy(index = 0, runner) {
  shared ??= wingShell()
  const root = new T.Group()
  root.name = '云梭 07 · 翼伞'
  const wing = new T.Mesh(shared.skin, wingFabric(index))
  wing.name = '翼伞 · 充气分仓'
  const rig = harness(wing, shared.anchors, runner)
  root.add(wing, rig.ties)
  const weights = wing.morphTargetInfluences

  function update(time, open, bank = 0, brake = 0) {
    const progress = clamp(open, 0, 1)
    root.visible = progress > 0.01
    if (!root.visible) return
    bank = clamp(bank, -1, 1)
    brake = clamp(brake, 0, 1)
    // Lift the reefed centre clear of the backpack before spreading the tips.
    const rise = smoothstep(progress, 0, 0.56),
      spread = smoothstep(progress, 0.18, 0.93)
    const inflate = sin(PI * smoothstep(progress, 0.58, 1))
    const phase = time * 2.14 + index * 2.318
    const rock = sin(phase * 0.78)
    const drift = sin(phase * 0.52)
    weights[0] = 1 - spread
    weights[1] = spread * Math.max(brake, -bank)
    weights[2] = spread * Math.max(brake, bank)
    weights[3] = spread * sin(phase * 1.98)
    weights[4] = spread * cos(phase * 1.98)
    wing.scale.set(0.095 + 0.905 * spread, 0.18 + 0.82 * spread + 0.11 * inflate, 0.19 + 0.81 * spread)
    wing.position.set(
      (0.55 * bank + 0.075 * drift) * spread,
      1.67 + 3.368 * rise + 0.107 * inflate + 0.041 * rock * spread,
      0.36 * (1 - rise) + spread * (0.17 * brake + 0.053 * rock),
    )
    wing.rotation.set(
      (0.067 * brake + 0.019 * drift) * spread,
      spread * (-0.066 * bank + 0.022 * rock),
      spread * (-0.235 * bank + 0.025 * rock),
      'YXZ',
    )
    rig.update(spread, bank, brake)
  }
  update(0, 1)
  root.visible = false
  return { root, update }
}

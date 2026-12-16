import * as T from 'three'
import { trackPoint, tramDistance } from './paths.js'

// Each carriage is tangent to the chord between its two running gears.
// Leave the centre of the pair on the same timetable at every stop.
function pose(car, distance) {
  const a = trackPoint(distance - 4.3),
    b = trackPoint(distance + 4.3)
  car.position.set((a.x + b.x) / 2, 0.094, (a.z + b.z) / 2)
  car.rotation.y = Math.atan2(a.z - b.z, b.x - a.x)
}

// Interpolate between two end frames, rather than fitting a rigid block to
// the track tangent. The folds compress on the inside of the tightest turn.
function bellows(scene) {
  const section = [
    [-0.95, 0.75],
    [-1.02, 0.87],
    [-1.02, 2.92],
    [-0.91, 3.06],
    [0.91, 3.06],
    [1.02, 2.92],
    [1.02, 0.87],
    [0.95, 0.75],
  ]
  const folds = 16,
    count = section.length
  const positions = new T.BufferAttribute(new Float32Array((folds + 1) * count * 3), 3)
  positions.setUsage(T.DynamicDrawUsage)
  const indices = [],
    colors = []
  const c = new T.Color()
  for (let i = 0; i <= folds; i++) {
    c.set(i % 2 ? 0x525456 : 0x22262a)
    for (let j = 0; j < count; j++) {
      colors.push(c.r, c.g, c.b)
      if (!i) continue
      const k = i * count + j,
        n = i * count + ((j + 1) % count)
      indices.push(k - count, n - count, k, k, n - count, n)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', positions)
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(indices)
  g.boundingSphere = new T.Sphere(new T.Vector3(0, 1.9, 0), 2.65)
  const mesh = new T.Mesh(
    g,
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.8 }),
  )
  mesh.name = '湖环线 · 车厢连接折棚'
  scene.add(mesh)
  return (a, b) => {
    const mid = mesh.position.copy(a.position).lerp(b.position, 0.5)
    const ac = Math.cos(a.rotation.y),
      as = Math.sin(a.rotation.y)
    const bc = Math.cos(b.rotation.y),
      bs = Math.sin(b.rotation.y)
    const ax = a.position.x - mid.x + ac * 5.666,
      az = a.position.z - mid.z - as * 5.666
    const bx = b.position.x - mid.x - bc * 5.666,
      bz = b.position.z - mid.z + bs * 5.666
    for (let i = 0; i <= folds; i++) {
      const u = i / folds,
        v = 1 - u,
        rise = i % 2 ? 0.059 : 0
      for (let j = 0; j < count; j++) {
        const [w, y] = section[j]
        const offset = w + Math.sign(w) * rise
        positions.setXYZ(
          i * count + j,
          v * ax + u * bx + (as * v + bs * u) * offset,
          y + (y > 2 ? rise : -rise),
          v * az + u * bz + (ac * v + bc * u) * offset,
        )
      }
    }
    positions.needsUpdate = true
    g.computeVertexNormals()
  }
}

// Both the vehicle and the on-board camera follow the same pair of
// bogies, including the extra drawbar extension through a tight bend.
export function placeCoaches(rear, front, time) {
  const distance = tramDistance(time)
  pose(rear, distance - 6.09)
  pose(front, distance + 6.09)
  // The inner roof corners approach each other on the 14 m bends. Open
  // the drawbar progressively by up to 16.4 cm on each side of the joint.
  const bend = 1 - Math.cos(front.rotation.y - rear.rotation.y)
  if (bend > 0.04) {
    const span = 6.09 + 0.164 * T.MathUtils.smoothstep(bend, 0.04, 0.16)
    pose(rear, distance - span)
    pose(front, distance + span)
  }
}

export function animateTrain(scene, rear, front) {
  const connect = bellows(scene)
  function update(time) {
    placeCoaches(rear, front, time)
    connect(rear, front)
  }
  // Do not bake the default transforms at the world origin into reflections.
  update(0)
  return update
}

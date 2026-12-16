import * as T from 'three'
import { reflective, trimFinish } from './car-finishes.js'

// Reserve the first rows for bare alloy. One draw call per four-wheel set
// covers cut rubber, sidewall ribs, brake components and machined spokes.
function wheelMaterial() {
  const data = new Uint8Array(1024 * 128 * 4)
  for (let j = 0; j < 128; j++) {
    for (let i = 0; i < 1024; i++) {
      let value = 255
      if (j > 16 && j < 105) {
        const groove = (j - 16) % 18
        const cut = (i + ((j >> 4) % 2 ? j : -j) * 0.48 + 1024) % 16
        value = groove < 3 ? 47 : cut < 2.6 ? 85 : cut < 3.5 ? 238 : 186
      } else if (j >= 105) {
        const ribs = j === 107 || j === 109 || j === 121 || (j > 111 && j < 118 && i % 7 < 2 && i % 128 < 72)
        value = ribs ? 201 : 138
      }
      const k = (j * 1024 + i) * 4
      data[k] = data[k + 1] = data[k + 2] = value
      data[k + 3] = 255
    }
  }
  const map = new T.DataTexture(data, 1024, 128)
  map.wrapS = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  const finish = new Uint8Array(32 * 4)
  for (let i = 0; i < 32; i++) finish.set(i === 0 ? [0, 55, 192, 255] : [0, 201, 4, 255], 4 * i)
  const surface = new T.DataTexture(finish, 1, 32)
  surface.needsUpdate = true
  return reflective(
    new T.MeshStandardMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      map,
      bumpMap: map,
      bumpScale: 0.0012,
      roughnessMap: surface,
      metalnessMap: surface,
      metalness: 1,
    }),
  )
}

export const wheelFinish = wheelMaterial()
const farWheels = new WeakMap()

// Each model starts its wheel with a lathed tyre. Map the tread according
// to its actual section, leaving the rest of the wheel at UV (0,0).
export function finishWheel(geometry, segments, rows) {
  const { position, normal } = geometry.attributes
  const uv = new Float32Array(position.count * 2)
  const seam = new T.Vector3()
  for (let j = 0; j < rows.length; j++) {
    // The two UV endpoints share a normal to avoid a rotating highlight seam.
    const a = j * (segments + 1)
    const b = a + segments
    seam.set(
      normal.getX(a) + normal.getX(b),
      normal.getY(a) + normal.getY(b),
      normal.getZ(a) + normal.getZ(b),
    )
    seam.normalize()
    normal.setXYZ(a, seam.x, seam.y, seam.z)
    normal.setXYZ(b, seam.x, seam.y, seam.z)
    for (let i = 0; i <= segments; i++) {
      const index = a + i
      uv[2 * index] = i / segments
      uv[2 * index + 1] = rows[j] / 128
    }
  }
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2))
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox
  const r = max.y
  const hub = position.getY(rows.length * (segments + 1))
  const profile = [
    [0, min.x, 0x17191e],
    [0.87 * r, min.x, 0x1c1f25],
    [r, 0.74 * min.x, 0x22252b],
    [r, 0.67 * max.x, 0x22252b],
    [0.9 * r, max.x - 0.011, 0x25282d],
    [hub + 0.002, max.x - 0.011, 0x191c21],
    [hub, max.x - 0.011, 0xbfc9d4],
    [0.93 * hub, max.x, 0xe3eaf0],
    [0.88 * hub, max.x - 0.011, 0x363d48],
    [0.3 * hub, max.x - 0.011, 0x6c7887],
    [0.23 * hub, max.x, 0xc5cdd3],
    [0, max.x, 0x3d4752],
  ]
  const simple = new T.LatheGeometry(
    profile.map(([y, x]) => new T.Vector2(y, x)),
    16,
  ).rotateZ(-Math.PI / 2)
  const colors = profile.map(([, , hex]) => new T.Color(hex))
  const color = new Float32Array(simple.attributes.position.count * 3)
  for (let i = 0; i < color.length / 3; i++) colors[i % profile.length].toArray(color, i * 3)
  simple.setAttribute('color', new T.BufferAttribute(color, 3))
  farWheels.set(geometry, simple)
  return geometry
}

const smokedGlass = reflective(
  new T.MeshStandardMaterial({
    vertexColors: true,
    color: 0x9ba6b0,
    roughness: 0.15,
    metalness: 0.24,
  }),
)

// Switch on projected size, with hysteresis for parked vehicles at the
// boundary. Both the camera and the car root are in world coordinates.
export function vehicleDetail(root, wheels, windows, interior, centers) {
  const rim = wheels.geometry
  const glazing = windows.material
  let distant = false
  return (camera) => {
    const threshold = camera && (distant ? 15 : 18) * camera.projectionMatrix.elements[5]
    const far = !!camera && root.position.distanceToSquared(camera.position) > threshold * threshold
    if (far === distant) return
    distant = far
    windows.material = far ? smokedGlass : glazing
    interior.visible = !far
    if (centers) centers.visible = !far
    wheels.geometry = far ? farWheels.get(rim) : rim
    wheels.material = far ? trimFinish : wheelFinish
  }
}

// Ground contact survives when dynamic shadows are off. A soft underbody
// shadow is anchored by four short contact patches at the actual axles.
export function contactMaterial(width, length, axles, track) {
  const pixels = new Uint8Array(64 * 128 * 4)
  for (let j = 0; j < 128; j++) {
    const z = (0.5 - j / 127) * length
    const dz = Math.min(Math.abs(z - axles[0]), Math.abs(z - axles[1]))
    for (let i = 0; i < 64; i++) {
      const x = Math.abs((i / 63 - 0.5) * width)
      const tire = Math.exp(-(((x - track) / 0.185) ** 4 + (dz / 0.225) ** 2))
      const body = Math.max(0, 1 - (x / 1.32) ** 4 - (z / (length * 0.47)) ** 8)
      pixels[(j * 64 + i) * 4 + 3] = Math.min(235, 155 * body ** 1.65 + 152 * tire)
    }
  }
  const map = new T.DataTexture(pixels, 64, 128)
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
}

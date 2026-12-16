import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { wheelFinish } from './car-detail.js'
import { motorcycleGeometry, sections } from './motorcycle-geometry.js'
import { frontHub, rearHub, rake, steeringAngle } from './motorcycle-fit.js'
import { footprint, contact, bikeFinishes, runningLights } from './motorcycle-materials.js'

const { damp, clamp } = T.MathUtils
const { sin, cos, sqrt } = Math
const paintSets = new Map()
let nearSet, farSet

// Distant silhouettes retain the fairing cut, wheel openings, bar and lights.
// Everything except the emissive lenses can be submitted as one static mesh.
function distantModel(set, finishes) {
  const solid = []
  for (const batch of [set.body, set.steer]) {
    for (const [part, shape] of Object.entries(batch)) {
      if (part === 'lamps') continue
      const geometry = shape.clone()
      const tint = finishes[part].color
      const color = geometry.attributes.color
      for (let i = 0; i < color.count; i++)
        color.setXYZ(i, color.getX(i) * tint.r, color.getY(i) * tint.g, color.getZ(i) * tint.b)
      solid.push(geometry)
    }
  }
  for (const [i, g] of set.wheels.entries()) solid.push(g.clone().translate(...[frontHub, rearHub][i]))
  return { distant: mergeGeometries(solid), lamps: set.body.lamps }
}

function addMesh(parent, name, geometry, material) {
  const mesh = new T.Mesh(geometry, material)
  mesh.name = name
  mesh.castShadow = !material.transparent
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}
function parts(parent, shapes, materials) {
  for (const [name, geometry] of Object.entries(shapes)) addMesh(parent, name, geometry, materials[name])
}

// Support value of a wheel after roll and steering. The tyre crown is not
// a flat disc. Its contact patch migrates toward the shoulder when banking.
function lowest(profile, centerY, nx) {
  const circular = sqrt(Math.max(0, 1 - nx * nx))
  let extreme = Infinity
  for (const [width, radius] of profile) extreme = Math.min(extreme, centerY + width * nx - radius * circular)
  return extreme
}

export function createMotorcycle(id = 8) {
  const slot = id % 4
  let shared = paintSets.get(slot)
  if (!shared) {
    const finishes = bikeFinishes(slot)
    nearSet ??= motorcycleGeometry()
    farSet ??= motorcycleGeometry(true)
    shared = { finishes, far: distantModel(farSet, finishes) }
    paintSets.set(slot, shared)
  }
  const { finishes, far } = shared
  const lights = runningLights()
  const materials = { ...finishes, lamps: lights.material }

  const root = new T.Group(),
    mount = new T.Group(),
    close = new T.Group(),
    distant = new T.Group()
  root.name = '澜影 R1 · ' + (slot + 1)
  root.add(mount)
  mount.name = 'bikeMount'
  mount.add(close, distant)
  mount.userData.steeringAngle = 0
  close.name = 'bikeBody'
  distant.name = 'bikeDistant'
  distant.visible = false
  parts(close, nearSet.body, materials)
  parts(distant, far, materials)

  const steering = new T.Group()
  steering.name = 'steering'
  steering.position.fromArray(frontHub)
  close.add(steering)
  const fork = new T.Group()
  fork.position.copy(steering.position).negate()
  steering.add(fork)
  parts(fork, nearSet.steer, materials)
  const front = addMesh(steering, 'frontWheel', nearSet.wheels[0], wheelFinish)
  const rear = addMesh(close, 'rearWheel', nearSet.wheels[1], wheelFinish)
  rear.position.fromArray(rearHub)
  const stand = addMesh(close, 'sideStand', nearSet.stand, finishes.trim)
  stand.position.set(-0.163, 0.291, 0.119)
  const shade = new T.Mesh(footprint, contact)
  shade.name = 'roadContact'
  shade.position.y = 0.026
  root.add(shade)

  const forkAxis = new T.Vector3(0, cos(rake), sin(rake))
  const steerNormal = new T.Vector3(),
    inverse = new T.Quaternion()
  let lean = 0,
    standUp = 1,
    lastSpeed = 0,
    braking = 0
  function update(dt, speed, steer, active, camera) {
    const range = camera && (close.visible ? 15 : 12) * camera.projectionMatrix.elements[5]
    close.visible = !camera || root.position.distanceToSquared(camera.position) < range * range
    distant.visible = !close.visible

    const s = Math.abs(speed)
    const parked = !active && s < 0.15
    const target = parked ? 0.105 : -steer * clamp(s * s * 0.0034, 0, 0.4)
    lean = damp(lean, target, parked ? 6 : 9, dt)
    const angle = steeringAngle(s, steer)
    steering.quaternion.setFromAxisAngle(forkAxis, angle)
    mount.userData.steeringAngle = angle
    steerNormal.set(sin(lean), cos(lean), 0).applyQuaternion(inverse.copy(steering.quaternion).invert())
    const frontHeight = lowest(sections[0], frontHub[1] * cos(lean), steerNormal.x)
    const rearHeight = lowest(sections[1], rearHub[1] * cos(lean), sin(lean))
    mount.rotation.set(Math.atan2(rearHeight - frontHeight, rearHub[2] - frontHub[2]), 0, lean, 'XZY')
    mount.position.y = -(frontHeight + rearHeight) * 0.5

    standUp = damp(standUp, parked ? 0 : 1, 13, dt)
    stand.rotation.x = -1.19 * standUp
    stand.visible = standUp < 0.98
    front.rotation.x = (front.rotation.x - (dt * speed) / frontHub[1]) % (2 * Math.PI)
    rear.rotation.x = (rear.rotation.x - (dt * speed) / rearHub[1]) % (2 * Math.PI)
    braking = lastSpeed - s > dt * 6 ? 1 : Math.max(0, braking - dt * 5)
    lastSpeed = s
    lights.update(dt, active, s, steer, braking)
  }
  update(0, 0, 0, false)
  return {
    root,
    update,
    mount,
    get braking() {
      return braking
    },
  }
}

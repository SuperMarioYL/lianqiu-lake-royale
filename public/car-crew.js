import * as T from 'three'
import { upholstery } from './car-finishes.js'
import { joints, suitGeometry, suitParts, wearSuit } from './runner-suit.js'
import { characterById } from './characters.js'

// In the tilted body's frame, +X is the passenger side and the nose points -Z.
// Seat centres are relative to the seat back, wheel grips to the actual
// inclined (and on the Luxeeds, slightly flattened) steering rim.
const cabins = [
  // M9, S7, S800, V9. Use the first two rows even in the three-row cars.
  { x: 0.432, rows: [0.02, 0.908], hip: 0.897, scale: 0.83, wheel: [-0.433, 1.126, -0.613, 0.168, 1, 0.285] },
  {
    x: 0.398,
    rows: [0.043, 1.129],
    hip: 0.648,
    scale: 0.75,
    neck: 0.727,
    wheel: [-0.392, 0.921, -0.652, 0.164, 0.842, 0.26],
  },
  {
    x: 0.44,
    rows: [-0.204, 1.119],
    hip: 0.704,
    scale: 0.728,
    neck: 0.693,
    wheel: [-0.435, 0.932, -0.561, 0.175, 1, 0.31],
  },
  {
    x: 0.444,
    rows: [-0.039, 1.004],
    hip: 0.853,
    scale: 0.86,
    wheel: [-0.427, 1.133, -0.685, 0.168, 0.91, 0.27],
  },
]

const parts = joints.filter((name) => !/^(shin|boot|knuckles|tips)/.test(name))
const seatedSkin = suitParts((name) => parts.includes(name))

function occupant(material) {
  const mesh = new T.SkinnedMesh(undefined, material)
  mesh.name = '车内乘员'
  mesh.visible = false
  mesh.receiveShadow = true
  const bones = {}
  for (const name of parts) {
    const bone = new T.Bone()
    bone.name = name
    bones[name] = bone
    mesh.add(bone)
  }
  // Keep the runner's original bone indices. Unused slots reference the
  // pelvis and require no extra objects, transforms or copies of the suit.
  mesh.bind(new T.Skeleton(joints.map((name) => bones[name] ?? bones.hips)))
  mesh.boundingSphere = new T.Sphere(new T.Vector3(0, 0.36, -0.11), 0.83)
  return { mesh, bones, level: 1 }
}

const down = new T.Vector3(0, -1, 0)
const axis = new T.Vector3()
const pole = new T.Vector3()
const wrist = new T.Vector3()

// The gloves use the same grip origin and wrist offset as runner-rig.
function reach(arm, sleeve, palm, side) {
  wrist.set(0, 0.005, 0.076).applyQuaternion(palm.quaternion).add(palm.position)
  axis.subVectors(wrist, arm.position)
  const distance = axis.length()
  axis.normalize()
  pole.set(side * 0.45, -1, 0.18)
  pole.addScaledVector(axis, -pole.dot(axis)).normalize()
  const along = (distance ** 2 + 0.31 ** 2 - 0.275 ** 2) / (2 * distance)
  const bend = Math.sqrt(Math.max(0, 0.31 ** 2 - along ** 2))
  sleeve.position.copy(arm.position).addScaledVector(axis, along).addScaledVector(pole, bend)
  axis.subVectors(sleeve.position, arm.position)
  arm.quaternion.setFromUnitVectors(down, axis.normalize())
  axis.subVectors(wrist, sleeve.position)
  sleeve.quaternion.setFromUnitVectors(down, axis.normalize())
}

function pose(person, model, seat, steering, time, character) {
  const { mesh, bones } = person
  const { chest, helmet, belly, hips } = bones
  const { x, rows, hip, scale, wheel, neck = 0.744 } = model
  const row = seat >> 1
  const side = seat % 2 ? 1 : -1
  const driver = seat === 0
  const compact = model === cabins[2] && row === 0
  const sway = Math.sin(time * 1.72 + seat * 2.1)
  mesh.position.set(side * x, hip, rows[row] - (compact ? 0.23 : 0.304))
  mesh.scale.setScalar(scale)
  // The daypack is compressed against the backrest. The short S800 driver
  // compartment leaves less room between the rim and the seat cushion.
  const width = character?.id === 'rdj' ? 0.65 : character ? 0.82 : 1
  chest.scale.set(width, character ? 0.91 : 1, compact ? 0.52 : 0.71)
  hips.scale.set(width, character?.id === 'rdj' ? 0.19 : 1, character ? 0.57 : 1)
  chest.rotation.x = (compact ? 0.112 : driver ? 0.057 : 0.116) + 0.005 * sway
  belly.scale.copy(chest.scale)
  belly.quaternion.copy(chest.quaternion)
  helmet.rotation.set(0.017 * sway - 0.025, driver ? -0.24 * steering : -0.13 * side + 0.071 * sway, 0, 'YXZ')
  // Tuck the taller mascot headpieces down into the collar under the roof.
  helmet.scale.setScalar(character?.id === 'dragon' ? 0.67 : character ? 0.83 : 1)
  const headY = character ? neck - 0.739 + character.head * 0.91 : neck
  helmet.position.set(0, headY, -0.046).applyQuaternion(chest.quaternion)
  for (const s of [-1, 1]) {
    const tag = s < 0 ? 'L' : 'R'
    const arm = bones['arm' + tag]
    const sleeve = bones['sleeve' + tag]
    const palm = bones['palm' + tag]
    const thigh = bones['thigh' + tag]
    thigh.position.set(s * 0.104, 0, 0)
    thigh.rotation.x = Math.PI / 2 - 0.06
    arm.position.set(s * 0.203, 0.467, -0.011).applyQuaternion(chest.quaternion)
    if (driver) {
      const [cx, cy, cz, radius, aspect, rake] = wheel
      const angle = 0.39 - s * steering * 0.46
      const dy = radius * aspect * Math.sin(angle)
      palm.position.set(cx + s * radius * Math.cos(angle), cy + dy, cz - rake * dy)
      palm.position.sub(mesh.position).divideScalar(scale)
      palm.rotation.set(-Math.atan(rake), 0, s * (Math.PI / 2 - angle))
    } else {
      palm.position.set(s * 0.122, 0.149, -0.3)
      palm.rotation.set(-0.3, 0.26 * s, -0.25 * s)
    }
    reach(arm, sleeve, palm, s)
  }
}

export function createCarCrew(cars, actors) {
  // The upholstery mesh follows both the chassis lean and its window LOD.
  const interiors = cars.slice(0, 8).map(({ root }) => root.getObjectByProperty('material', upholstery))
  const pool = []
  function clear() {
    for (const person of pool) {
      if (!person) continue
      person.mesh.visible = false
      person.mesh.removeFromParent()
    }
  }
  function update(state, camera, time = 0) {
    for (const person of pool) if (person) person.mesh.visible = false
    const zoom = camera.projectionMatrix.elements[5]
    for (const car of state.cars) {
      const interior = interiors[car.id]
      if (!interior?.visible || !cars[car.id].root.visible) continue
      const distance = camera.position.distanceTo(cars[car.id].root.position)
      if (distance > Math.min(34, 18 * zoom)) continue
      for (let seat = 0; seat < 4; seat++) {
        const id = seat === 0 ? car.driver : car.passengers?.[seat - 1]
        if (id == null) continue
        const p = state.players.find((player) => player.id === id)
        if (!p || p.car !== car.id || p.alive === false || p.flight || !actors[p.index]) continue
        const person = (pool[p.index] ??= occupant(actors[p.index].suit.material))
        const { mesh } = person
        if (mesh.visible) continue
        if (mesh.parent !== interior) interior.add(mesh)
        mesh.visible = true
        person.level = distance > (person.level === 1 ? 9 : 8) * zoom ? 2 : 1
        wearSuit(mesh, seatedSkin(suitGeometry(person.level, p.character)))
        pose(person, cabins[car.id % 4], seat, car.steer ?? 0, time, characterById(p.character))
      }
    }
    for (const person of pool) if (person && !person.mesh.visible) person.mesh.removeFromParent()
  }
  return { update, clear }
}

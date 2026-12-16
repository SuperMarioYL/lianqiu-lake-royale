import * as T from 'three'
import { suitParts } from './runner-suit.js'

const target = new T.Vector3()
export function riderCamera(camera, bike, speed) {
  const { mount } = bike
  const pace = Math.min(1, Math.abs(speed) / 25)
  mount.localToWorld(camera.position.set(0, 1.51 - 0.055 * pace, 0.085 - 0.048 * pace))
  mount.localToWorld(target.set(-0.64 * mount.userData.steeringAngle, 0.46 + 0.04 * pace, -3.65))
  camera.lookAt(target)
  // The rider levels their head part way through a turn.
  camera.rotateZ(mount.rotation.z * 0.46)
  camera.near = 0.04
  camera.fov = 74 + 5 * pace + Math.max(0, 1 - camera.aspect) * 24
}

// The torso and helmet would obscure the road in this view.
const sleeves = suitParts((name) => /^(sleeve|palm|knuckles|tips)/.test(name))

export function withRiderView(rider, render) {
  if (!rider) return render()
  const body = rider.suit
  const original = body.geometry
  try {
    body.geometry = sleeves(original)
    return render()
  } finally {
    body.geometry = original
  }
}

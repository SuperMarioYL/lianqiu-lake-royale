import * as T from 'three'
import { CRUISE_HEIGHT, carrierAt, rampPosition } from './airborne.js'
import { createFerry } from './sky-ferry.js'
import { terrainAt } from './terrain.js'
import { trace } from './world.js'

const { clamp, radToDeg, lerp, smoothstep } = T.MathUtils
const eye = new T.Vector3(),
  target = new T.Vector3(),
  offset = new T.Vector3()

// Keep the wings in frame on a tall viewport without stretching the horizon.
export function fitFov(degrees, aspect, minAspect = 1.18) {
  const half = Math.tan((degrees * Math.PI) / 360)
  return Math.min(98, 2 * radToDeg(Math.atan(half * Math.max(1, minAspect / aspect))))
}

export function skyFerry(scene) {
  const ferry = createFerry()
  const { root } = ferry
  root.visible = false
  scene.add(root)
  function position(time, remaining = 0) {
    const plane = carrierAt(time)
    root.visible = true
    root.position.set(plane.x, plane.y, plane.z)
    root.rotation.set(0, -plane.yaw, plane.roll, 'YXZ')
    ferry.update(time, remaining)
    return plane
  }
  function cabin(cam, pose) {
    const [x, y, z, a, b, c, fov] = pose
    const exterior = z < -20
    const back = exterior ? Math.max(1, 0.57 / cam.aspect) : 1
    root.localToWorld(cam.position.set(x * back, y * back, z * back))
    root.localToWorld(target.set(a, b, c))
    cam.lookAt(target)
    cam.near = 0.047
    cam.fov = fitFov(fov, cam.aspect, exterior ? 1.39 : 1)
  }
  return { root, position, cabin }
}

// Use the same interpolated flight time for the plane and its occupants.
// Interpolating their world positions separately makes feet slide in turns.
export function placePassenger(root, plane, p) {
  const { x, y, z } = rampPosition(plane, p.index, p.drop)
  root.position.set(x, y, z)
  root.rotation.set(0, Math.PI - plane.yaw, -plane.roll, 'YXZ')
}

export function flightCamera(cam, p, plane, close, bridgeLimit) {
  const yaw = p.yaw
  if (p.flight === 'plane') {
    if (close) {
      // The camera hangs just outside the open aft door.
      const aft = 14.2
      const a = Math.atan2(Math.sin(yaw - plane.yaw), Math.cos(yaw - plane.yaw))
      const bearing = plane.yaw + clamp(a, -1.2, 1.2) * 0.23
      cam.position.set(plane.x - Math.sin(bearing) * aft, plane.y + 1.95, plane.z + Math.cos(bearing) * aft)
      cam.lookAt(
        plane.x - Math.sin(plane.yaw) * 6,
        plane.y + 1.25 + p.pitch,
        plane.z + Math.cos(plane.yaw) * 6,
      )
      cam.fov = fitFov(57, cam.aspect, 0.95)
      cam.near = 0.055
    } else {
      const angle = yaw - 0.37
      const elevation = clamp(0.415 - p.pitch * 0.62, 0.065, 1.18)
      const distance = 31.7 * Math.max(1, Math.min(1.48, 0.84 / cam.aspect))
      const span = Math.cos(elevation) * distance
      cam.position.set(
        plane.x - span * Math.sin(angle),
        plane.y + distance * Math.sin(elevation),
        plane.z + span * Math.cos(angle),
      )
      cam.lookAt(plane.x, plane.y - 0.45, plane.z)
      cam.fov = fitFov(46.5, cam.aspect, 1.35)
    }
    return
  }

  // The initial camera shows the receding ramp, then follows the dive.
  // Pull back continuously as the canopy fills. Avoid sudden camera cuts
  // when the player steers close to a wall or over a bridge.
  const wing = p.open
  const fall = CRUISE_HEIGHT - p.y
  const release = smoothstep(fall, 0.2, 12)
  // Looking towards the tail on exit must never put the camera inside the
  // aircraft. Only orbit around the player once the ramp is clear.
  const yawOffset = Math.atan2(Math.sin(yaw - plane.yaw), Math.cos(yaw - plane.yaw))
  const course = plane.yaw + yawOffset * smoothstep(fall, 2.7, 13)
  const elevation = clamp(lerp(-0.14, 0.5 - 0.12 * wing, release) - p.pitch * 0.65, -0.36, 1.18)
  const span = lerp(close ? 3.42 : 4.7, close ? 6.9 : 9.3, wing)
  const distance = span * Math.max(1, Math.min(1.7, 0.8 / cam.aspect))
  const sx = Math.sin(course),
    cz = Math.cos(course)
  eye.set(p.x, p.y + 1.15 + wing * 1.09, p.z)
  offset.set(-sx * Math.cos(elevation), Math.sin(elevation), cz * Math.cos(elevation))
  const reach = trace(eye.x, eye.y, eye.z, offset.x, offset.y, offset.z, distance, 1e-9)
  const arm = Math.max(0.12, bridgeLimit(eye, offset, reach) - 0.18)
  cam.position.copy(eye).addScaledVector(offset, arm)
  cam.position.y = Math.max(cam.position.y, terrainAt(cam.position.x, cam.position.z) + 0.46)
  target.copy(eye)
  target.y -= release * (0.34 + 0.22 * wing)
  cam.lookAt(target)
  cam.rotateZ(-p.bank * 0.038)
  cam.fov = fitFov(61 + wing * 4 + Math.min(6, Math.abs(p.vy) * 0.16), cam.aspect, 0.76)
  cam.near = 0.061
}

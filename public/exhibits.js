// Tour scenes use the same meshes, hands, seat positions and motion as the
// game. They never join the shared world or consume a parking spot.
import * as T from 'three'
import { board, stepFlight, BOARD_TIME } from './airborne.js'
import { flightCamera, fitFov } from './air-view.js'
import { animateActor } from './players.js'
import { pointAt, ringRoad } from './paths.js'
import { court } from './motor-court.js'
import { carPose } from './driving.js'
import { riderCamera } from './rider-view.js'
import { CAPACITY } from './motion.js'
import { isWater, trace } from './world.js'
import { PULSE_RANGE } from './pulse-path.js'

const { clamp, smoothstep } = T.MathUtils
const { sin, cos, atan2 } = Math
export const rideId = 10

export function bikeAt(s) {
  const { x, z } = pointAt(ringRoad, s)
  // Smooth across the joins in the road polyline. Derive the lean from
  // the change in tangent ahead and behind, never from the camera orbit.
  const a = pointAt(ringRoad, s - 5),
    b = pointAt(ringRoad, s + 5)
  const yaw = atan2(b.x - a.x, a.z - b.z)
  const cross = a.dx * b.dz - a.dz * b.dx
  const steer = clamp(2.25 * cross, -1, 1)
  return { x, z, yaw, steer, ...carPose({ x, z, yaw, id: rideId }) }
}

function ride(camera, orbit, dt, elapsed, bike) {
  const speed = 16
  const p = bikeAt((3469 + elapsed * speed) % ringRoad.length)
  const { x, y, z, yaw, steer } = p
  const angle = yaw - 1.67 + 0.99 * cos(elapsed * 0.31) - orbit.yaw
  const arm = 4.17
  camera.position.set(
    x + sin(angle) * arm,
    y + 1.17 + 0.32 * sin(elapsed * 0.4) + orbit.pitch * 1.75,
    z - cos(angle) * arm,
  )
  camera.position.y = Math.max(y + 0.27, camera.position.y)
  camera.lookAt(x, y + 0.93, z)
  camera.fov = fitFov(41 * orbit.optical, camera.aspect, 1.03)
  camera.updateProjectionMatrix()
  bike.root.visible = true
  bike.root.position.set(x, y, z)
  bike.root.rotation.set(p.pitch, -yaw, p.roll, 'YXZ')
  bike.update(dt, speed, steer, true, camera)
  return { ...p, speed }
}

// An unranked demonstration pass. It starts on the rear ramp, exits on
// one input edge and deploys on the next, just like a connected player.
export function jumpPass() {
  const pilot = { id: 'tour', index: 0 }
  const start = 1.9
  const step = 1 / 60
  let time = -1
  function at(elapsed) {
    if (time < 0 || elapsed < time - step) {
      time = 0
      board(pilot, start)
    }
    while (time + step <= elapsed + 0.00001) {
      const jump = (time + step >= 1.75 && time < 1.75) || (time + step >= 5.1 && time < 5.1)
      pilot.yaw = 1.235 * smoothstep(time, 1.89, 5.4) + 0.47 * smoothstep(time, 7.6, 10.45)
      const strafe = 0.44 * sin((time - 2) * 1.08)
      const forward = time < 9.8 ? 0.96 : 0.22
      time += step
      if (pilot.flight) stepFlight(pilot, { jump, yaw: pilot.yaw, strafe, forward }, time + start, step)
    }
    return pilot
  }
  return { at, start }
}

function orbitLens(camera, orbit) {
  camera.rotation.reorder('YXZ')
  camera.rotation.y += orbit.yaw
  camera.rotation.x = clamp(camera.rotation.x + orbit.pitch, -1.5, 1.5)
  camera.fov = clamp(camera.fov * orbit.optical, 15, 102)
}

export function createExhibits({ scene, camera, actors, cars, model, ferry, fx, viewOrigin, bridgeLimit }) {
  let lastFlash, pass
  const endpoint = new T.Vector3()
  const aim = new T.Vector3()
  function reset() {
    lastFlash = -1
    pass = null
  }
  function display(index, dt, seconds, p, plane, bike, motion) {
    const actor = actors[index]
    actor.flash = 0
    animateActor(
      actor,
      scene,
      camera,
      dt,
      seconds,
      { id: 'tour' + index, index, pitch: 0, ...p },
      1,
      plane,
      bike,
      motion,
    )
  }
  function draw(shot, orbit, dt, elapsed) {
    if (shot.show === 'ride') {
      const bike = cars[rideId]
      const motion = ride(camera, orbit, dt, elapsed, bike)
      if (shot.helmet) {
        riderCamera(camera, bike, motion.speed)
        camera.rotateY(clamp(orbit.yaw, -1.05, 1.05))
        camera.rotateX(clamp(orbit.pitch, -0.59, 0.57))
        camera.fov = clamp(camera.fov * orbit.optical, 32, 97)
      }
      display(0, dt, elapsed, motion, null, bike, motion)
      return
    }
    if (shot.show === 'pilot') {
      const radius = 3.69 * orbit.zoom
      camera.position.set(
        court.x + cos(orbit.angle) * radius,
        court.y + orbit.height,
        court.z + sin(orbit.angle) * radius,
      )
      camera.lookAt(court.x, court.y + 0.91, court.z)
      camera.fov = fitFov(41, camera.aspect, 0.69)
      display(0, dt, elapsed, { ...court, yaw: 0 })
      return
    }
    if (shot.show === 'pulse') {
      // This slow-motion exhibit can also be rotated towards the shore.
      // Start the light trail at the projected point on the hand model.
      const step = 0.48
      const n = Math.floor(elapsed / step)
      const age = elapsed - n * step
      const used = n % (CAPACITY + 1)
      const recycle = used === CAPACITY
      const recharge = recycle ? smoothstep(age, 0, step) : 0
      const level = (CAPACITY - used - 1) / CAPACITY
      const flash = recycle ? 0 : Math.max(0, 1 - age * 4.8)
      model.update(dt, 0, flash, 0.09, recharge, elapsed, recycle ? recharge : level)
      const origin = viewOrigin()
      if (lastFlash !== n && !recycle) {
        lastFlash = n
        camera.getWorldDirection(aim)
        aim.x += 0.18 * sin(n * 2.31 - 1)
        aim.normalize()
        const { x, y, z } = camera.position
        const length = trace(x, y, z, aim.x, aim.y, aim.z, PULSE_RANGE)
        endpoint.copy(camera.position).addScaledVector(aim, length)
        const water = Math.abs(endpoint.y + 0.75) < 0.02 && isWater(endpoint.x, endpoint.z)
        fx.demo(origin, endpoint, water ? 'water' : 'stone')
      }
      return origin
    }
    const cycle = elapsed % 23
    if (shot.show === 'jump') {
      pass ??= jumpPass()
      const p = pass.at(cycle)
      const plane = ferry.position(pass.start + cycle, p.flight === 'plane' ? p.drop : 0)
      if (p.flight) flightCamera(camera, p, plane, p.flight === 'plane', bridgeLimit)
      else {
        camera.position.set(p.x - sin(p.yaw) * 4, p.y + 1.44, p.z + cos(p.yaw) * 4)
        camera.lookAt(p.x, p.y + 1, p.z)
        camera.fov = 52
      }
      display(0, dt, elapsed, p, plane)
    } else if (shot.show === 'canopy') {
      const u = elapsed * 0.43
      const p = {
        x: -48 + 16 * sin(u),
        z: 244 - 9 * (elapsed % 23),
        y: 119 - 2.97 * (elapsed % 23),
        flight: 'glide',
        open: 1,
        air: true,
        bank: 0.65 * cos(u),
        brake: 0,
        yaw: atan2(6.88 * cos(u), 9),
      }
      const angle = p.yaw + 0.61 * sin(u * 0.55) - 0.53
      const arm = 10.4 * Math.max(1, 0.39 / camera.aspect)
      camera.position.set(p.x - sin(angle) * arm, p.y + 4.55, p.z + cos(angle) * arm)
      camera.lookAt(p.x, p.y + 2.75, p.z)
      camera.fov = fitFov(46, camera.aspect, 0.96)
      display(0, dt, elapsed, p)
    } else {
      const plane = ferry.position(3.1 + elapsed, BOARD_TIME)
      ferry.cabin(camera, shot.pose)
      for (let i = 0; i < 8; i++)
        display(i, dt, elapsed, { flight: 'plane', drop: BOARD_TIME, air: true }, plane)
    }
    orbitLens(camera, orbit)
    const altitude = Math.max(0, camera.position.y)
    scene.fog.near = 165 + altitude * 1.15
    scene.fog.far = 935 + altitude * 2.55
    camera.far = scene.fog.far + 150
  }
  return { draw, reset }
}

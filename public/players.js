import { createRunner } from './avatars.js'
import { createCanopy } from './canopy.js'
import { placePassenger } from './air-view.js'
import { isMotorcycle } from './fleet.js'
import { CAPACITY, RELOAD, dashWeight } from './motion.js'

export function createActor(index, scene) {
  const runner = createRunner(index)
  const wing = createCanopy(index, runner)
  runner.root.add(wing.root)
  scene.add(runner.root)
  return { ...runner, wing, flash: 0 }
}

// Each avatar has exactly one parent. A rider inherits wheel pitch and lean
// directly from the motorcycle, including when viewed by another player.
export function animateActor(a, scene, camera, dt, time, p, blend, plane, bike, motion) {
  const r = a.root
  const mode = p.flight || (bike ? 'bike' : 'ground')
  const parent = bike?.mount || scene
  const same = r.parent === parent && a.id === p.id && a.mode === mode
  if (r.parent !== parent) parent.add(r)
  const delta = Math.hypot(p.x - r.position.x, p.z - r.position.z)
  const t = !same || delta > 5 ? 1 : blend
  let speed = 0,
    forward = 0,
    strafe = 0
  if (bike) {
    r.position.set(0, 0, 0)
    r.rotation.set(0, 0, 0)
    speed = motion.speed
  } else if (p.flight === 'plane') {
    placePassenger(r, plane, p)
  } else {
    const dx = (p.x - r.position.x) * t,
      dz = (p.z - r.position.z) * t
    if (same && delta < 5 && !p.flight) {
      speed = motion?.speed ?? Math.min(9, Math.hypot(dx, dz) / Math.max(0.002, dt))
      forward = dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw)
      strafe = dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw)
    }
    r.position.x += dx
    r.position.z += dz
    r.position.y += (p.y - r.position.y) * t
    let facing = -p.yaw
    if (p.flight === 'dive' && p.stageTime < 0.44) {
      // Start facing out of the rear door and turn into the selected course.
      const rear = Math.PI - plane.yaw
      const delta = Math.atan2(Math.sin(facing - rear), Math.cos(facing - rear))
      const u = p.stageTime / 0.44
      facing = rear + delta * (3 - 2 * u) * u * u
    }
    const angle = facing - r.rotation.y
    r.rotation.set(
      0,
      t === 1 ? facing : r.rotation.y + Math.atan2(Math.sin(angle), Math.cos(angle)) * t,
      0,
      'YXZ',
    )
  }
  r.visible = true
  a.id = p.id
  a.mode = mode
  const distance = camera.position.distanceTo(bike ? bike.root.position : r.position)
  if (p.dash > 0 && Number.isFinite(p.dashYaw)) {
    forward = Math.cos(p.dashYaw - p.yaw)
    strafe = Math.sin(p.dashYaw - p.yaw)
  }
  a.update(dt, speed, a.flash, p.air, p.pitch, time, {
    mode,
    character: p.character,
    dash: dashWeight(p),
    distance,
    forward,
    strafe,
    stageTime: p.stageTime,
    charge: (p.ammo ?? CAPACITY) / CAPACITY,
    recharge: p.reload ? 1 - p.reload / RELOAD : 0,
    steer: motion?.steer,
    open: p.open,
    bank: p.bank,
    brake: p.brake,
  })
  // Suspension lines use this frame's hand and shoulder positions.
  if (mode === 'glide') a.wing.update(time, p.open, p.bank, p.brake)
  else a.wing.root.visible = false
}

export function renderPlayers(
  actors,
  scene,
  camera,
  dt,
  time,
  state,
  me,
  blend,
  plane,
  first,
  cars,
  mySpeed,
) {
  for (const a of actors) {
    a.root.visible = false
    a.flash = Math.max(0, a.flash - dt * 8.5)
  }
  for (const other of state.players) {
    const self = other.id === me.id
    const p = self ? me : other
    const a = actors[p.index]
    if (a.id !== p.id) {
      a.id = p.id
      a.mode = null
      a.flash = 0
    }
    const riding = isMotorcycle(p.car)
    if (!p.alive || (p.car != null && !riding) || (self && first)) continue
    if (!self && Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z) > (p.flight ? 405 : 158)) continue
    const motion = riding ? state.cars[p.car] : self ? { speed: mySpeed } : null
    animateActor(a, scene, camera, dt, time, p, self ? 1 : blend, plane, riding ? cars[p.car] : null, motion)
  }
}

// Tour lenses use the same gate, vehicle, occupant and parcel
// renderers as a connected player. No participant is added to the server.
import { MathUtils } from 'three'
import { courses } from './courses.js'
import { fitFov } from './air-view.js'
import { dropHeight } from './supply-drop.js'
import { DROP_LAND } from './challenges.js'
import { supplySpec, supplyTiers } from './supplies.js'

const { sin, cos } = Math
const course = courses[10]
const start = course.gates[0]
const distances = course.gates.map((g) => Math.hypot(start.x - g.x, start.z - g.z))
const riders = Array.from({ length: 4 }, (_, index) => ({
  index,
  id: 'visitor' + index,
  car: 0,
  alive: true,
}))
const car = { id: 0, driver: riders[0].id, passengers: riders.slice(1).map((p) => p.id), steer: 0 }
const sample = { players: riders, cars: [car] }
const delivery = { id: 1, x: -71, y: 0, z: 56 }
// Compare on the same level stretch of shore, with one lens and no
// per-model normalization. A close-up isolates one case for inspection.
const lineup = supplyTiers.map((tier, id) => ({
  ...delivery,
  tier,
  id,
  x: delivery.x + [-3.1, -0.45, 2.85][id],
  yaw: [0.57, 0.23, -0.53][id],
  claimedAt: null,
}))
const samples = lineup.map(({ id, x, z, tier }) => ({ id, x, z, tier, kind: 'shield' }))
export function eventTour({ camera, cars, crew, gates, supplies }) {
  let lastGate = -1
  function reset() {
    lastGate = -1
  }
  function race(dt, elapsed, orbit) {
    const speed = 12,
      period = (course.length + 25) / speed
    const distance = (elapsed % period) * speed - 12
    const angle = start.yaw,
      s = sin(angle),
      c = cos(angle)
    const x = start.x + distance * s,
      z = start.z - distance * c
    const bearing = angle + 0.35 * cos(elapsed * 0.49) - orbit.yaw
    const pull = 9.45 * Math.max(1, 0.55 / camera.aspect)
    camera.position.set(
      x - sin(bearing) * pull,
      MathUtils.clamp(3.45 + orbit.pitch * 4, 0.6, 9),
      z + cos(bearing) * pull,
    )
    camera.lookAt(x + s * 1.8, 1.36, z - c * 1.8)
    camera.fov = fitFov(49 * orbit.optical, camera.aspect, 1.05)
    camera.updateProjectionMatrix()
    const model = cars[0]
    model.root.visible = true
    model.root.position.set(x, start.y, z)
    model.root.rotation.set(0, -angle, 0, 'YXZ')
    model.update(dt, speed, 0, true, camera)
    crew.update(sample, camera, elapsed)
    let next = distances.findIndex((d) => d > distance)
    if (next === -1) next = distances.length
    const done = next === distances.length
    if (next === 0 && lastGate > 0) gates.clear()
    else if (next > lastGate && lastGate >= 0) gates.pass(course.id, next - 1, done)
    lastGate = next
    gates.update(elapsed, camera, { x, y: start.y, z, race: done ? null : { course: course.id, next } })
  }
  function supply(elapsed, orbit) {
    const tier = supplyTiers.at(-1 - (Math.floor(elapsed / 16) % supplyTiers.length))
    const { scale } = supplySpec(tier)
    const phase = DROP_LAND - 3.5 + (elapsed % 16) * 0.68
    const lift = dropHeight(phase)
    const t = MathUtils.smoothstep(phase, DROP_LAND + 0.4, DROP_LAND + 4)
    const distance = (8.2 - (8.2 - 3.55 * scale) * t) * Math.max(1, 0.7 / camera.aspect)
    const angle = 0.21 + 0.29 * Math.sin(elapsed * 0.36) - orbit.yaw
    camera.position.set(
      delivery.x - sin(angle) * distance,
      Math.max(0.64, 2.4 + lift * 0.8 - (2.4 - 1.46 * scale) * t + orbit.pitch * 3),
      delivery.z + cos(angle) * distance,
    )
    camera.lookAt(delivery.x, lift + 2.31 - (2.31 - 0.85 * scale) * t, delivery.z)
    camera.fov = fitFov(44 * orbit.optical, camera.aspect, 0.94)
    supplies.update(phase, camera, [
      { ...delivery, tier, claimedAt: phase >= DROP_LAND + 5.8 ? DROP_LAND + 5.8 : null },
    ])
  }
  function supplyLineup(elapsed, orbit) {
    const ground = orbit.groundSupply
    const cases = ground ? samples : lineup
    const selected = cases.find((item) => item.tier === orbit.supplyTier)
    const x = selected?.x ?? delivery.x
    const angle = (selected?.yaw ?? 0) + (selected && !ground ? 0.24 : 0) + orbit.yaw
    const distance = (selected ? 5.6 : 8.65) * Math.max(1, 0.85 / camera.aspect)
    const height = MathUtils.clamp((selected ? 1.92 : 2.36) + orbit.pitch * 3, 0.52, 7)
    camera.position.set(x + sin(angle) * distance, height, delivery.z + cos(angle) * distance)
    camera.lookAt(x, selected ? (ground ? 0.98 : 1.12) : 1.24, delivery.z)
    // Leave room below the biggest case for the two rows of tour controls.
    const halfFrame = selected ? (ground ? 1.92 : 2.59) : 3.04
    const span = Math.max(halfFrame, (selected ? 1.88 : 5.16) / camera.aspect)
    camera.fov = Math.min(99, MathUtils.radToDeg(2 * Math.atan(span / distance)) * orbit.optical)
    const visible = selected ? [selected] : cases
    if (ground) {
      supplies.clear()
      return visible
    }
    supplies.update(DROP_LAND + 10 + (elapsed % 80), camera, visible)
    return []
  }
  return { reset, race, supply, supplyLineup }
}

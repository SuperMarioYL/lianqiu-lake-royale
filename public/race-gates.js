import * as T from 'three'
import { dusk } from './daylight.js'
import { gateModel } from './race-gate-model.js'

const { smoothstep } = T.MathUtils

function place(root, gate) {
  root.position.set(gate.x, gate.y, gate.z)
  root.rotation.y = -gate.yaw
}

// Keep just two pairs of buffers alive. The dim gate becomes the active one
// on the next crossing without remeshing the lettering or resampling the deck.
function gateSlot(scene) {
  const root = new T.Group()
  root.visible = false
  scene.add(root)
  const common = { vertexColors: true, side: T.DoubleSide, transparent: true, forceSinglePass: true }
  const shell = new T.MeshStandardMaterial({ ...common, metalness: 0.36, roughness: 0.327 })
  const leds = new T.MeshBasicMaterial({ ...common, depthWrite: false })
  let body, lights, model
  function assign(course, index) {
    if (root.userData.course === course.id && root.userData.index === index) return
    const next = gateModel(course, index)
    if (model) {
      model.body.dispose()
      model.lights.dispose()
      body.geometry = next.body
      lights.geometry = next.lights
    } else {
      body = new T.Mesh(next.body, shell)
      lights = new T.Mesh(next.lights, leds)
      body.name = '计时门 · 门架'
      lights.name = '计时门 · 导向光带'
      lights.renderOrder = 3
      root.add(body, lights)
    }
    model = next
    root.userData.course = course.id
    root.userData.index = index
    root.name =
      course.name +
      ' · ' +
      (index === 0 ? '起点' : index === course.gates.length - 1 ? '终点' : '计时门 ' + (index + 1))
    place(root, course.gates[index])
  }
  function show(course, index, mode, time, camera, proximity = 1) {
    const gate = course.gates[index]
    if (!gate) return
    const { x, y, z } = camera.position
    const dist = Math.hypot(gate.x - x, gate.y - y, gate.z - z)
    const live = mode === 'current',
      idle = mode === 'idle'
    const range = live ? 248 : idle ? 72 : 144
    if (dist >= range) return
    assign(course, index)
    const side = Math.abs((x - gate.x) * Math.cos(gate.yaw) + (z - gate.z) * Math.sin(gate.yaw))
    const across = (gate.x - x) * Math.sin(gate.yaw) + (z - gate.z) * Math.cos(gate.yaw)
    const nearest = Math.hypot(
      across,
      Math.max(0, Math.min(Math.abs(side - model.radius) - 0.36, Math.abs(model.top - (y - gate.y)) - 0.71)),
    )
    const fade = proximity * (1 - smoothstep(dist, range * 0.68, range)) * smoothstep(nearest, 0.21, 1.13)
    if (fade <= 0.002) return
    root.visible = true
    root.userData.mode = mode
    const night = dusk.value
    shell.opacity = fade * (live ? 1 : idle ? 0.63 : 0.52)
    shell.emissive.setRGB(0.012, 0.026, 0.057).multiplyScalar(0.35 + night * 0.94)
    leds.opacity = fade * (live ? 1 : idle ? 0.72 : 0.55)
    leds.color.setScalar((live ? 1.52 + 0.11 * Math.sin(time * 3.93) : 0.88) * (1 + night * 0.24))
    model.animate(time)
  }
  return { root, show }
}

function celebration(scene) {
  // A single batch of tumbling foil, fired to either side of the player.
  // Stagger fans along the course so even the fastest bike sees the finish.
  const count = 156
  const foil = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshBasicMaterial({
      side: T.DoubleSide,
      transparent: true,
      forceSinglePass: true,
      depthWrite: false,
    }),
    count,
  )
  foil.instanceMatrix.setUsage(T.DynamicDrawUsage)
  foil.boundingSphere = new T.Sphere(new T.Vector3(0, 4, -18), 35)
  foil.name = '计时门 · 彩带'
  foil.renderOrder = 4
  foil.visible = false
  const temp = new T.Object3D()
  const colors = [0xffc541, 0xf8f3c9, 0x29dff9, 0xffa127, 0x94cfff].map((c) => new T.Color(c))
  const parts = []
  const noise = (i) => T.MathUtils.euclideanModulo(Math.sin(i * 45.643) * 31589.7, 1)
  for (let i = 0; i < count; i++) {
    foil.setColorAt(i, colors[i % colors.length])
    parts.push([i % 2 ? 1 : -1, noise(i + 25), noise(154 + i), noise(i + 701)])
  }
  scene.add(foil)
  let pending, begin
  function pass(course, index, finish) {
    const gate = course?.gates[index]
    if (!gate) return
    place(foil, gate)
    pending = { finish, r: course.radius }
    foil.count = finish ? count : 58
    begin = null
  }
  function clear() {
    pending = null
    foil.visible = false
  }
  function update(time, camera) {
    if (!pending) return
    begin ??= time
    const t = Math.max(0, time - begin)
    const { finish, r } = pending
    const life = finish ? 2.06 : 0.89
    if (t > life || camera.position.distanceToSquared(foil.position) > 98 ** 2) return clear()
    foil.visible = true
    foil.material.opacity = 1 - smoothstep(t, 0.59 * life, life)
    foil.material.color.setScalar((finish ? 1.81 : 1.49) + 0.32 * dusk.value)
    for (let i = 0; i < foil.count; i++) {
      const [side, a, b, c] = parts[i]
      const wave = Math.floor(i / (finish ? 52 : 32))
      const speed = finish ? 1 : 0.69
      const delay = wave * (finish ? 0.262 : 0.114) + c * (finish ? 0.095 : 0.056)
      const travel = Math.max(0, t - delay)
      const air = travel * speed
      const x = side * (r * (0.86 + 0.11 * c) - air * (0.45 + 3.77 * a) + 0.19 * Math.sin(air * 8 + i))
      const y = 0.77 + 2.83 * b + air * (4.8 + 4.73 * c) - 4.9 * travel * travel
      const z = -0.4 - wave * (finish ? 10.18 : 6.14) - c * 3.56 - air * (3.8 + b * 7.2)
      temp.position.set(x, y, z)
      temp.rotation.set(
        a * 6 + travel * (4 + 3.2 * b),
        i * 0.58 + travel * (6 + 2 * c),
        i + side * travel * 8,
      )
      const size = (0.065 + 0.063 * b) * (wave ? smoothstep(t, delay - 0.057, delay + 0.041) : 1)
      temp.scale.set(size * (finish ? 0.89 : 0.57), size * (1.23 + 1.42 * c), 1)
      temp.updateMatrix()
      foil.setMatrixAt(i, temp.matrix)
    }
    foil.instanceMatrix.needsUpdate = true
    return true
  }
  return { pass, update, clear }
}

export function createRaceGates(scene, courses) {
  const routes = new Map(courses.map((course) => [course.id, course]))
  const burst = celebration(scene)
  const slots = [gateSlot(scene), gateSlot(scene)]
  function clear() {
    for (const slot of slots) slot.root.visible = false
    burst.clear()
  }
  function pass(courseId, index, finish = false) {
    burst.pass(routes.get(courseId), index, finish)
  }
  function update(time, camera, me) {
    if (!me || me.alive === false || me.flight) return clear()
    for (const slot of slots) slot.root.visible = false
    const celebrating = burst.update(time, camera)
    if (me.race) {
      const { course: id, next } = me.race
      const course = routes.get(id)
      if (!course?.gates[next]) return
      slots[next % 2].show(course, next, 'current', time, camera)
      slots[(next + 1) % 2].show(course, next + 1, 'ahead', time, camera)
      return
    }
    // On a loop the finish and start may coincide. Leave the line clear
    // until the last foil fades, even if the server already cleared race.
    if (celebrating) return
    // Free roaming shows only the closest nearby start.
    let nearest,
      limit = 60 ** 2
    for (const course of courses) {
      const gate = course.gates[0]
      if (!gate || Math.abs(me.y - gate.y) > 7) continue
      const d = (me.x - gate.x) ** 2 + (me.z - gate.z) ** 2
      if (d < limit) {
        nearest = course
        limit = d
      }
    }
    if (nearest) slots[0].show(nearest, 0, 'idle', time, camera, 1 - smoothstep(Math.sqrt(limit), 43, 60))
  }
  return { update, pass, clear }
}

import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createRunner } from '../public/avatars.js'
import { createCarCrew } from '../public/car-crew.js'
import { upholstery } from '../public/car-finishes.js'
import { createCar } from '../public/cars.js'
import { createLuxeed } from '../public/luxeed.js'
import { createMaextro } from '../public/maextro.js'
import { createV9 } from '../public/v9.js'
import { suitGeometry } from '../public/runner-suit.js'
import { characters } from '../public/characters.js'

const vehicles = [createCar, createLuxeed, createMaextro, createV9]
const actors = vehicles.map((_, i) => createRunner(i))
const camera = new T.PerspectiveCamera(67, 1, 0.12, 100)
camera.position.set(0, 1.6, 5)
const cabin = (car) => car.root.getObjectByProperty('material', upholstery)
const joint = (person, name) => person.skeleton.getBoneByName(name)

function party(id) {
  const players = actors.map((_, index) => ({ index, id: 'p' + index, car: id, alive: true }))
  const car = { id, driver: 'p0', passengers: ['p1', 'p2', 'p3'], steer: 0 }
  return { players, cars: [car] }
}

const ray = new T.Raycaster()
const point = new T.Vector3()

// Project extreme rendered vertices from the roof, side and both raked
// screens. From outside the car, its skin must be hit before the person.
function checkEnclosure(interior, person, seat) {
  const shell = interior.parent.children.filter((mesh) => mesh !== interior)
  const directions = [
    new T.Vector3(0, 1, 0),
    new T.Vector3(seat % 2 === 0 ? -1 : 1, 0, 0),
    new T.Vector3(0, 0.55, -1).normalize(),
    new T.Vector3(0, 0.55, 1).normalize(),
  ]
  const tips = directions.map(() => new T.Vector3())
  const depths = directions.map(() => -Infinity)
  for (const i of new Set(person.geometry.index.array)) {
    person.getVertexPosition(i, point).applyMatrix4(person.matrixWorld)
    for (const [k, direction] of directions.entries()) {
      const projection = point.dot(direction)
      if (projection > depths[k]) {
        depths[k] = projection
        tips[k].copy(point)
      }
    }
  }
  for (const [k, direction] of directions.entries()) {
    ray.ray.origin.copy(tips[k]).addScaledVector(direction, 5)
    ray.ray.direction.copy(direction).negate()
    ray.far = 4.995
    assert.ok(ray.intersectObjects(shell, false).length, 'seat ' + seat + ' outside view ' + k)
  }
}

// Seat spacing and steering-wheel hubs from the four cockpit meshes.
for (const [id, [model, x, front, rear, cx, cy, cz, radius, aspect, rake]] of [
  ['M9', 0.432, 0.02, 0.908, -0.433, 1.126, -0.613, 0.168, 1, 0.285],
  ['S7', 0.398, 0.043, 1.129, -0.392, 0.921, -0.652, 0.164, 0.842, 0.26],
  ['S800', 0.44, -0.204, 1.119, -0.435, 0.932, -0.561, 0.175, 1, 0.31],
  ['V9', 0.444, -0.039, 1.004, -0.427, 1.133, -0.685, 0.168, 0.91, 0.27],
].entries()) {
  test(model + ' occupants stay inside the actual body and grip its steering rim at both locks', () => {
    const cars = []
    const car = (cars[id] = vehicles[id](id))
    const crew = createCarCrew(cars, actors)
    const state = party(id)
    const interior = cabin(car)
    const left = []
    for (const steer of [-1, 0, 1]) {
      state.cars[0].steer = steer
      crew.update(state, camera, 2 + steer)
      car.root.updateMatrixWorld(true)
      assert.equal(interior.children.length, 4)
      for (const [seat, person] of interior.children.entries()) {
        assert.equal(person.material, actors[seat].suit.material)
        assert.equal(person.geometry.attributes.finish, suitGeometry(1).attributes.finish)
        assert.ok(person.geometry.index.count < suitGeometry(1).index.count)
        assert.equal(person.geometry.groups.length, 0)
        assert.ok(person.material.depthTest && person.material.depthWrite)
        const hip = person.position
        assert.equal(hip.x, seat % 2 ? x : -x)
        const offset = (seat < 2 ? front : rear) - hip.z
        assert.ok(offset > 0.19 && offset < 0.34)
        ray.ray.origin.copy(hip).y += 0.12
        ray.ray.direction.set(0, -1, 0)
        ray.far = 0.2
        const cushion = ray.intersectObject(interior, false)[0]
        assert.ok(cushion && Math.abs(cushion.point.y - hip.y) < 0.072, 'hip meets seat ' + seat)
        checkEnclosure(interior, person, seat)
      }
      const driver = interior.children[0]
      for (const side of ['L', 'R']) {
        const palm = joint(driver, 'palm' + side)
        const grip = palm.getWorldPosition(new T.Vector3())
        assert.ok(Math.abs(Math.hypot(grip.x - cx, (grip.y - cy) / aspect) - radius) < 1e-6)
        assert.ok(Math.abs(grip.z - cz + (grip.y - cy) * rake) < 1e-6)
        if (side === 'L') left.push(grip.y)
        ray.ray.origin.copy(grip)
        ray.ray.direction.set(0, 0, -1)
        ray.far = 0.026
        assert.ok(ray.intersectObjects(interior.parent.children, false).length, 'grip touches physical rim')
        const wrist = new T.Vector3(0, 0.005, 0.076).applyQuaternion(palm.quaternion).add(palm.position)
        const sleeve = joint(driver, 'sleeve' + side)
        const end = new T.Vector3(0, -0.275, 0).applyQuaternion(sleeve.quaternion).add(sleeve.position)
        assert.ok(end.distanceTo(wrist) < 1e-5)
      }
    }
    assert.ok(left[0] < left[1] && left[1] < left[2])
  })
}

test('seats follow character changes without letting large heads or shoulders through the bodywork', () => {
  for (const [id, vehicle] of vehicles.entries()) {
    const cars = []
    const car = (cars[id] = vehicle(id))
    const crew = createCarCrew(cars, actors)
    const state = party(id)
    const interior = cabin(car)
    for (const character of [...characters, { id: undefined }]) {
      for (const p of state.players) p.character = character.id
      crew.update(state, camera, 1)
      car.root.updateMatrixWorld(true)
      assert.equal(interior.children.length, 4)
      for (const [seat, person] of interior.children.entries()) {
        assert.equal(person.geometry.attributes.position, suitGeometry(1, character.id).attributes.position)
        checkEnclosure(interior, person, seat)
      }
    }
  }
})

test('driver promotion, regrouping, visibility, distant windows and preview clear leave one seat per player', () => {
  const cars = Array.from({ length: 8 }, (_, i) => vehicles[i % 4](i))
  const crew = createCarCrew(cars, actors)
  const state = party(0)
  const [car] = state.cars
  const view = camera.clone()
  const interior = cabin(cars[0])
  const count = () => cars.reduce((total, car) => total + cabin(car).children.length, 0)
  crew.update(state, view, 0)
  const [oldDriver, next, rear] = interior.children
  assert.equal(count(), 4)
  assert.equal(oldDriver.geometry, next.geometry)
  const near = oldDriver.geometry
  state.players[0].car = null
  car.driver = car.passengers.shift()
  crew.update(state, view, 1)
  assert.equal(count(), 3)
  assert.equal(oldDriver.parent, null)
  assert.equal(next.position.x, -0.432)
  assert.ok(rear.position.x > 0 && rear.position.z < 0)

  state.players[1].car = 7
  state.players[2].alive = false
  state.players[3].flight = 'plane'
  state.cars.push({ id: 7, driver: 'p1' }, { id: 8, driver: 'p0' })
  crew.update(state, view, 2)
  assert.equal(count(), 1)
  assert.equal(next.parent, cabin(cars[7]))
  assert.equal(next.position.x, -0.444)
  cars[7].update(0.5, 18, 1, true, view)
  assert.notEqual(next.parent.parent.rotation.z, 0)
  view.position.z = 18
  crew.update(state, view, 3)
  assert.ok(next.geometry.index.count < near.index.count)
  view.position.z = 42
  cars[7].update(0, 0, 0, true, view)
  crew.update(state, view, 4)
  assert.equal(count(), 0)
  view.position.z = 5
  cars[7].update(0, 0, 0, true, view)
  crew.update(state, view, 5)
  assert.equal(next.geometry, near)
  assert.equal(count(), 1)
  cars[7].root.visible = false
  crew.update(state, view, 6)
  assert.equal(count(), 0)
  cars[7].root.visible = true
  crew.update(state, view, 7)
  assert.equal(next.parent, cabin(cars[7]))
  crew.clear()
  assert.equal(count(), 0)
  assert.equal(next.visible, false)
  crew.update(state, view, 8)
  assert.equal(next.parent, cabin(cars[7]))
  crew.update({ players: [], cars: [] }, view, 9)
  assert.equal(count(), 0)
})

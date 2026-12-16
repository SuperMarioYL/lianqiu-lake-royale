import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Object3D, PerspectiveCamera, Raycaster, Triangle, Vector3 } from 'three'
import { createFerry } from '../public/sky-ferry.js'
import { BOARD_TIME, carrierAt, exitTime, FERRY_PERIOD, rampPosition } from '../public/airborne.js'
import { dusk } from '../public/daylight.js'
import { wetness } from '../public/rainlight.js'

const ferry = createFerry()
const root = ferry.root
const meshes = []
root.traverse((o) => {
  if (o.isMesh) meshes.push(o)
})
root.updateMatrixWorld(true)

test('the high-wing ferry has normalized panels and a bounded draw count', () => {
  const bounds = new Box3().setFromObject(root, true),
    size = bounds.getSize(new Vector3())
  assert.ok(size.x > 28 && size.x < 30 && size.z > 22 && size.z < 24)
  assert.ok(bounds.min.y < -0.8 && bounds.max.y > 6)
  assert.ok(meshes.length <= 13)
  let faces = 0
  const tri = new Triangle(),
    normal = new Vector3()
  for (const mesh of meshes) {
    const { attributes, index } = mesh.geometry
    assert.ok(!mesh.castShadow, 'a moving plane must not bake into the cached terrain shadow')
    for (let i = 0; i < attributes.position.count; i++) {
      normal.fromBufferAttribute(attributes.normal, i)
      assert.ok(Math.abs(normal.length() - 1) < 0.0002, mesh.name + ' normal ' + i)
    }
    for (let i = 0; i < index.count; i += 3) {
      tri.a.fromBufferAttribute(attributes.position, index.getX(i))
      tri.b.fromBufferAttribute(attributes.position, index.getX(i + 1))
      tri.c.fromBufferAttribute(attributes.position, index.getX(i + 2))
      assert.ok(tri.getArea() > 1e-9, mesh.name + ' triangle ' + i / 3)
      faces++
    }
  }
  assert.ok(faces < 36000)
})

test('the distant ferry drops cabin detail but keeps the airframe and running lights', () => {
  const camera = new PerspectiveCamera()
  const lod = root.children.find((m) => m.isLOD)
  const visibleAt = (distance) => {
    camera.position.z = distance
    camera.updateMatrixWorld()
    lod.update(camera)
    const visible = []
    root.traverseVisible((m) => {
      if (m.isMesh) visible.push(m.name)
    })
    return visible
  }
  const far = visibleAt(226)
  assert.ok(far.includes('云梭 07 · paint'))
  assert.ok(far.includes('云梭 07 · beacon'))
  assert.ok(!far.includes('云梭 07 · cabin'))
  assert.ok(visibleAt(14).includes('云梭 07 · cabin'))
})

test('the sixteen boarding positions, shoulders and departure route fit the actual open ramp', () => {
  const plane = new Object3D(),
    p = new Vector3()
  const down = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 2)
  for (const t of [0, 0.39 * FERRY_PERIOD, 0.58 * FERRY_PERIOD, 0.88 * FERRY_PERIOD]) {
    const frame = carrierAt(t)
    plane.position.set(frame.x, frame.y, frame.z)
    plane.rotation.set(0, -frame.yaw, frame.roll, 'YXZ')
    for (let index = 0; index < 16; index++) {
      for (const remaining of [BOARD_TIME, exitTime(index) * 0.5, 0]) {
        const world = rampPosition(frame, index, remaining)
        p.set(world.x, world.y, world.z)
        plane.worldToLocal(p)
        assert.ok(Math.abs(p.y) < 1e-6)
        if (!remaining) {
          assert.ok(Math.abs(p.z - 9.6) < 0.04)
          continue
        }
        down.ray.origin.copy(p)
        down.ray.origin.y += 1
        const hit = down.intersectObjects(meshes, false)[0]
        assert.ok(hit && Math.abs(hit.point.y) < 0.02, 'boarding floor at ' + p.toArray())
      }
    }
  }
  // Sweep the entire cutout up to 2.6 m. A blocked head or a stray cap on
  // the rear loft would disappear from view when approached from the side.
  const corridor = new Box3(new Vector3(-0.93, 0.051, 2.2), new Vector3(0.93, 2.6, 14.1))
  const tri = new Triangle()
  for (const mesh of meshes) {
    const {
      index,
      attributes: { position },
    } = mesh.geometry
    const at = (p, i) => p.fromBufferAttribute(position, index.getX(i)).applyMatrix4(mesh.matrixWorld)
    for (let j = 0; j < index.count; j += 3) {
      at(tri.a, j)
      at(tri.b, j + 1)
      at(tri.c, j + 2)
      assert.ok(!corridor.intersectsTriangle(tri), mesh.name + ' blocks the aisle at ' + j / 3)
    }
  }
})

test('propellers follow absolute time while window light and the exit cue adapt independently', () => {
  const blades = meshes.filter((m) => m.name.endsWith('桨叶'))
  assert.equal(blades.length, 2)
  assert.equal(blades[0].geometry, blades[1].geometry)
  const exit = root.getObjectByName('云梭 07 · exit').material
  const windows = root.getObjectByName('云梭 07 · windows').material
  const previous = dusk.value
  try {
    dusk.value = 0
    ferry.update(0.4, BOARD_TIME)
    const a = blades[0].rotation.z
    const cabin = windows.emissive.clone()
    const signal = exit.color.clone()
    dusk.value = 1
    ferry.update(0.81, 0)
    assert.notEqual(a, blades[0].rotation.z)
    assert.equal(blades[0].rotation.z, -blades[1].rotation.z)
    assert.ok(windows.emissive.r > cabin.r)
    assert.ok(exit.color.g < signal.g)
    ferry.update(0.4, BOARD_TIME)
    assert.equal(a, blades[0].rotation.z)
  } finally {
    dusk.value = previous
    ferry.update(0)
  }
})

test('six windshield openings look through the shell into the flight deck', () => {
  const glass = root.getObjectByName('云梭 07 · glass')
  const cockpit = root.getObjectByName('云梭 07 · cabin')
  assert.ok(glass.material.transparent && glass.material.opacity < 0.8)
  const ray = new Raycaster(new Vector3(), new Vector3(0, 0, 1), 0, 6)
  for (const side of [-1, 1]) {
    for (const x of [0.43, 1.15, 1.58]) {
      ray.ray.origin.set(x * side, 2.414, -13)
      const [pane, inside] = ray.intersectObjects(meshes, false)
      assert.ok(pane?.object === glass)
      assert.ok(inside?.object === cockpit)
      assert.ok(inside.distance - pane.distance > 0.8)
    }
  }
})

test('weather changes the airframe finish without swapping materials or wetting the cabin', () => {
  const paint = root.getObjectByName('云梭 07 · paint')
  const glass = root.getObjectByName('云梭 07 · glass').material
  const cabin = root.getObjectByName('云梭 07 · cabin').material
  const { uv, position } = paint.geometry.attributes
  assert.equal(uv.count, position.count)
  assert.ok(uv.array.every((x) => x >= 0 && x <= 1))
  const skin = paint.material
  assert.ok(
    skin.map && skin.bumpMap && skin.bumpMap === skin.roughnessMap && skin.bumpMap === skin.metalnessMap,
  )
  const previous = wetness.value
  try {
    wetness.value = 0
    ferry.update(0)
    const dry = skin.roughness,
      deck = cabin.roughness,
      windshield = glass.roughness
    const version = skin.version
    wetness.value = 1
    ferry.update(1)
    assert.ok(skin.roughness < dry && glass.roughness < windshield)
    assert.equal(cabin.roughness, deck)
    assert.equal(paint.material, skin)
    assert.equal(skin.version, version)
  } finally {
    wetness.value = previous
    ferry.update(0)
  }
})

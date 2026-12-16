import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Matrix4, PerspectiveCamera, Scene, Triangle, Vector3 } from 'three'
import { DROP_LAND, DROP_PERIOD } from '../public/challenges.js'
import { dusk } from '../public/daylight.js'
import { anchors, caseTop, hoistBase, nacelles } from '../public/drop-model.js'
import { supplySpec, supplyTiers } from '../public/supplies.js'
import { createSupplyDrops } from '../public/supply-drop.js'
import { groundY, obstacles } from '../public/world.js'
import { Deliveries } from '../server/delivery.js'

const site = { id: 0, x: 4, y: 3.65, z: -2, claimedAt: null }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + ' vs ' + b)

function fixture() {
  const scene = new Scene(),
    camera = new PerspectiveCamera()
  camera.position.copy(site).add(new Vector3(4, 1.66, 6))
  const fx = createSupplyDrops(scene)
  const [root] = scene.children
  const [craft, box, marker] = root.children
  const cable = craft.getObjectByName('巡回空投 · 吊缆')
  const fans = craft.getObjectByName('巡回空投 · 风扇')
  function draw(t, drops = [site]) {
    fx.update(t, camera, drops)
    scene.updateMatrixWorld()
    const visible = []
    scene.traverseVisible((m) => {
      if (m.isMesh) visible.push(m)
    })
    return visible
  }
  return { fx, scene, camera, root, craft, box, marker, cable, fans, draw }
}

test('the package descends on four lines, meets the supplied floor, and detaches before the vertical climb', () => {
  const { craft, box, cable, fans, draw } = fixture()
  let previous = Infinity
  const world = new Vector3()
  for (const t of [0, 6, 10, DROP_LAND - 0.1, DROP_LAND]) {
    draw(t)
    box.getWorldPosition(world)
    near(world.x, site.x)
    near(world.z, site.z)
    assert.ok(world.y < previous)
    previous = world.y
    const envelope = new Box3().setFromObject(box, true)
    near(envelope.min.y, world.y)
    assert.ok(craft.visible && box.visible && cable.visible)
    const line = new Box3().setFromObject(cable, true)
    if (t >= 6) near(line.min.y, envelope.max.y)
    if (t === 0) assert.ok(world.y > site.y + 60)
  }
  near(previous, site.y)
  const top = new Box3().setFromObject(craft.children[0], true)
  assert.ok(top.min.y > site.y + 3)
  const length = cable.scale.y
  const before = fans.instanceMatrix.array.slice()
  draw(DROP_LAND + 0.3)
  assert.ok(cable.scale.y > 0 && cable.scale.y < length)
  assert.notDeepEqual(fans.instanceMatrix.array, before)
  let high = 0
  for (const t of [0.8, 2, 4, 5.8]) {
    draw(DROP_LAND + t)
    assert.ok(!cable.visible && craft.visible && box.visible)
    craft.getWorldPosition(world)
    near(world.x, site.x)
    near(world.z, site.z)
    assert.ok(world.y > high)
    high = world.y
    near(box.getWorldPosition(world).y, site.y)
  }
  assert.ok(high > site.y + 60)
  draw(DROP_LAND + 6)
  assert.ok(!craft.visible && box.visible)
})

test('claim time suppresses the package immediately and controls a single short celebration even on late join', () => {
  const { draw, craft, box, marker } = fixture()
  const early = { ...site, claimedAt: DROP_LAND }
  draw(DROP_LAND, [early])
  assert.ok(craft.visible && !box.visible && marker.visible)
  const claimed = { ...site, claimedAt: 32.17 }
  const u = marker.material.uniforms
  assert.deepEqual(draw(32.17, [claimed]), [marker])
  near(u.sinceClaim.value, 0)
  draw(32.88, [claimed])
  near(u.sinceClaim.value, 0.71)
  assert.deepEqual(draw(33.8, [claimed]), [])
  assert.deepEqual(fixture().draw(62, [claimed]), [])
})

test('out of order updates and a new epoch reuse the slots without leaving an old model or a stale ring', () => {
  const { draw, scene, root, box, marker, fx } = fixture()
  const rows = [{ ...site, id: 2, x: 1 }, site, { ...site, id: 1, x: 8 }]
  draw(22, rows)
  for (const row of rows) {
    const other = scene.children[row.id]
    assert.ok(other.visible && other.position.equals(row))
    assert.equal(other.children[1].children[0].geometry, box.children[0].geometry)
  }
  draw(DROP_PERIOD - 0.1, [{ ...site, claimedAt: DROP_PERIOD - 0.15 }])
  assert.ok(!box.visible && marker.visible)
  assert.deepEqual(draw(DROP_PERIOD, rows), [])
  const next = { ...site, x: -3, y: 1.75, z: 8 }
  draw(0, [next])
  assert.ok(root.position.equals(next) && box.visible && box.position.y > 60)
  assert.equal(marker.material.uniforms.sinceClaim.value, -1)
  assert.equal(scene.children.filter((o) => o.visible).length, 1)
  fx.clear()
  assert.ok(scene.children.every((o) => !o.visible))
  assert.deepEqual(draw(8, []), [])
})

test('the foreground fades, the night lights brighten, and distant views submit less geometry', () => {
  const { draw, camera, box, cable, marker } = fixture()
  const original = dusk.value
  try {
    dusk.value = 0
    const close = draw(12)
    const strength = box.children[1].material.color.r
    const shell = box.children[0].geometry
    assert.ok(close.length <= 7)
    dusk.value = 1
    draw(12)
    assert.ok(box.children[1].material.color.r > strength)
    assert.equal(marker.material.depthWrite, false)
    assert.equal(marker.material.depthTest, true)
    camera.position.copy(site).y += 0.66
    draw(12)
    assert.equal(box.visible, false)
    camera.position.copy(site).y += 1.67
    draw(12)
    assert.equal(cable.visible, false)
    camera.position.copy(site).x += 80
    const far = draw(12)
    assert.ok(far.length <= 4)
    assert.ok(far.reduce((n, m) => n + m.geometry.index.count / 3, 0) < 1000)
    assert.notEqual(box.children[0].geometry, shell)
    assert.equal(draw(50).length, 2)
    camera.position.copy(site).x += 5
    draw(50)
    assert.equal(box.children[0].geometry, shell)
    camera.position.x += 500
    assert.deepEqual(draw(10), [])
  } finally {
    dusk.value = original
  }
})

test('the fixed frame clears the turning fans, with no degenerate shell triangles', () => {
  const { craft, draw } = fixture()
  const tri = new Triangle(),
    center = new Vector3(),
    closest = new Vector3()
  for (const tier of supplyTiers)
    for (const mesh of draw(12, [{ ...site, tier }])) {
      const g = mesh.geometry
      if (!g.attributes.normal) continue
      const at = (v, j) => v.fromBufferAttribute(g.attributes.position, g.index.getX(j))
      for (let j = 0; j < g.index.count; j += 3) {
        at(tri.a, j)
        at(tri.b, j + 1)
        at(tri.c, j + 2)
        assert.ok(tri.getArea() > 1e-10, mesh.name)
        if (mesh !== craft.children[0]) continue
        const { a, b, c } = tri
        if (Math.max(a.y, b.y, c.y) < -0.035 || Math.min(a.y, b.y, c.y) > 0.05) continue
        for (const [x, z] of nacelles) {
          if ([a, b, c].every((p) => Math.hypot(p.x - x, p.z - z) < 0.15)) continue
          tri.closestPointToPoint(center.set(x, 0, z), closest)
          assert.ok(Math.hypot(closest.x - x, closest.z - z) > 0.493, 'fixed structure intersects fan')
        }
      }
    }
})

test('light pools follow the shared outdoor clearings without adding a collision object', () => {
  const previous = obstacles.length
  const { draw, camera, scene } = fixture()
  const sim = new Deliveries()
  const point = new Vector3()
  for (let epoch = 0; epoch < 8; epoch++) {
    sim.step({ players: [] }, (epoch * DROP_PERIOD + 37) * 1000)
    for (const drop of sim.drops) {
      camera.position.copy(drop).x += 6
      draw(sim.phase, sim.drops)
      const marker = scene.children[drop.id].children[2]
      const radius = marker.material.uniforms.padRadius.value
      assert.ok(radius * marker.scale.x <= 2.551)
      const { position, floorY } = marker.geometry.attributes
      for (let i = 0; i < position.count && position.getZ(i) === 0; i++) {
        const u = position.getX(i),
          v = position.getY(i)
        if (Math.hypot(u, v) > radius) continue
        point.set(u, floorY.getX(i), v).applyMatrix4(marker.matrixWorld)
        const gap = point.y - groundY(point.x, point.z, drop.y)
        assert.ok(gap > 0.03 && gap < 0.06)
      }
    }
  }
  assert.equal(obstacles.length, previous)
})

test('all three physical sizes meet the same floor, with a continuous line between every socket and lid anchor', () => {
  const { box, craft, cable, marker, draw } = fixture()
  const matrix = new Matrix4()
  let previousVolume = 0
  for (const tier of supplyTiers) {
    const { scale } = supplySpec(tier)
    for (const t of [0, 9.6, DROP_LAND]) {
      draw(t, [{ ...site, tier, yaw: 0 }])
      const bounds = new Box3().setFromObject(box, true)
      const size = bounds.getSize(new Vector3())
      const center = bounds.getCenter(new Vector3())
      near(center.x, site.x)
      near(center.z, site.z)
      near(size.y, caseTop * scale)
      near(marker.scale.y, scale)
      near(marker.material.uniforms.boxScale.value, scale)
      for (const [i, [x, z]] of anchors.entries()) {
        cable.getMatrixAt(i, matrix)
        matrix.premultiply(cable.matrixWorld)
        const top = new Vector3(x, hoistBase, z).applyMatrix4(craft.matrixWorld)
        const bottom = new Vector3(x, caseTop, z).applyMatrix4(box.matrixWorld)
        near(new Vector3(0, 0, 0).applyMatrix4(matrix).distanceTo(top), 0)
        near(new Vector3(0, -1, 0).applyMatrix4(matrix).distanceTo(bottom), 0)
        near(bottom.y, bounds.max.y)
        assert.ok(top.y > bottom.y)
      }
      if (t === DROP_LAND) {
        near(bounds.min.y, site.y)
        const volume = size.x * size.y * size.z
        assert.ok(volume > previousVolume * 1.8, tier + ' should be visibly larger than its predecessor')
        previousVolume = volume
      }
    }
  }
})

test('a stationary slot changes case, courier, lights and claim animation together, and restores the unscaled gold fallback', () => {
  const { root, box, craft, marker, draw, scene } = fixture()
  const first = new Map()
  const { rank, accent, sinceClaim } = marker.material.uniforms
  for (const tier of [...supplyTiers, ...supplyTiers]) {
    const spec = supplySpec(tier)
    const row = { ...site, tier }
    draw(12, [row])
    assert.equal(root.userData.tier, tier)
    assert.equal(rank.value, spec.rank)
    assert.equal('#' + accent.value.getHexString(), spec.color)
    const shell = box.children[0].geometry,
      logo = box.children[1].geometry,
      aircraft = craft.children[0].geometry
    const geometry = [shell, logo, aircraft]
    draw(30.19, [{ ...row, claimedAt: 30 }])
    assert.ok(!box.visible && marker.visible)
    near(sinceClaim.value, 0.19)
    assert.equal(rank.value, spec.rank)
    const count = marker.geometry.drawRange.count
    if (first.has(tier)) {
      geometry.forEach((g, i) => assert.equal(g, first.get(tier).geometry[i]))
      assert.equal(count, first.get(tier).count)
    } else {
      for (const other of first.values()) {
        assert.notDeepEqual(logo.attributes.position.array, other.geometry[1].attributes.position.array)
        assert.notDeepEqual(shell.attributes.color.array, other.geometry[0].attributes.color.array)
        assert.notDeepEqual(aircraft.attributes.color.array, other.geometry[2].attributes.color.array)
        assert.ok(count > other.count)
      }
      first.set(tier, { geometry, count })
    }
  }
  draw(12)
  assert.equal(box.children[0].geometry, first.get('storage').geometry[0])
  assert.equal(box.scale.x, 1)
  assert.equal(marker.scale.x, 1)
  assert.equal(sinceClaim.value, -1)
  assert.equal(scene.children.length, 3)
})

test('a custom tour heading updates the pavement sample and live data restores the slot heading', () => {
  const { root, marker, draw } = fixture()
  const floor = marker.geometry.attributes.floorY
  const drop = { ...site, tier: 'ascend', yaw: 0 }
  draw(20, [drop])
  near(root.rotation.y, 0)
  const version = floor.version
  draw(20.4, [drop])
  assert.equal(floor.version, version)
  draw(21, [{ ...drop, yaw: -1.1 }])
  near(root.rotation.y, -1.1)
  assert.ok(floor.version > version)
  draw(22, [{ ...site, tier: 'ascend' }])
  near(root.rotation.y, 0.34)
  assert.ok(floor.version >= version + 2)
})

test('a three-tier rotation shares buffers across slots and retains each far colour and silhouette', () => {
  const { scene, draw, camera } = fixture()
  const rows = supplyTiers.map((tier, id) => ({ ...site, tier, id, yaw: 0, x: site.x + id * 3 }))
  const shells = new Map()
  function inspect(far) {
    const visible = draw(12, rows)
    assert.ok(visible.length <= (far ? 4 : 7) * 3)
    for (const row of rows) {
      const [, box, marker] = scene.children[row.id].children
      const mesh = box.children[0]
      const { scale, rank, color } = supplySpec(row.tier)
      assert.equal(marker.material.uniforms.rank.value, rank)
      assert.equal('#' + marker.material.uniforms.accent.value.getHexString(), color)
      near(box.scale.x, scale)
      if (!far) shells.set(row.tier, mesh.geometry)
      else {
        const reference = shells.get(row.tier)
        assert.notEqual(mesh.geometry, reference)
        mesh.geometry.computeBoundingBox()
        reference.computeBoundingBox()
        const size = mesh.geometry.boundingBox.getSize(new Vector3())
        const normal = reference.boundingBox.getSize(new Vector3())
        assert.ok(Math.abs(size.x / normal.x - 1) < 0.05)
        near(size.y, normal.y)
      }
    }
  }
  inspect(false)
  camera.position.set(site.x, site.y + 2, site.z + 80)
  inspect(true)
  for (const row of rows) row.tier = supplyTiers[(row.id + 1) % 3]
  inspect(true)
  camera.position.z = site.z + 6
  draw(12, rows)
  for (const row of rows)
    assert.equal(scene.children[row.id].children[1].children[0].geometry, shells.get(row.tier))
})

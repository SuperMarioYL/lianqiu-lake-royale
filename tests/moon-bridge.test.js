import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Ray, Raycaster, Scene, Triangle, Vector3 } from 'three'
import { buildBridges } from '../public/bridges.js'
import { moonAprons, moonBridge, moonOpening, moonSoffit, moonZ, slabDepth } from '../public/viaduct.js'
import { bridgeHeight, deckBounds, deckY, isLake } from '../public/lake.js'
import { buildings, touches } from '../public/footprints.js'
import { free, groundY, trace } from '../public/world.js'
import { edgeDistance2, streets, trackPoint } from '../public/paths.js'
import { stepPlayer } from '../public/motion.js'
import { trainView } from '../public/viewpoints.js'

const scene = new Scene()
buildBridges(scene)
scene.updateMatrixWorld()
const group = scene.children.find((g) => g.name.endsWith(moonBridge.name))
const deck = group.children.find((m) => m.name.endsWith('铺装'))
const { from, to } = deckBounds(moonBridge)
const at = (x) => bridgeHeight(moonBridge, x)

test('the blue arch keeps its feet and the level deck clears both banks', () => {
  assert.equal(at(from), 0)
  assert.equal(at(to), 0)
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0))
  const footing = new Raycaster(new Vector3(), new Vector3(0, 0, -1), 0, 5)
  for (const s of [-1, 1]) {
    footing.ray.origin.set(30.87 * s, 0, 9)
    assert.ok(footing.intersectObject(group).length)
  }
  for (let i = 0; i <= (to - from) * 8; i++) {
    const x = from + i / 8
    const z = moonZ(x)
    const height = at(x)
    if (Math.abs(x) <= 31) {
      assert.equal(z, 0)
      assert.equal(height, 5.6)
    }
    if (isLake(x, z)) assert.equal(height, 5.6)
    assert.ok(Math.abs(at(x + 0.05) - height) < 0.012)
    for (const side of [-1, 1]) {
      const rail = z + side * (moonBridge.d / 2 + 0.06)
      for (const lot of buildings) {
        if (Math.abs(x - lot.extent.x) > lot.extent.w / 2 + 1) continue
        assert.ok(!touches(lot.ring, x, rail, 1), 'facade clearance near ' + x)
      }
    }
    if (i % 4 !== 0) continue
    for (const offset of [-5.4, 0, 5.4]) {
      ray.ray.origin.set(x, 8, z + offset)
      const hit = ray.intersectObject(deck)[0]
      assert.ok(hit && Math.abs(hit.point.y - height - 0.022) < 0.001)
    }
  }
})

test('both landings reach existing streets on foot, above the two lower paths', () => {
  for (const [i, points] of moonAprons.entries()) {
    const [x, z] = points.at(-1)
    const street = streets[i === 0 ? 115 : 18]
    assert.ok(street.segments.some((e) => edgeDistance2(e, x, z) < 0.01))
    for (const way of [points, points.toReversed()]) {
      const p = { x: way[0][0], z: way[0][1], y: 0, air: false, vy: 0 }
      for (const [u, v] of way.slice(1)) {
        const dx = u - p.x,
          dz = v - p.z
        stepPlayer(
          p,
          { forward: 1, strafe: 0, yaw: Math.atan2(dx, -dz) },
          'play',
          0,
          Math.hypot(dx, dz) / 5.4,
        )
        assert.ok(Math.hypot(p.x - u, p.z - v) < 1e-5)
        assert.equal(p.y, 0)
        assert.equal(p.air, false)
      }
    }
  }
})

test('walkers and low cameras pass under the railings without snapping onto the deck', () => {
  const ray = new Raycaster(new Vector3(), new Vector3(0, 1, 0))
  for (const x of [-50, -47.9, -45, 39, 42, 46.8, 47.8, 53, 55]) {
    const z = moonZ(x)
    assert.ok(moonOpening(x, z))
    assert.equal(groundY(x, z, 0), 0)
    assert.equal(groundY(x, z), at(x))
    assert.equal(moonSoffit(x), deckY(x, z) - slabDepth)
    ray.ray.origin.set(x, 0.1, z)
    const hit = ray.intersectObject(group)[0]
    assert.ok(hit && Math.abs(hit.point.y - moonSoffit(x)) < 0.003)
    assert.ok(Math.abs(trace(x, 0.1, z, 0, 1, 0, 10) + 0.1 - hit.point.y) < 0.004)
    for (const dir of [-1, 1]) {
      const start = z - dir * 9
      assert.equal(trace(x, 1.65, start, 0, 0, dir, 18), 18)
      for (const dt of [1 / 30, 0.12]) {
        const p = { x, z: start, y: 0, vy: 0, air: false }
        for (let i = 0; i < Math.ceil(18 / (5.4 * dt)); i++) {
          const input = {
            forward: 1,
            strafe: 0,
            yaw: dir === 1 ? Math.PI : 0,
            jump: i === Math.floor(6 / (5.4 * dt)),
          }
          stepPlayer(p, input, 'play', i * dt, dt)
          assert.ok(Math.abs(p.z - start - dir * (i + 1) * dt * 5.4) < 1e-6)
          assert.ok(p.y >= 0 && p.y <= 1.23 && p.y + 1.91 < moonSoffit(x))
          assert.ok(free(p.x, p.z, 0.46, p.y))
        }
        assert.equal(p.y, 0)
      }
    }
  }
})

test('a complete carriage and its following camera clear the curved southern approach', () => {
  const triangles = []
  for (const mesh of group.children) {
    const {
      index,
      attributes: { position },
    } = mesh.geometry
    const point = (i) =>
      new Vector3().fromBufferAttribute(position, index.getX(i)).applyMatrix4(mesh.matrixWorld)
    for (let i = 0; i < index.count; i += 3) {
      const tri = [point(i), point(i + 1), point(i + 2)]
      if (tri.every((v) => v.x < 40) || tri.every((v) => v.x > 54) || tri.every((v) => v.y > 11)) continue
      triangles.push(new Triangle(...tri))
    }
  }
  const box = new Box3(new Vector3(-6.05, 0.01, -1.55), new Vector3(6.05, 4.1, 1.55))
  const local = new Triangle()
  let crossing = 0
  for (let i = 0; i <= 750; i++) {
    const s = 1620 + i / 10
    const a = trackPoint(s - 4.3),
      b = trackPoint(s + 4.3)
    const x = (a.x + b.x) / 2,
      z = (a.z + b.z) / 2
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const c = (b.x - a.x) / length,
      d = (b.z - a.z) / length
    if (moonOpening(x, z)) crossing++
    for (const tri of triangles) {
      for (const k of ['a', 'b', 'c']) {
        const u = tri[k].x - x,
          v = tri[k].z - z
        local[k].set(c * u + d * v, tri[k].y, c * v - d * u)
      }
      assert.ok(!box.intersectsTriangle(local), 'carriage hits approach at ' + s)
    }
  }
  assert.ok(crossing > 100 && triangles.length > 100)
  const ray = new Ray(),
    hit = new Vector3()
  for (let i = 0; i <= 640; i++) {
    const s = 1580 + i / 4
    const [x, y, z, u, v, w] = trainView(s)
    const p = trackPoint(s)
    for (const target of [
      [p.x, 1.9, p.z],
      [u, v, w],
      [p.x, 3.902, p.z],
    ]) {
      ray.origin.set(x, y, z)
      ray.direction.set(...target).sub(ray.origin)
      const length = ray.direction.length()
      ray.direction.normalize()
      for (const t of triangles) {
        if (ray.intersectTriangle(t.a, t.b, t.c, false, hit)) assert.ok(hit.distanceTo(ray.origin) > length)
      }
    }
  }
})

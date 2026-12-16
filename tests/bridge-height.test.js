import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Scene, Triangle, Vector3, Raycaster } from 'three'
import {
  bridges,
  bridgeAt,
  bridgeHeight,
  deckBounds,
  deckY,
  tramOpening,
  tramSoffit,
  tramSpan,
} from '../public/lake.js'
import { avenueZ, trackPoint } from '../public/paths.js'
import { stepPlayer } from '../public/motion.js'
import { buildBridges } from '../public/bridges.js'

const b = bridges.find((bridge) => bridge.bend)
const { from, to } = deckBounds(b)
const at = (x) => bridgeHeight(b, x)
const scene = new Scene()
const bridgeLimit = buildBridges(scene)
scene.updateMatrixWorld(true)
const group = scene.children.find((g) => g.name.endsWith(b.name))

test('the trailing lens stops at the projecting shoulder on both sides of the portal', () => {
  for (const side of [-1, 1]) {
    const eye = new Vector3(114.2, 1.6, avenueZ(114.2) + side * 13.5)
    const lens = new Vector3(112.8, 5.5, avenueZ(112.8) + side * 13.1)
    const length = eye.distanceTo(lens)
    const direction = lens.sub(eye).normalize()
    const hit = new Raycaster(eye, direction).intersectObject(group)[0]
    assert.ok(hit && hit.distance < length)
    assert.ok(Math.abs(bridgeLimit(eye, direction, length) - hit.distance) < 1e-5)
    assert.equal(bridgeLimit(eye, direction, 1), 1)
  }
})

test('the level tram and both approach ramps share one continuous upper pavement', () => {
  assert.equal(b.w, 150)
  assert.equal(at(b.x), 7.2)
  assert.ok(from < b.x - b.w / 2 && to > b.x + b.w / 2)
  for (const x of [from, to]) assert.equal(at(x), 0)
  for (let i = 0; i <= (to - from) * 20; i++) {
    const x = from + i / 20
    const z = avenueZ(x)
    assert.equal(bridgeAt(x, z), b)
    assert.equal(deckY(x, z), at(x))
    assert.ok(at(x) >= 0 && at(x) <= b.rise)
    const left = (at(x) - at(x - 0.01)) / 0.01
    const right = (at(x + 0.01) - at(x)) / 0.01
    assert.ok(Math.abs(right) < 0.2 && Math.abs(right - left) < 0.0002, 'grade at ' + x)
  }
  const mesh = group.children.find((child) => child.name.endsWith('铺装'))
  const p = mesh.geometry.attributes.position
  const v = new Vector3(),
    bounds = new Box3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld)
    bounds.expandByPoint(v)
    assert.ok(Math.abs(v.y - at(v.x) - 0.022) < 1e-5)
    assert.ok(Math.abs(v.z - avenueZ(v.x)) <= b.d / 2 + 1e-5)
  }
  assert.equal(bounds.min.x, from)
  assert.equal(bounds.max.x, to)
})

test('the rendered vault agrees with the opening used below the central avenue', () => {
  const ray = new Raycaster()
  for (let i = 1; i < 24; i++) {
    const x = tramSpan.from + ((tramSpan.to - tramSpan.from) * i) / 24
    const z = avenueZ(x)
    assert.ok(tramOpening(x, z))
    ray.set(new Vector3(x, 0.1, z), new Vector3(0, 1, 0))
    const hit = ray.intersectObject(group)[0]
    assert.ok(hit && Math.abs(hit.point.y - tramSoffit(x)) < 0.012, 'soffit at ' + x)
    assert.ok(at(x) - hit.point.y >= 0.74)
  }
})

// Sweep a box enclosing the full carriage, including steps and roof plant.
// Match the two bogie centres used by tram-motion. Each triangle is tested
// in the rotating coach frame, including pillars and the edge of the vault.
test('a complete carriage clears the actual portal mesh on the bend', () => {
  const sample = new Triangle()
  const bounds = new Box3(new Vector3(-6.05, 0.01, -1.55), new Vector3(6.05, 4.1, 1.55))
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
      if (tri.every((v) => v.y > bounds.max.y) || tri.every((v) => v.x < 100) || tri.every((v) => v.x > 145))
        continue
      triangles.push(tri)
    }
  }
  let crossing = 0
  const local = [sample.a, sample.b, sample.c]
  for (let n = 0; n <= 600; n++) {
    const s = 1315 + n / 10
    const a = trackPoint(s - 4.3),
      b = trackPoint(s + 4.3)
    const x = (a.x + b.x) / 2,
      z = (a.z + b.z) / 2
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const c = (b.x - a.x) / length,
      d = (b.z - a.z) / length
    if (tramOpening(x, z)) {
      crossing++
      assert.ok(tramSoffit(x) > 4.5)
    }
    for (const tri of triangles) {
      for (let i = 0; i < 3; i++) {
        const u = tri[i].x - x,
          v = tri[i].z - z
        local[i].set(c * u + d * v, tri[i].y, c * v - d * u)
      }
      assert.ok(!bounds.intersectsTriangle(sample), 'obstructed at ' + s)
    }
  }
  assert.ok(crossing > 200 && triangles.length > 0)
})

test('jumping beside a springing preserves forward motion under the low ceiling', () => {
  const middle = (tramSpan.from + tramSpan.to) / 2
  for (const dt of [1 / 60, 1 / 30, 0.12]) {
    for (const x of [tramSpan.from + 0.7, middle, tramSpan.to - 0.7]) {
      const z = avenueZ(x)
      const p = { x, z, y: 0, vy: 0, air: false }
      let peak = 0
      const steps = Math.ceil(0.84 / dt)
      for (let i = 0; i < steps; i++) {
        stepPlayer(p, { forward: 1, strafe: 0, yaw: 0, jump: i === 0 }, 'play', i * dt, dt)
        peak = Math.max(peak, p.y)
        assert.ok(Math.abs(z - p.z - (i + 1) * 5.4 * dt) < 1e-7)
        assert.ok(p.y >= 0)
      }
      assert.equal(p.y, 0)
      assert.ok(x === middle ? peak > 1.2 : peak < 0.2)
    }
  }
})

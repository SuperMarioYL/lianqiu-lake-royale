import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, PerspectiveCamera, Raycaster, Scene, Triangle, Vector3, Vector4 } from 'three'
import {
  northArch,
  northAlong,
  northGrade,
  northHeight,
  northPoint,
  northSoffit,
  onNorthDeck,
} from '../public/north-arch.js'
import { buildBridges } from '../public/bridges.js'
import { deckY } from '../public/lake.js'
import { avenueZ, pointAt, streets, trackPoint } from '../public/paths.js'
import { BODY_RADIUS, free, groundY, trace } from '../public/world.js'
import { stepPlayer } from '../public/motion.js'
import { trainView } from '../public/viewpoints.js'
import { buildDrizzle } from '../public/drizzle.js'
import { pavementPlane } from '../public/rainlight.js'
import { atlas, streetsMap } from '../public/paving.js'

const b = northArch
const scene = new Scene()
buildBridges(scene)
scene.updateMatrixWorld(true)
const group = scene.children.find((g) => g.name.endsWith(b.name))
const deck = group.children.find((m) => m.name.endsWith('铺装'))

test('the northern ramp lands before the transverse path and follows the original roadway', () => {
  for (let k = b.from * 20; k <= b.to * 20; k++) {
    const u = k / 20
    const [x, z] = northPoint(u)
    assert.ok(Math.abs(avenueZ(x) - z) < 1e-6)
    assert.ok(Math.abs(northHeight(u) - deckY(x, z)) < 1e-7)
    assert.ok(Math.abs(northGrade(u)) < 0.22)
  }
  for (const i of [11, 31, 48, 128]) {
    const p = streets[i]
    for (let s = 0; s < p.length; s += 0.1) {
      const { x, z } = pointAt(p, s)
      assert.ok(!onNorthDeck(x, z, p.width / 2), 'new ramp overlaps path ' + i)
    }
  }
  const { position, uv } = deck.geometry.attributes
  for (let k = 0; k < position.count; k++) {
    const u = northAlong(position.getX(k), position.getZ(k))
    assert.ok(Math.abs(position.getY(k) - northHeight(u) - 0.022) < 1e-5)
    assert.ok(Number.isFinite(uv.getX(k)) && Number.isFinite(uv.getY(k)))
  }
})

test('the original rail and promenade pass below a continuous, independently walkable deck', () => {
  const [x, z] = northPoint(0)
  assert.equal(groundY(x, z, 0), 0)
  assert.equal(groundY(x, z, b.rise), b.rise)
  assert.ok(Math.abs(trace(x, 1.8, z, 0, 1, 0, 10) - (b.clearance - 1.8)) < 0.008)
  for (const dir of [-1, 1]) {
    for (const offset of [-4.5, -2, 0, 2, 4.5]) {
      const [a, c] = northPoint(offset, -dir * 13)
      const p = { x: a, z: c, y: 0, vy: 0, air: false }
      for (let k = 1; k <= 260; k++) {
        const [tx, tz] = northPoint(offset, dir * (k / 10 - 13))
        assert.ok(free(tx, tz, BODY_RADIUS, 0))
        stepPlayer(p, { forward: 1, strafe: 0, yaw: Math.atan2(tx - p.x, p.z - tz) }, 'play', k / 54, 1 / 54)
        assert.ok(Math.hypot(p.x - tx, p.z - tz, p.y) < 0.001)
      }
    }
  }
})

test('a rotating full-size carriage and trailing camera clear the rendered white vault', () => {
  const triangles = []
  for (const mesh of group.children) {
    const {
      index,
      attributes: { position },
    } = mesh.geometry
    const get = (i) =>
      new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld)
    for (let k = 0; k < (index?.count ?? position.count); k += 3) {
      const tri = [get(k), get(k + 1), get(k + 2)]
      if (tri.every((p) => p.y > 4.1) || tri.every((p) => p.y < 0.01)) continue
      const s = tri.map((p) => northAlong(p.x, p.z))
      if (Math.min(...s) > 4.5 || Math.max(...s) < -4.5) continue
      triangles.push(tri)
    }
  }
  const envelope = new Box3(new Vector3(-6.05, 0.01, -1.55), new Vector3(6.05, 4.1, 1.55))
  const local = new Triangle()
  const verts = [local.a, local.b, local.c]
  let frames = 0
  for (let k = -280; k <= 280; k++) {
    const s = b.s + k / 10
    const a = trackPoint(s - 4.3),
      c = trackPoint(s + 4.3)
    const length = Math.hypot(c.x - a.x, c.z - a.z)
    const dx = (c.x - a.x) / length,
      dz = (c.z - a.z) / length
    const x = (a.x + c.x) / 2,
      z = (a.z + c.z) / 2
    if (onNorthDeck(x, z)) {
      frames++
      assert.ok(northSoffit(northAlong(x, z)) > 4.5)
    }
    for (const tri of triangles) {
      for (let j = 0; j < 3; j++) {
        const u = tri[j].x - x,
          v = tri[j].z - z
        verts[j].set(u * dx + v * dz, tri[j].y, v * dx - u * dz)
      }
      assert.ok(!envelope.intersectsTriangle(local), 'carriage clipped at ' + s)
    }
  }
  assert.ok(frames > 210 && triangles.length > 0)
  const ray = new Raycaster()
  for (let k = -80; k <= 120; k++) {
    const s = b.s + k / 2
    const view = trainView(s)
    const eye = new Vector3(...view.slice(0, 3)),
      p = trackPoint(s)
    const travel = new Vector3(p.x, 1.9, p.z).sub(eye)
    ray.far = travel.length()
    ray.set(eye, travel.normalize())
    assert.equal(ray.intersectObject(group, true).length, 0, 'camera clipped at ' + s)
  }
})

test('road paint, rain and reflected light follow the upper layer of the northern crossing', () => {
  const { lanes, routes } = streetsMap([])
  for (const u of [-4, 0, 4])
    for (const offset of [-7, 0, 7]) {
      const [x, z] = northPoint(u, offset)
      const i = Math.floor((x - atlas.left) / atlas.metresPerPixel)
      const j = Math.floor((z - atlas.top) / atlas.metresPerPixel)
      assert.equal(lanes.image.data[4 * (j * atlas.w + i) + 1], 128)
    }
  lanes.dispose()
  routes.dispose()
  const plane = new Vector4()
  const camera = new PerspectiveCamera()
  const rain = buildDrizzle(new Scene())
  for (const u of [-29, 0, 18]) {
    const [x, z] = northPoint(u)
    const h = northHeight(u) + 0.022
    pavementPlane(x, h + 1.8, z, plane)
    assert.ok(Math.abs(new Vector4(x, h, z, 1).dot(plane)) < 1e-5)
    if (!u) {
      pavementPlane(x, 2, z, plane)
      assert.equal(plane.w, -0)
    }
    camera.position.set(x, h + 1.6, z)
    rain.update(24 + u / 10, camera, 0.59)
    const g = rain.root.children.find((m) => m.geometry.hasAttribute('grade')).geometry
    const { strike, grade } = g.attributes
    let n = 0
    for (let k = 0; k < g.instanceCount; k++) {
      const px = strike.getX(k),
        pz = strike.getZ(k)
      if (!onNorthDeck(px, pz, -0.2)) continue
      const v = northAlong(px, pz)
      assert.ok(Math.abs(strike.getY(k) - northHeight(v) - 0.022) < 0.0001)
      assert.ok(Math.abs(grade.getX(k) - northGrade(v) * b.nx) < 0.0001)
      assert.ok(Math.abs(grade.getY(k) - northGrade(v) * b.nz) < 0.0001)
      n++
    }
    assert.ok(n > 0)
  }
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Object3D, PerspectiveCamera, Vector3, Vector4 } from 'three'
import { sights, timestamp } from '../public/sightlines.js'
import { studio } from '../public/studio-views.js'
import { swatches } from '../public/swatches.js'
import { projectMarks, residuals } from '../public/frame-metrics.js'
import { alignCamera } from '../public/match-camera.js'
import { lotReviews, roadReviews } from '../public/checklist.js'
import { buildings } from '../public/footprints.js'
import { cycle, streets, stations, stationTime, avenueZ } from '../public/paths.js'
import { placeCoaches } from '../public/tram-motion.js'
import { shots } from '../public/viewpoints.js'
import { bridges, bridgeHeight, bridgeZ, deckY } from '../public/lake.js'
import { pavementPlane } from '../public/rainlight.js'

test('every field and studio bookmark targets a real view, file and optional register entry', () => {
  const ids = new Set()
  const camera = new PerspectiveCamera()
  for (const s of [...sights, ...studio]) {
    assert.ok(!ids.has(s.id))
    ids.add(s.id)
    assert.ok(shots[s.tour - 1])
    assert.equal(s.pose.length, 7)
    assert.ok([...s.pose, ...s.size].every(Number.isFinite))
    assert.ok(s.size.every((n) => n > 0) && s.pose[6] > 1 && s.pose[6] < 120)
    assert.equal(new URL(s.url).protocol, 'https:')
    for (const i of s.lots || []) assert.ok(lotReviews[i])
    for (const i of s.roads || []) assert.ok(roadReviews[i])
    // The same physical camera is reused across oblique, north-up and portrait frames.
    alignCamera(camera, s)
    const p = new Vector3().fromArray(s.pose, 3).project(camera)
    assert.ok(Math.hypot(p.x, p.y) < 1e-7 && p.z > -1 && p.z < 1, s.id)
    assert.equal(camera.aspect, s.size[0] / s.size[1])
    if (s.still) {
      assert.ok(!s.player && !s.photo)
      const file = readFileSync(new URL('../public/' + s.still, import.meta.url))
      assert.equal(file.readUInt16BE(0), 0xffd8)
      assert.equal(file.readUInt16BE(file.length - 2), 0xffd9)
    } else {
      assert.ok(s.photo || (s.player && s.time >= 0))
      for (const p of projectMarks(s)) {
        assert.ok([0, 1].includes(p.role))
        assert.ok(Number.isFinite(p.distance))
        assert.ok(p.left >= 0 && p.top >= 0 && p.left <= s.size[0] && p.top <= s.size[1], s.id + ' ' + p.name)
      }
    }
  }
  assert.equal(timestamp(850), '14:10.00')
  assert.equal(timestamp(7.73), '00:07.73')
  assert.equal(swatches.length, 15)
  for (const m of swatches) {
    assert.ok(m.shot === 'carriage' || ids.has(m.shot))
    assert.ok([m.coat, m.metalness, m.roughness].every((n) => n >= 0 && n <= 1))
  }
})

test('a one-axis measurement does not become an additional two-dimensional observation', () => {
  const [fit, checks] = residuals(
    projectMarks({
      size: [800, 400],
      pose: [0, 0, 0, 0, 0, -1, 60],
      marks: [
        ['anchor', 397, 196, 0, 0, -1, 0],
        ['eave', null, 210, 0, 0, -1, 1],
      ],
    }),
  )
  assert.deepEqual(fit, { count: 1, rms: 5, edges: 0 })
  assert.deepEqual(checks, { count: 0, rms: null, edges: 1 })
  const station = projectMarks(sights.find((s) => s.id === 'station'))
  const feet = station.filter((p) => p.name.includes('拱脚'))
  assert.equal(feet.length, 9)
  assert.ok(residuals(feet)[0].rms < 3)
  for (const [id, limit] of [
    ['A', 17],
    ['B', 3],
    ['E', 15],
  ]) {
    const marks = projectMarks(sights.find((s) => s.id === id))
    const [main, other] = residuals(marks)
    assert.ok(main.count > 0 && other.count > 0 && other.rms < limit)
    const fitted = new Set(marks.filter((m) => !m.role).map((m) => m.name))
    for (const m of marks.filter((m) => m.role)) assert.ok(!fitted.has(m.name))
  }
})

test('the two inspection registers preserve physical indices and distinguish missing evidence', () => {
  assert.equal(lotReviews.length, buildings.length)
  assert.equal(roadReviews.length, streets.length)
  const unique = new Set()
  for (const [i, r] of lotReviews.entries()) {
    assert.equal(r.index, i)
    assert.equal(r.area, buildings[i].district)
    const { primary, match } = r.blender
    if (match === 'none') assert.equal(primary, null)
    else {
      assert.match(primary, /^[A-H][0-9]{2}$/)
      if (match === 'path') assert.ok(!unique.has(primary))
      unique.add(primary)
    }
    if (r.was) assert.notDeepEqual(r.was, buildings[i].ring)
  }
  for (const [i, r] of roadReviews.entries()) {
    assert.equal(r.index, i)
    assert.ok(Math.abs(streets[i].length - r.length) < 0.002, 'length ' + i)
    assert.ok(Math.abs(r.measuredLength + r.excludedLength - r.length) < 0.002)
    if (r.status === 'inferred') {
      assert.equal(r.sourceId, null)
      assert.equal(r.meanGap, null)
    } else {
      assert.ok(Number.isFinite(r.sourceId))
      assert.ok(r.meanGap >= 0 && r.maxGap >= r.meanGap)
    }
    if (r.was) assert.notDeepEqual(r.was, streets[i].points)
  }
})

test('the wet mirror follows local deck height and gradient and stays below a viaduct', () => {
  const plane = new Vector4()
  for (const b of bridges)
    for (let s = -0.8; s <= 0.8; s += 0.1) {
      const x = b.x + (b.w * s) / 2,
        z = bridgeZ(b, x)
      const y = bridgeHeight(b, x) + 0.022
      pavementPlane(x, y + 1.7, z, plane)
      for (const dx of [-0.05, 0, 0.05]) {
        assert.ok(Math.abs(new Vector4(x + dx, bridgeHeight(b, x + dx) + 0.022, z, 1).dot(plane)) < 0.0002)
      }
    }
  assert.ok(deckY(127, avenueZ(127)) > 4)
  pavementPlane(127, 1.7, avenueZ(127), plane)
  assert.ok(Math.abs(plane.w) < 1e-5)
})

test('local carriage viewpoints follow bends and stay still while boarding', () => {
  const rear = new Object3D(),
    front = new Object3D()
  const windows = shots.filter((s) => s.inside)
  assert.ok(windows.length >= 2)
  for (const s of stations) {
    const t = stationTime(s.name)
    placeCoaches(rear, front, t + 0.01)
    const start = front.position.clone()
    placeCoaches(rear, front, t + 10)
    assert.ok(front.position.distanceTo(start) < 1e-5)
  }
  const last = windows.map(() => new Vector3())
  for (let n = 0; n <= Math.ceil(cycle * 20); n++) {
    placeCoaches(rear, front, n / 20)
    windows.forEach((s, i) => {
      const p = front.localToWorld(new Vector3().fromArray(s.pose))
      if (n) assert.ok(last[i].distanceTo(p) < 1.12)
      assert.ok(p.y > 1.6 && p.y < 2.8)
      last[i].copy(p)
    })
  }
})

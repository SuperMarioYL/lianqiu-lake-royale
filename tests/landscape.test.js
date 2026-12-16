import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Scene } from 'three'
import { buildings, free, inside, obstacles, groundY, places, trace } from '../public/world.js'
import { bridges, bridgeZ, isLake, roadBridges } from '../public/lake.js'
import {
  track,
  trackPoint,
  stations,
  platformPoint,
  platformFrame,
  columnOffsets,
  stationTime,
  tramAt,
  cycle,
  ringRoad,
  pointAt,
  avenueZ,
} from '../public/paths.js'
import { viewScale, project, focusAt } from '../public/aerial.js'
import { campusEdge } from '../public/districts.js'
import { trainView, shots } from '../public/viewpoints.js'
import { terrainAt, fields, terrainLimit } from '../public/terrain.js'
import { plot, spring, stairTreads } from '../public/forecourt.js'
import { stepPlayer } from '../public/motion.js'
import { islet } from '../public/islet-site.js'
import { weather, wetness, rain } from '../public/rainlight.js'
import { buildDrizzle } from '../public/drizzle.js'

test('the campus outline is clipped at the eastern end and is consistent with the approximate public area', () => {
  const area =
    Math.abs(
      campusEdge.reduce((sum, [x, z], i) => {
        const [u, v] = campusEdge[(i + 1) % campusEdge.length]
        return sum + x * v - z * u
      }, 0),
    ) / 2
  // The broad limit catches a unit conversion or scale regression, not survey accuracy.
  assert.ok(Math.abs(area / 1_600_000 - 1) < 0.05)
  assert.ok(!inside(-240, -1200))
  assert.ok(inside(280, -1200))
  for (const [x, z] of places.slice(0, 8)) assert.ok(inside(x, z))
  for (const [x, z] of campusEdge) assert.ok(inside(x, z) && !inside(x, z, 0.1))
})

test('the S-shaped avenue and five secondary canal decks share the driving pavement', () => {
  const b = bridges.find((o) => o.bend)
  const lo = b.x - b.w / 2,
    hi = b.x + b.w / 2
  assert.ok(bridgeZ(b, hi) - bridgeZ(b, lo) > 85)
  assert.ok(Math.abs(avenueZ(b.x) - (avenueZ(lo) + avenueZ(hi)) / 2) > 7)
  for (let x = lo; x < hi; x += 0.2) assert.equal(bridgeZ(b, x), avenueZ(x))
  assert.equal(roadBridges.length, 5)
  for (const { from, to } of roadBridges) {
    for (const s of [from, to]) {
      const p = pointAt(ringRoad, s)
      assert.ok(!isLake(p.x, p.z))
    }
    const c = pointAt(ringRoad, (from + to) / 2)
    assert.ok(isLake(c.x, c.z))
    assert.equal(groundY(c.x, c.z), 0)
  }
})

test('tram loop follows its 4230 m calibration and passes all eight platform centres', () => {
  assert.ok(Math.abs(track.length - 4230) < 1)
  assert.equal(new Set(stations.map((p) => p.name)).size, 8)
  for (const stop of stations) {
    const start = stationTime(stop.name)
    for (const time of [start, start + 10, start + cycle + 1, start - cycle + 4]) {
      const p = tramAt(time)
      assert.ok(Math.hypot(p.x - stop.x, p.z - stop.z) < 0.001, stop.name)
    }
    const p = tramAt(start + 16)
    assert.ok(Math.hypot(p.x - stop.x, p.z - stop.z) > 25)
  }
  const m = tramAt(0),
    n = tramAt(cycle - 0.001)
  assert.ok(Math.hypot(m.x - n.x, m.z - n.z) < 0.01)
})

test('tram track is clear across the bridge approaches, even between samples in the source drawing', () => {
  for (let s = 0; s < track.length; s += 0.25) {
    const p = trackPoint(s)
    assert.ok(free(p.x, p.z, 1.85, 0), 'obstruction at ' + s)
    assert.equal(groundY(p.x, p.z, 0), 0, 'obstructed by a ramp at ' + s)
  }
  const pillars = obstacles.filter((o) => o.kind === 'pillar')
  assert.equal(pillars.length, 40)
  assert.ok(pillars.every((o) => o.base === 0 && !isLake(o.x, o.z)))
})

test('walking surface follows the actual triangle split, without overlapping a parallel canal', () => {
  for (const { w, h, left, top, y, step } of fields) {
    assert.ok(y.some((v) => v > 5))
    for (let j = 0; j < h - 1; j++)
      for (let i = 0; i < w - 1; i++) {
        const k = j * w + i
        const x = left + step * i,
          z = top + step * j
        const a = y[k],
          b = y[k + 1],
          c = y[k + w],
          d = y[k + w + 1]
        if (!(a || b || c || d)) continue
        assert.ok(!isLake(x, z) && !isLake(x + step, z + step))
        assert.ok(
          Math.abs(terrainAt(x + 0.25 * step, z + 0.25 * step) - (0.5 * a + 0.25 * b + 0.25 * c)) < 0.00001,
        )
        assert.ok(
          Math.abs(terrainAt(x + 0.75 * step, z + 0.75 * step) - (0.5 * d + 0.25 * b + 0.25 * c)) < 0.00001,
        )
        assert.ok(Math.hypot(a - b, a - c) / step < 0.35)
      }
  }
})

test('the island gallery can be walked lengthwise and through each arch', () => {
  const { x, z, gallery, bays, pitch } = islet
  for (let d = (-bays * pitch) / 2; d <= (bays * pitch) / 2; d += 0.15) assert.ok(free(x + gallery, z + d))
  for (let k = 0; k < bays; k++) {
    const v = z + (k + 0.5 - bays / 2) * pitch
    for (let u = x + gallery - 5; u < x + gallery + 5; u += 0.15) {
      assert.ok(free(u, v))
      assert.equal(groundY(u, v), 0)
    }
  }
})

test('aerial zoom retains the point under the cursor on desktop and touch layouts', () => {
  for (const [w, h] of [
    [1280, 720],
    [412, 803],
    [844, 390],
  ]) {
    const pose = { x: 0, z: -342, zoom: 1 }
    const [px, py] = project(-118, -806, pose, w, h)
    focusAt(pose, w, h, px, py, 3)
    const [a, b] = project(-118, -806, pose, w, h)
    assert.ok(Math.hypot(a - px, b - py) < 1e-6)
    assert.ok(viewScale(w, h, pose.zoom) < viewScale(w, h, 1))
    focusAt(pose, w, h, px, py, 1)
    assert.deepEqual(pose, { x: 0, z: -342, zoom: 1 })
  }
})

test('rain, drying ground and the aerial view share a reproducible weather state', () => {
  const sim = buildDrizzle(new Scene()),
    cam = new PerspectiveCamera()
  cam.position.set(7, 1.7, 140)
  weather(33 * 60000, 'auto')
  assert.ok(rain.value > 0 && wetness.value === 1)
  sim.update(1, cam, rain.value, 'medium')
  assert.ok(sim.root.visible && sim.root.children.length === 2)
  cam.near = 600
  sim.update(2, cam, rain.value, 'medium')
  assert.ok(!sim.root.visible)
  weather(41 * 60000, 'auto')
  assert.ok(rain.value === 0 && wetness.value === 1)
  weather(59 * 60000, 'auto')
  assert.equal(wetness.value, 0)
  weather(1, 'wet')
  assert.ok(wetness.value > 0.5 && rain.value === 0)
  weather(1, 'rain')
  assert.ok(wetness.value === 1 && rain.value > 0)
  weather(1, 'clear')
  assert.equal(rain.value, 0)
  assert.equal(wetness.value, 0)
})

test('camera clearance stops on the same slopes that the player stands on', () => {
  let found = 0
  for (const f of fields) {
    for (let k = f.w + 1; k < f.y.length - f.w; k += 47) {
      const x = f.left + (k % f.w) * f.step,
        z = f.top + Math.floor(k / f.w) * f.step
      const level = terrainAt(x, z)
      if (level < 1) continue
      assert.ok(Math.abs(terrainLimit(x, 18, z, 0, -1, 0, 20) - (18 - level)) < 1e-6)
      const dx = 0.3,
        dz = 0.4,
        dy = -Math.sqrt(0.75)
      const t = terrainLimit(x, level + 1.55, z, dx, dy, dz, 6)
      assert.ok(t > 1 && t < 3)
      assert.ok(Math.abs(terrainAt(x + dx * t, z + dz * t) - (level + 1.55 + dy * t)) < 1e-6)
      found++
    }
  }
  assert.ok(found > 500)
})

test('the train stays visible from the travelling camera for the full route, including the loop seam', () => {
  assert.deepEqual(new Set(shots.map((s) => s.stop).filter(Boolean)), new Set(stations.map((p) => p.name)))
  let previous = trainView(-0.25)
  for (let s = 0; s < track.length; s += 0.25) {
    const lens = trainView(s)
    const [x, y, z] = lens
    const p = trackPoint(s)
    const d = Math.hypot(p.x - x, p.z - z, y - 1.9)
    const clear = trace(x, y, z, (p.x - x) / d, (1.9 - y) / d, (p.z - z) / d, d)
    assert.ok(clear > d - 0.1, 'obstructed camera at ' + s)
    assert.ok(Math.hypot(x - previous[0], z - previous[2]) < 0.41, 'lens jump at ' + s)
    previous = lens
  }
})

test('spring station shelter is on the market side and every platform column has a matching solid', () => {
  const hall = buildings.find((o) => o.style === 'gables')
  const pillars = obstacles.filter((o) => o.kind === 'pillar')
  for (const stop of stations) {
    const frame = platformFrame(stop)
    for (const d of columnOffsets) {
      const p = platformPoint(frame, d, 4.36)
      const column = pillars.find((o) => Math.hypot(o.x - p.x, o.z - p.z) < 1e-5)
      assert.ok(column, stop.name)
      assert.equal(terrainAt(p.x, p.z), 0)
      if (stop.name === '春笋站' && d === 0) {
        assert.ok(Math.hypot(p.x - hall.x, p.z - hall.z) < Math.hypot(stop.x - hall.x, stop.z - hall.z))
      }
    }
  }
})

test('the spring forecourt staircase connects the raised plaza and both platform approaches', () => {
  for (const dir of [1, -1])
    for (const offset of [-3, 0, 3]) {
      const [x, z] = plot(offset, dir === 1 ? 5.8 : 15.8)
      const p = { x, z, y: groundY(x, z), vy: 0, air: false }
      const input = { yaw: Math.atan2(-dir * spring.dz, -dir * spring.dx), forward: 1, strafe: 0 }
      let count = 0
      const [u, v] = plot(offset, dir === 1 ? 15.8 : 5.8)
      while (Math.hypot(p.x - u, p.z - v) > 0.11 && count++ < 64) {
        const before = p.y
        stepPlayer(p, input, 'play', count / 30, 1 / 30)
        assert.ok(Math.abs(p.y - before) < 0.24)
        assert.ok(!p.air)
        assert.equal(p.y, groundY(p.x, p.z))
      }
      assert.ok(Math.hypot(p.x - u, p.z - v) < 0.11)
    }
  for (const t of stairTreads) {
    for (const along of [-4, 0, 4]) {
      const [x, z] = plot(along, (t.front + t.back) / 2)
      assert.equal(groundY(x, z), t.y)
    }
  }
  for (const end of [-1, 1]) {
    assert.equal(free(...plot(end * 10, 7.45)), false)
    assert.equal(free(...plot(end * 16, 7.45)), true)
  }
})

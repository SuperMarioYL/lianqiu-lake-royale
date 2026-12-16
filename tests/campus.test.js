import { deckBounds } from '../public/viaduct.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BODY_RADIUS,
  buildings,
  obstacles,
  free,
  groundY,
  isWater,
  lootPoints,
  spawnPoints,
  carPoints,
} from '../public/world.js'
import { contains } from '../public/footprints.js'
import { buildingLevel, terrainAt } from '../public/terrain.js'
import { bridges, islandBridges, boardwalks, bridgeZ, deckY, isLake, isIsland } from '../public/lake.js'
import { vehicleSpec } from '../public/fleet.js'
import { Box3, Vector3 } from 'three'
import { createCar } from '../public/cars.js'
import { createLuxeed } from '../public/luxeed.js'
import { createMaextro } from '../public/maextro.js'
import { createV9 } from '../public/v9.js'
import { createCars } from '../public/driving.js'

function edges(ring) {
  return ring.map((p, i) => [p, ring[(i + 1) % ring.length]])
}

// AABB overlap is expected at diagonal courtyards and around the train
// station. Test both containment and true edge crossings of their polygons.
function intersects(a, b) {
  if (a.some((p) => contains(b, ...p)) || b.some((p) => contains(a, ...p))) return true
  const side = ([x, z], [u, v], [a, b]) => (u - x) * (b - z) - (v - z) * (a - x)
  for (const [p, q] of edges(a))
    for (const [u, v] of edges(b)) {
      if (side(p, q, u) * side(p, q, v) < 0 && side(u, v, p) * side(u, v, q) < 0) return true
    }
  return false
}

test('the eight districts have 105 site groups, with individual buildings on B15', () => {
  const counts = Object.groupBy(buildings, (b) => b.district)
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(counts).map(([k, rows]) => [k, new Set(rows.map((b) => b.group)).size]),
    ),
    { A: 11, B: 16, C: 6, D: 14, E: 12, F: 14, G: 25, H: 7 },
  )
  assert.equal(new Set(buildings.map((b) => b.group)).size, 105)
  assert.equal(buildings.find((b) => b.style === 'a9').h, 77.5)
  const town = buildings.filter((b) => ['canal', 'teahouse'].includes(b.style))
  assert.equal(town.length, 15)
  assert.ok(town.every((b) => b.group === 'B15' && isIsland(b.x, b.z)))
})
test('concave, rotated and curved building bases neither cross nor reach water', () => {
  const parts = obstacles.filter((b) => b.kind === 'building')
  assert.equal(parts.length, buildings.length)
  for (const [i, a] of parts.entries()) {
    const lot = buildings[i]
    assert.equal(a.ring, lot.ring)
    assert.equal(a.base, buildingLevel(lot))
    for (const b of parts.slice(i + 1)) {
      if (Math.abs(a.x - b.x) > (a.w + b.w) / 2 || Math.abs(a.z - b.z) > (a.d + b.d) / 2) continue
      assert.ok(!intersects(a.ring, b.ring), 'overlap at ' + a.x + ',' + a.z)
    }
    for (const [[x, z], [u, v]] of edges(a.ring)) {
      const steps = Math.ceil(Math.hypot(u - x, v - z) * 4)
      for (let k = 0; k <= steps; k++) {
        const px = x + ((u - x) * k) / steps,
          pz = z + ((v - z) * k) / steps
        assert.ok(!isWater(px, pz), 'water under ' + lot.index + ' at ' + px + ',' + pz)
        const grade = terrainAt(px, pz) - a.base
        if (lot.style === 'parkHall') {
          assert.ok(grade >= 0 && grade < lot.h - 3, 'embedded wall at ' + lot.index)
        } else assert.ok(Math.abs(grade) < 1e-5, 'terrain under ' + lot.index)
      }
    }
  }
})
test('all three arches, the island bridges and footbridges span real water between two dry landings', () => {
  for (const b of [...bridges, ...islandBridges, ...boardwalks]) {
    let previous = 0,
      overWater = false
    const { from, to } = deckBounds(b)
    const steps = Math.ceil(4 * Math.max(to - from, b.d))
    for (let i = 0; i <= steps; i++) {
      const t = i / steps - 0.5
      const x = b.w > b.d ? from + ((to - from) * i) / steps : b.x
      const z = bridgeZ(b, x) + (b.d > b.w ? b.d * t : 0)
      const wet = isLake(x, z) && !isIsland(x, z)
      if (!i || i === steps) assert.ok(!wet, 'missing abutment at ' + x + ',' + z)
      overWater ||= wet
      assert.ok(!isWater(x, z), 'water break at ' + x + ',' + z)
      assert.ok(free(x, z, BODY_RADIUS), 'obstructed at ' + x + ',' + z)
      assert.ok(Math.abs(groundY(x, z) - previous) < 0.07)
      previous = deckY(x, z)
    }
    assert.ok(overWater, 'crossing does not span water at ' + b.z)
    assert.ok(previous < 1e-5)
  }
})
test('pickups and arrival points have room for a player above water', () => {
  for (const p of [...spawnPoints, ...lootPoints]) {
    assert.ok(free(p.x, p.z, 0.8) && !isWater(p.x, p.z))
    for (const [id, c] of carPoints.entries()) {
      const { width, length } = vehicleSpec(id)
      const dx = p.x - c.x,
        dz = p.z - c.z
      const side = dx * Math.cos(c.yaw) + dz * Math.sin(c.yaw)
      const end = dx * Math.sin(c.yaw) - dz * Math.cos(c.yaw)
      assert.ok(Math.abs(side) > width / 2 + BODY_RADIUS || Math.abs(end) > length / 2 + BODY_RADIUS)
    }
  }
})
test('each car has two parking places and the motorcycle has four, with valid dimensions', () => {
  const counts = new Map()
  for (const car of createCars()) {
    const spec = vehicleSpec(car.id)
    assert.ok(spec.length > spec.wheelbase && spec.wheelbase > spec.width && spec.height > 1)
    assert.ok(free(car.x, car.z, Math.hypot(spec.width, spec.length) / 2))
    counts.set(spec.name, (counts.get(spec.name) ?? 0) + 1)
  }
  assert.deepEqual(
    [...counts],
    [
      ['问界 M9', 2],
      ['智界 S7', 2],
      ['尊界 S800', 2],
      ['智界 V9', 2],
      ['澜影 R1', 4],
    ],
  )
})

for (const [id, create] of [createCar, createLuxeed, createMaextro, createV9].entries()) {
  const spec = vehicleSpec(id)
  test(spec.name + ' model matches its specified body dimensions', () => {
    const { root } = create(id)
    const bounds = new Box3()
    root.updateMatrixWorld(true)
    root.traverse((o) => {
      // Exclude projected contact decals. Side mirrors extend beyond body width.
      if (o.isMesh && o.geometry.type !== 'PlaneGeometry') bounds.expandByObject(o, true)
    })
    const size = bounds.getSize(new Vector3())
    assert.ok(Math.abs(size.z - spec.length) < 0.005, 'length ' + size.z)
    assert.ok(Math.abs(size.y - spec.height) < 0.005, 'height ' + size.y)
    assert.ok(Math.abs(bounds.min.y) < 0.005, 'tyre contact ' + bounds.min.y)
    assert.ok(size.x >= spec.width - 0.005 && size.x < spec.width + 0.48)
  })
}

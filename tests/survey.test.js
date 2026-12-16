import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { lotReviews, roadReviews } from '../public/checklist.js'
import { roadGaps } from '../public/road-gaps.js'
import { streets, pointAt } from '../public/paths.js'
import { PerspectiveCamera, Object3D, Vector3 } from 'three'
import { shots } from '../public/viewpoints.js'
import { sights } from '../public/sightlines.js'
import { alignCamera } from '../public/match-camera.js'
import { placeCoaches } from '../public/tram-motion.js'

test('every source object has a four-way view and each match references an existing board', () => {
  const base = new URL('../public/elevations/', import.meta.url)
  const entries = readdirSync(base).filter((file) => file.endsWith('.webp'))
  assert.equal(entries.length, 104)
  for (const file of entries) {
    const b = readFileSync(new URL(file, base))
    assert.equal(b.toString('ascii', 0, 4), 'RIFF')
    assert.equal(b.readUInt32LE(4) + 8, b.length)
    assert.equal(b.toString('ascii', 8, 16), 'WEBPVP8 ')
    // Lossy VP8 frame, two columns by two rows of 640 x 480 cells.
    assert.equal(b.readUInt16LE(26) & 0x3fff, 1280)
    assert.equal(b.readUInt16LE(28) & 0x3fff, 960)
  }
  for (const { blender } of lotReviews)
    for (const id of [blender.primary, ...blender.also]) {
      if (id) assert.ok(entries.includes(id + '.webp'), id)
    }
})

test('the residual chart peak is on the measured segment and locates the illustrated distance', () => {
  assert.equal(roadGaps.length, streets.length)
  for (const [i, street] of streets.entries()) {
    const profile = roadGaps[i],
      row = roadReviews[i]
    if (row.sourceId == null) {
      assert.equal(profile, null)
      continue
    }
    const { start, end, peak, bars, guide } = profile
    assert.ok(start >= 0 && start <= peak && peak <= end && end <= 1, i + ' range')
    assert.ok(Math.abs(street.length * (end - start) - row.measuredLength) < 0.001, i + ' measured extent')
    assert.equal(Math.max(...bars), row.maxGap)
    const p = pointAt(street, peak * street.length)
    assert.ok(
      Math.abs(Math.hypot(p.x - guide[0], p.z - guide[1]) - row.maxGap) < 0.001,
      i + ' plotted discrepancy',
    )
  }
})

test('static forward shots correspond to a physical point inside the animated cab', () => {
  const rear = new Object3D(),
    front = new Object3D(),
    camera = new PerspectiveCamera()
  for (const s of sights.filter((s) => s.inside)) {
    const local = shots[s.tour - 1]
    assert.ok(local.inside)
    placeCoaches(rear, front, s.tramTime)
    alignCamera(camera, s)
    const from = front.localToWorld(new Vector3().fromArray(local.pose))
    const to = front.localToWorld(new Vector3().fromArray(local.pose, 3))
    assert.ok(from.distanceTo(camera.position) < 0.0001)
    assert.ok(to.sub(from).normalize().distanceTo(camera.getWorldDirection(new Vector3())) < 0.0001)
    assert.ok(camera.near <= 0.12)
  }
})

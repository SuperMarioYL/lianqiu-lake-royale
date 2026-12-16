import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildings, trace } from '../public/world.js'

test('a trailing camera stops at a facade coincident with its bounding box', () => {
  const station = buildings.find((b) => b.style === 'arcade')
  const wall = station.x + station.w / 2
  const x = wall + 0.55
  for (let i = -32; i <= 32; i++) {
    const angle = i / 40
    const dx = -Math.cos(angle),
      dz = Math.sin(angle)
    const d = trace(x, 1.6, station.z, dx, 0, dz, 4, 1e-9)
    assert.ok(Math.abs(d - (wall - x) / dx) < 1e-8, 'angle ' + angle)
  }
})

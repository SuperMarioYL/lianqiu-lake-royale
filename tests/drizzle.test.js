import { arcadeRoof } from '../public/arcade-site.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Scene } from 'three'
import { buildDrizzle } from '../public/drizzle.js'
import { bridgeAt, bridgeHeight, deckY, tramOpening } from '../public/lake.js'
import { avenueZ } from '../public/paths.js'

function shower(x, y, z) {
  const camera = new PerspectiveCamera()
  camera.position.set(x, y, z)
  const rain = buildDrizzle(new Scene())
  rain.update(24, camera, 0.59)
  const layer = (attribute) => rain.root.children.find((o) => o.geometry.hasAttribute(attribute)).geometry
  return {
    drops: layer('wind'),
    rings: layer('grade'),
    advance: () => rain.update(24.033, camera, 0.59),
  }
}

function contacts(geometry, filter) {
  const { strike } = geometry.attributes
  const keys = new Set()
  for (let i = 0; i < geometry.instanceCount; i++) {
    if (filter(strike.getW(i))) keys.add([strike.getX(i), strike.getY(i), strike.getZ(i)].join('/'))
  }
  return keys
}

test('road, bridge and lake impacts stay at the incoming drop’s world position', () => {
  for (const [x, y, z, lake] of [
    [-375.75, 0.91, -39, false],
    [160, deckY(160, -272) + 1.65, -272, false],
    [-46, 2.6, 237, true],
  ]) {
    const { drops, rings, advance } = shower(x, y, z)
    const falling = contacts(drops, (t) => t < 0 && t >= -0.033)
    advance()
    const splash = contacts(drops, (t) => t >= 0)
    const hits = [...contacts(rings, () => true)].filter((key) => falling.has(key))
    assert.ok(hits.length > 0)
    for (const key of hits) assert.equal(splash.has(key), !lake)
    const { strike, grade } = rings.attributes
    for (let i = 0; i < rings.instanceCount; i++) {
      const px = strike.getX(i),
        pz = strike.getZ(i)
      const deck = bridgeAt(px, pz)
      const height = deck ? bridgeHeight(deck, px) + 0.022 : lake ? -0.75 : 0
      assert.ok(Math.abs(strike.getY(i) - height) < 0.001)
      if (deck) {
        const slope = (bridgeHeight(deck, px + 0.1) - bridgeHeight(deck, px - 0.1)) / 0.2
        assert.ok(Math.abs(grade.getX(i) - slope) < 0.001)
      }
    }
  }
})

test('wind-driven rain stops at the tram vault even with the lens below it', () => {
  const x = 127,
    z = avenueZ(x)
  const { drops } = shower(x, 2.5, z - 11)
  const { strike, wind } = drops.attributes
  const top = deckY(x, z) + 0.022
  let covered = 0
  for (let i = 0; i < drops.instanceCount; i++) {
    if (strike.getW(i) >= 0) continue
    const rise = top - strike.getY(i)
    const u = strike.getX(i) - wind.getX(i) * rise
    const v = strike.getZ(i) - wind.getY(i) * rise
    if (!tramOpening(u, v)) continue
    covered++
    assert.ok(Math.abs(rise) < 0.001, 'drop would pass through the upper deck')
  }
  assert.ok(covered > 0)
})

test('the slanted drops above Kongqiao cannot fall through the glazed canopy', () => {
  const { drops } = shower(arcadeRoof.x, 1.7, arcadeRoof.z)
  const { strike, wind } = drops.attributes
  let checked = 0
  for (let i = 0; i < drops.instanceCount; i++) {
    const rise = arcadeRoof.h - strike.getY(i)
    if (rise <= 0) continue
    const u = strike.getX(i) - wind.getX(i) * rise
    const v = strike.getZ(i) - wind.getY(i) * rise
    assert.ok(
      Math.abs(u - arcadeRoof.x) >= arcadeRoof.w / 2 - 0.0001 ||
        Math.abs(v - arcadeRoof.z) >= arcadeRoof.d / 2 - 0.0001,
    )
    checked++
  }
  assert.ok(checked > 0)
})

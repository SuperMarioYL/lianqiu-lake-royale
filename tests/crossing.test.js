import { test } from 'node:test'
import assert from 'node:assert/strict'
import { railCrossings } from '../public/rail-crossings.js'
import { atlas, streetsMap } from '../public/paving.js'
import { avenueZ, edgeDistance2, streets, trackGap } from '../public/paths.js'
import { bridgeAt, isLake, tramOpening } from '../public/lake.js'
import { groundY } from '../public/world.js'

test('tram boxes stay on level paved approaches and clear the station ramps', () => {
  const at = (x, z) => railCrossings.find((p) => Math.hypot(p.x - x, p.z - z) < 1)
  assert.equal(at(-96.48, -419.31), undefined, 'the boulevard now crosses above the tram')
  assert.equal(at(-184.94, -284.43)?.stop, '红豆站')
  assert.equal(at(-190.74, -105.56)?.stop, '红豆站')
  assert.equal(at(144.24, 548.49)?.stop, '春笋站')
  assert.equal(at(-137.07, 767.95), undefined, 'the boarding ramp occupies this corner')

  for (const c of railCrossings) {
    const roads = streets.filter((road) => road.width === 2 * c.half)
    const edges = roads.flatMap((road) => road.segments).filter((e) => edgeDistance2(e, c.x, c.z) < 100)
    const determinant = c.nx * c.sz - c.nz * c.sx
    assert.ok(determinant > 0.9)
    assert.ok(trackGap(c.x, c.z) < 0.001)
    // Cover the outer paint limits, including the two stop bars on the avenue
    // and the full inset of asphalt on a path. The two axes need not be square.
    const [from, to] = c.main ? [-3.52, 6.36] : [-2.78, 4.87]
    const half = c.half - (c.main ? 0.43 : 0.19)
    for (let i = 0; i <= 20; i++) {
      const u = from + ((to - from) * i) / 20
      for (let j = -10; j <= 10; j++) {
        const v = (half * j) / 10
        const x = c.x + (c.sz * u - c.nz * v) / determinant
        const z = c.z + (c.nx * v - c.sx * u) / determinant
        assert.ok(edges.some((e) => edgeDistance2(e, x, z) < e.r ** 2))
        assert.ok(!isLake(x, z) && !bridgeAt(x, z) && !tramOpening(x, z))
        assert.equal(groundY(x, z), 0)
      }
    }
  }
})

test('the southern tram underpass has no keep-clear box or duplicate lane lines', () => {
  const { routes, lanes } = streetsMap([])
  const gate = (x, z) => {
    const i = Math.floor((x - atlas.left) / atlas.metresPerPixel)
    const j = Math.floor((z - atlas.top) / atlas.metresPerPixel)
    return lanes.image.data[4 * (j * atlas.w + i) + 1]
  }
  assert.ok(!railCrossings.some((p) => tramOpening(p.x, p.z, 8)))
  for (let x = 116; x <= 138; x += 0.5) {
    for (const offset of [-8.68, -4.5, 0, 4.5, 8.68]) {
      assert.equal(gate(x, avenueZ(x) + offset), 128)
    }
  }
  assert.equal(gate(-115, avenueZ(-115)), 255, 'the road outside the tunnel keeps its lane data')
  routes.dispose()
  lanes.dispose()
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { BoxGeometry, MeshLambertMaterial, Scene, Vector3 } from 'three'
import { buildBudget, SceneResources, SceneSlot } from '../public/startup.js'
import { createStats } from '../public/performance.js'
import { Batch } from '../public/garden-batch.js'

test('the lobby static import graph excludes world generation and gameplay', async () => {
  const visited = new Set()
  async function walk(url) {
    if (visited.has(url.href)) return
    visited.add(url.href)
    assert.doesNotMatch(
      url.pathname,
      /\/(terrain(-field)?|world|scene|paving|map|hud|prediction|gameplay)\.js$/,
    )
    const text = await readFile(url, 'utf8')
    for (const match of text.matchAll(
      /^(?:import|export)\s+(?:[^'"]*?\sfrom\s*)?['"](\.\/[^'"]+\.js)['"]/gm,
    )) {
      await walk(new URL(match[1], url))
    }
  }
  await walk(new URL('../public/main.js', import.meta.url))
  assert.ok([...visited].some((name) => name.endsWith('/runner-finish.js')))
})

test('statistics use uncapped frame intervals and bounded windows, excluding other windows and context loss', () => {
  const stats = createStats(3)
  for (const t of [0, 12, 28, 53, 461]) stats.frame(t, 'active')
  stats.frame(600, 'passive')
  stats.frame(800, 'lost')
  stats.frame(1100, 'active')
  const { metrics } = stats.summary()
  assert.deepEqual(metrics.frame, { n: 3, total: 4, p50: 25, p95: 408, p99: 408, max: 408, over100: 1 })
  assert.equal(metrics.passive.total, 1)
  assert.equal(metrics.lost.total, 1)
})

for (const failure of [false, true]) {
  test(
    'cancel and reenter serializes canvas ownership after late ' + (failure ? 'failure' : 'success'),
    async () => {
      const slot = new SceneSlot()
      const events = []
      const first = Promise.withResolvers()
      const a = slot.load(async (signal) => {
        events.push('a')
        await first.promise
        assert.ok(signal.aborted)
        if (failure) throw Error('failed')
        return { dispose: () => events.push('disposed') }
      })
      await Promise.resolve()
      slot.cancel()
      const b = slot.load(async () => {
        events.push('b')
        return 'ready'
      })
      await Promise.resolve()
      assert.deepEqual(events, ['a'])
      first.resolve()
      await assert.rejects(a, failure ? /failed/ : { name: 'AbortError' })
      assert.equal(await b, 'ready')
      assert.deepEqual(events, failure ? ['a', 'b'] : ['a', 'disposed', 'b'])
      assert.equal(slot.controller, null)
    },
  )
}

test('builders stop at a checkpoint, even after yielding', async () => {
  const control = new AbortController()
  const check = buildBudget(control.signal)
  const waiting = check(true)
  control.abort()
  await assert.rejects(waiting, { name: 'AbortError' })
  await assert.rejects(check(), { name: 'AbortError' })
})

test('cleanup runs in reverse order and covers late arrivals after cancellation', () => {
  const resources = new SceneResources()
  const order = []
  const own = (n) => resources.own({ dispose: () => order.push(n) })
  own(1)
  own(2)
  resources.dispose()
  resources.dispose()
  own(3)
  assert.deepEqual(order, [2, 1, 3])
})

test('canopy tiles preserve instance data across camera changes and include all cells overhead', () => {
  const scene = new Scene()
  const batch = new Batch(new BoxGeometry(), new MeshLambertMaterial(), 'canopy', {
    reach: 645,
    panorama: true,
    casts: true,
    tiled: true,
  })
  for (const x of [0, 1, 1300]) batch.add(new Vector3(x, 0, 0), new Vector3(1, 1, 1), 0xabcdef)
  const update = batch.mount(scene)
  const [near, far] = scene.children
  const data = near.instanceMatrix.array
  update({ x: 0, y: 0, z: 0 })
  assert.equal(near.count, 2)
  assert.ok(near.visible && !far.visible && near.frustumCulled && near.castShadow)
  assert.equal(data[28], 1)
  update({ x: 1300, y: 2, z: 0 })
  assert.ok(!near.visible && far.visible)
  update({ x: 1300, y: 550, z: 0 })
  assert.ok(near.visible && far.visible)
  assert.equal(near.instanceMatrix.array, data)
  assert.equal(near.instanceMatrix.version, 0)
  assert.ok(far.boundingSphere.containsPoint(new Vector3(1300, 0, 0)))
})

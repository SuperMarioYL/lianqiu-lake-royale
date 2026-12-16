import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AnimationMixer, Group, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { characters } from '../public/characters.js'
import { createRig } from '../public/runner-rig.js'
import { joints } from '../public/runner-suit.js'

test('portable models round trip the live skin, including the two-joint blends and the stop clip', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lake-glb-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  execFileSync(process.execPath, [
    fileURLToPath(new URL('../tools/export-characters.js', import.meta.url)),
    dir,
  ])
  const loader = new GLTFLoader()
  const actual = new Vector3(),
    expected = new Vector3()
  for (const { id } of characters) {
    const data = readFileSync(join(dir, id + '.glb'))
    const { scene, animations } = await loader.parseAsync(
      data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
      '',
    )
    const mesh = scene.getObjectByName('Body')
    const live = createRig(0, { coat: 0xffffff, trim: 0xffffff }, new Group())
    const stand = { character: id, mode: 'lobby' }
    live.update(0, 0, 0, false, 0, 0, stand)
    assert.deepEqual(
      animations.map((a) => a.name),
      ['Stand', 'Walk', 'Run', 'WalkStop'],
    )
    assert.equal(mesh.skeleton.bones.length, joints.length + 1)
    assert.ok(mesh.skeleton.getBoneByName('belly'))
    assert.equal(mesh.geometry.index.count, live.suit.geometry.index.count)
    assert.equal(mesh.material.vertexColors, true)
    const source = live.suit.geometry.attributes.color
    const exported = mesh.geometry.attributes.color
    assert.equal(exported.count, source.count)
    for (let i = 0; i < source.count; i++) {
      expected.fromBufferAttribute(source, i)
      actual.fromBufferAttribute(exported, i)
      assert.ok(actual.distanceTo(expected) < 1e-6, id + ' lost vertex colour at ' + i)
    }
    const compare = (time) => {
      scene.updateMatrixWorld(true)
      live.root.updateMatrixWorld(true)
      let max = 0
      for (let i = 0; i < mesh.geometry.attributes.position.count; i += 9) {
        live.suit.getVertexPosition(i, expected)
        // glTF faces the positive Z axis.
        expected.set(-expected.x, expected.y, -expected.z)
        max = Math.max(max, mesh.getVertexPosition(i, actual).distanceTo(expected))
      }
      assert.ok(max < 0.00001, id + ' deviates by ' + max + ' m at ' + time)
    }
    compare('rest')
    const mixer = new AnimationMixer(scene)
    mixer.clipAction(animations.at(-1)).play()
    const pose = { character: id, mode: 'walk', forward: 1 }
    for (let i = -96; i < 120; i++) {
      const seconds = i / 30
      live.update(1 / 30, seconds < 2.4 ? 4 : 0, 0, false, 0, seconds, pose)
      if (i === 13 || i === 74 || i === 84 || i === 119) {
        mixer.setTime(seconds)
        compare(seconds)
      }
    }
  }
})

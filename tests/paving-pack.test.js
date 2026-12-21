import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync, gunzipSync } from 'node:zlib'
import { buildings, obstacles } from '../public/world.js'
import { streetsMap, contactMap } from '../public/paving.js'
import { decodePaving, pavingHeader } from '../public/paving-pack.js'

test('packed road, lane and contact data restore every byte and sampling setting', () => {
  const { routes, lanes } = streetsMap(obstacles)
  const contact = contactMap(buildings, obstacles)
  const expected = { routes, lanes, contact }
  const raw = Buffer.concat([pavingHeader(), ...Object.values(expected).map((x) => x.image.data)])
  const result = gunzipSync(gzipSync(raw))
  const data = result.buffer.slice(result.byteOffset, result.byteOffset + result.byteLength)
  const decoded = decodePaving(data)
  for (const [name, original] of Object.entries(expected)) {
    const actual = decoded[name]
    assert.equal(actual.image.data.buffer, data)
    assert.deepEqual(actual.image.data, original.image.data)
    for (const prop of [
      'flipY',
      'generateMipmaps',
      'magFilter',
      'minFilter',
      'colorSpace',
      'format',
      'type',
    ]) {
      assert.equal(actual[prop], original[prop])
    }
  }
  assert.throws(() => decodePaving(new ArrayBuffer(32)), /长度/)
  const header = new Uint32Array(data, 0, 4)
  for (let i = 0; i < header.length; i++) {
    header[i] ^= 1
    assert.throws(() => decodePaving(data), /版本/)
    header[i] ^= 1
  }
})

// Verify the production HTTP response, including decompression and cache
// revalidation. Use the client decoder instead of a hard-coded file size.
import assert from 'node:assert/strict'
import { decodePaving, pavingURL } from '../public/paving-pack.js'

const origin = process.argv[2] || 'http://127.0.0.1:4173'
const url = new URL(pavingURL, origin)
const head = await fetch(url, { method: 'HEAD' })
assert.equal(head.status, 200)
assert.equal(head.headers.get('content-type'), 'application/octet-stream')
assert.equal(head.headers.get('content-encoding'), 'gzip')
const tag = head.headers.get('etag')
assert.ok(tag)
const cached = await fetch(url, { headers: { 'If-None-Match': tag } })
assert.equal(cached.status, 304)
const missing = await fetch(new URL('/generated/other.bin', origin))
assert.equal(missing.status, 404)
const body = await fetch(url)
assert.equal(body.status, 200)
const raw = await body.arrayBuffer()
const maps = decodePaving(raw)
for (const surface of Object.values(maps)) surface.dispose()
console.log(
  'Verified paving pack:',
  head.headers.get('content-length'),
  'bytes for',
  raw.byteLength,
  'decoded',
)

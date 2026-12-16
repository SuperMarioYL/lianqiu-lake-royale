import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createWorldServer, lanAddresses } from '../server/index.js'
import { inviteLink, qrImage } from '../public/invite.js'

test('LAN suggestions prefer a local adapter, remove duplicates and exclude loopback and public addresses', () => {
  const row = (address, internal = false) => ({ address, internal, family: 'IPv4' })
  const routes = lanAddresses(7123, {
    vpn: [row('100.77.11.7')],
    lo: [row('127.0.0.1', true)],
    en0: [row('192.168.1.6'), row('192.168.1.6')],
    en1: [row('192.0.2.1'), row('172.16.18.9')],
    other: [{ family: 'IPv6', address: '::1' }],
  })
  assert.deepEqual(routes, ['http://192.168.1.6:7123', 'http://172.16.18.9:7123', 'http://100.77.11.7:7123'])
})
test('a local-only listener advertises no QR route and exposes only the invitation library entry point', async (t) => {
  const server = createWorldServer({ fill: false })
  t.after(() => server.close())
  server.http.listen(0, '127.0.0.1')
  await once(server.http, 'listening')
  const origin = 'http://127.0.0.1:' + server.http.address().port
  assert.deepEqual(await (await fetch(origin + '/join-address')).json(), { lan: null, addresses: [] })
  const code = await fetch(origin + '/vendor/invite.js')
  assert.equal(code.status, 200)
  assert.match(code.headers.get('content-type'), /javascript/)
  assert.match(await code.text(), /export const qrcode/)
  assert.equal((await fetch(origin + '/node_modules/qrcode-generator/dist/qrcode.mjs')).status, 404)
})
test('invitations include only the public base and the optional squad fragment, generated locally', async () => {
  const host = 'http://192.168.1.6:4173/?stats=1&tour=71#old'
  const base = 'http://192.168.1.6:4173'
  assert.equal(inviteLink(host), base)
  const joined = inviteLink(host, 'ABY523')
  assert.equal(joined, base + '/#squad=ABY523')
  assert.equal(new URL(joined).search, '')
  const image = await qrImage(joined)
  assert.ok(image.startsWith('data:image/gif;base64,'))
  assert.notEqual(await qrImage(base), image)
})

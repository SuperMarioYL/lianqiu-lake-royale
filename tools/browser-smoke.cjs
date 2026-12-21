// Run against a disposable local server, since this opens real game sessions.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const url = new URL(process.argv[2])
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw Error('Expected a local game server')

async function check(page) {
  const errors = [],
    modules = [],
    sockets = new Set()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (request) => modules.push(new URL(request.url()).pathname))
  page.on('websocket', (ws) => {
    sockets.add(ws)
    ws.on('close', () => sockets.delete(ws))
  })
  page.setDefaultTimeout(90000)
  const click = (selector) => page.locator(selector).click()
  const ready = () =>
    page.waitForFunction(() => {
      const { launch, ready } = window.lakeStats.marks
      return ready >= launch && document.body.classList.contains('ingame')
    })
  const home = () => page.waitForSelector('#home:not([hidden])')
  await page.goto(url.origin + '/?stats=1')
  await page.waitForFunction(() => window.lakeStats?.marks.character)
  await page.waitForFunction(
    () =>
      document.querySelectorAll('#characters canvas').length === 5 &&
      [...document.querySelectorAll('#characters canvas')].every((c) =>
        c
          .getContext('2d')
          .getImageData(0, 0, c.width, c.height)
          .data.some((x) => x !== 0),
      ),
  )
  assert.equal(
    modules.some((name) => ['/world.js', '/terrain.js', '/scene.js'].includes(name)),
    false,
  )
  await click('#characters label:nth-child(2)')
  await click('#previewWalk')
  await click('#previewWalk')
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.getItem('lake.profile')).character),
    'dragon',
  )
  console.log('Lobby ready, no world modules', await page.evaluate(() => window.lakeStats.marks))

  const pack = '**/generated/paving.bin'
  await page.route(pack, (request) => request.fulfill({ body: 'bad' }), { times: 1 })
  await click('#enter')
  await home()
  assert.equal(sockets.size, 0)
  const stalled = Promise.withResolvers()
  const release = Promise.withResolvers()
  await page.route(
    pack,
    async (route) => {
      stalled.resolve()
      await release.promise
      await route.abort().catch(() => {})
    },
    { times: 1 },
  )
  await click('#enter')
  await Promise.race([
    stalled.promise,
    page.waitForSelector('#home:not([hidden])').then(() => {
      throw Error('Unexpected return to lobby')
    }),
  ])
  await click('#cancel')
  await home()
  await click('#home [data-panel="invite"]')
  await click('#newTeam')
  release.resolve()
  await ready()
  assert.equal(sockets.size, 1)
  console.log('Recovered from corrupt data and cancelled load')
  const leave = async () => {
    await click('#menu')
    await click('#leave')
    await home()
  }
  const initial = await page.evaluate(() => window.lakeStats.marks.stage10)
  for (let i = 0; i < 10; i++) {
    await leave()
    await click('#enter')
    await ready()
    await page.waitForTimeout(300)
    assert.equal(sockets.size, 1)
    const { marks, resources } = await page.evaluate(() => window.lakeStats.summary())
    assert.equal(marks.stage10, initial)
    console.log('Re-entry', i + 1, resources.textures, resources.geometries)
  }
  await page.evaluate(() => {
    const gl = document.querySelector('#view').getContext('webgl2')
    const extension = gl.getExtension('WEBGL_lose_context')
    extension.loseContext()
    setTimeout(() => extension.restoreContext(), 400)
  })
  await home()
  await page.waitForFunction(() => window.lakeStats.summary().metrics.contextRestored)
  await click('#visit')
  await page.waitForFunction(() => document.body.classList.contains('touring'))
  assert.equal(sockets.size, 0)
  assert.deepEqual(errors, [])
  console.log('Rebuilt after context loss, tour has no socket')
}

async function main() {
  const browser = await chromium.launch({
    channel: process.env.BROWSER || 'chrome',
    headless: !process.env.HEADED,
  })
  try {
    await check(await browser.newPage())
  } finally {
    await browser.close()
  }
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

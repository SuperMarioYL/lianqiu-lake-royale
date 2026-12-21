// Optional browser driver. See docs/performance.md. No runtime dependencies.
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')

const [base, directory, route = 'play', duration = '60', rounds = '5'] = process.argv.slice(2)
const routes = { play: '', bridge: '&tour=62&light=night&weather=wet', flight: '&tour=69&light=day' }
if (!base || !directory || !Object.hasOwn(routes, route)) {
  throw Error('node tools/benchmark.cjs URL OUTPUT [play|bridge|flight] [seconds] [rounds]')
}
fs.mkdirSync(directory, { recursive: true })
async function measure(page, label) {
  const errors = [],
    stages = []
  const prefix = path.join(directory, label)
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (m) => {
    if (m.text().startsWith('Campus build')) stages.push(m.text())
    if (m.type() === 'error') errors.push(m.text())
  })
  const result = { label, route, base, stages, errors }
  let timeout
  async function run() {
    await page.goto(base + '/?stats=1' + (process.env.FIXED ? '&fixed=1' : '') + routes[route], {
      waitUntil: 'commit',
    })
    if (route === 'play') {
      await page.waitForFunction(() => window.lakeStats?.marks.character)
      await page.click('#enter')
    }
    await page.waitForFunction(() => window.lakeStats?.marks.ready, null, { timeout: 120000 })
    result.startup = await page.evaluate(() => window.lakeStats.summary())
    await page.waitForTimeout(1300)
    const viewport = await page.evaluate(() => {
      const canvas = document.querySelector('#view')
      const gl = canvas.getContext('webgl2')
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      return {
        browser: navigator.userAgent,
        gpu: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        width: canvas.width,
        height: canvas.height,
        ratio: devicePixelRatio,
      }
    })
    result.viewport = viewport
    await page.screenshot({ path: prefix + '.png' })
    if (route === 'play') {
      await page.keyboard.press('Space')
      await page.keyboard.down('KeyW')
      await page.keyboard.down('ArrowRight')
    }
    result.windows = []
    if (process.env.STEADY) await page.evaluate(() => window.lakeStats.resetWindow())
    for (let left = +duration; left > 0; left -= 60) {
      await page.waitForTimeout(1000 * Math.min(left, 60))
      result.windows.push(
        await page.evaluate(() => ({
          ...window.lakeStats.summary(),
          heap: performance.memory?.usedJSHeapSize,
          now: performance.now(),
        })),
      )
      if (left > 60) {
        fs.writeFileSync(prefix + '.json', JSON.stringify(result, null, 2))
        if (process.env.STEADY) await page.evaluate(() => window.lakeStats.resetWindow())
      }
    }
    result.final = await page.evaluate(() => window.lakeStats.summary())
  }
  try {
    await Promise.race([
      run(),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(Error('Browser timeout')), (170 + Number(duration)) * 1000)
      }),
    ])
  } catch (err) {
    errors.push(err.message)
  } finally {
    clearTimeout(timeout)
    fs.writeFileSync(prefix + '.json', JSON.stringify(result, null, 2))
    const m = result.startup?.marks
    console.log(
      label,
      'character',
      m?.character,
      'enter',
      m?.ready - m?.launch,
      'max task',
      result.startup?.metrics.longTask?.max,
      'p95',
      result.final?.metrics.frame?.p95,
      errors,
    )
    if (errors.length) process.exitCode = 1
  }
}
async function main() {
  const browser = await chromium.launch({
    channel: process.env.BROWSER || 'chrome',
    headless: !process.env.HEADED,
  })
  try {
    for (let i = 1; i <= +rounds; i++) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } })
      for (const cache of route === 'play' ? ['cold', 'warm'] : ['cold']) {
        const page = await context.newPage()
        await measure(page, route + '-' + i + '-' + cache)
        await page.close()
      }
      await context.close()
    }
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})

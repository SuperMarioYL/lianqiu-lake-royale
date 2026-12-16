import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../server/match.js'
import { DASH_DURATION, DASH_RECOVERY, stepPlayer, dashWeight } from '../public/motion.js'
import { finishFlight } from '../public/airborne.js'
import { groundY, free, isWater } from '../public/world.js'
import { bridges } from '../public/lake.js'
import { LocalPrediction } from '../public/prediction.js'
const still = { forward: 0, strafe: 0, yaw: 0, pitch: 0 }
const stand = (x = 377, z = 85) => ({ x, y: groundY(x, z), z, air: false, vy: 0 })

function move(p, input, duration, step = 1 / 30, start = 0) {
  let t = 0,
    peak = 0
  while (t < duration - 1e-9) {
    const dt = Math.min(step, duration - t)
    stepPlayer(p, { ...still, ...input, dash: t === 0 }, 'play', start + t + dt, dt)
    peak = Math.max(peak, dashWeight(p))
    t += dt
  }
  return peak
}
test('energy slide has a single frame-rate independent arc and fixed recovery', () => {
  for (const dt of [1 / 15, 1 / 30, 1 / 60, 1 / 144, 0.12]) {
    const p = stand()
    const peak = move(p, {}, DASH_DURATION, dt)
    assert.ok(peak > 0.96 && peak <= 1)
    assert.ok(Math.abs(85 - p.z - 12.5 * DASH_DURATION) < 1e-7)
    assert.equal(dashWeight(p), 0)
    const after = p.z
    move(p, {}, 0.8, dt, DASH_DURATION)
    assert.equal(p.z, after)
    move(p, {}, DASH_DURATION, dt, DASH_RECOVERY)
    assert.ok(p.z < after - 5)
  }
})
test('slide direction follows lateral input, and thin railings and dry banks remain solid', () => {
  const lateral = stand(375, 85)
  move(lateral, { strafe: 1 }, DASH_DURATION)
  assert.ok(lateral.x > 380 && lateral.z === 85)
  for (const b of bridges) {
    const p = stand(b.x, b.z + b.d / 2 - 2)
    move(p, { yaw: Math.PI }, 0.7, 0.12)
    assert.ok(!isWater(p.x, p.z) && free(p.x, p.z))
    assert.equal(p.y, groundY(p.x, p.z))
    assert.ok(p.z < b.z + b.d / 2)
  }
})
test('jump and focus take priority; a slide cannot be carried in from air, water or a vehicle', () => {
  for (const test of [
    { air: true, vy: -1, y: 7 },
    { car: 0 },
    { y: -1.25 },
    { focus: true },
    { jump: true },
  ]) {
    const p = { ...stand(), ...test }
    move(p, test, 0.055)
    assert.equal(p.z, 85)
    assert.equal(dashWeight(p), 0)
    assert.equal(p.dashReady, undefined)
  }
})
test('the server and predicting client spend a short tap once and release it on disconnect', () => {
  const game = new Match([{ id: 'me' }], { fill: false })
  const p = game.players[0]
  Object.assign(p, stand())
  finishFlight(p)
  const model = new LocalPrediction()
  const packet = { ...game.snapshot(), cars: [] }
  model.accept(packet, packet.players[0], 0)
  for (const seq of [0, 1]) {
    const input = { ...still, dash: seq === 0 }
    model.sent(seq, input, seq * 33)
    game.input('me', { seq, ...input })
    game.tick(1 / 30)
  }
  const frame = model.sample(1 / 60, still, game.time, 33)
  assert.ok(Math.abs(p.z - frame.player.z) < 0.0001)
  assert.ok(p.dash > 0)
  assert.equal(p.dashReady, DASH_RECOVERY)
  const prev = p.z
  game.clearInput('me')
  game.tick(0.1)
  assert.equal(p.z, prev)
  assert.equal(p.dash, 0)
  assert.equal(p.dashReady, DASH_RECOVERY)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { board } from '../public/airborne.js'
import { banksAt, tramSpan } from '../public/lake.js'
import { stepPlayer } from '../public/motion.js'
import { avenueZ } from '../public/paths.js'
import { BODY_RADIUS, footCeiling, free, groundY, isWater, obstacles } from '../public/world.js'

const still = { yaw: 0, strafe: 0, forward: 0 }
const standing = (x, z, y = groundY(x, z)) => ({ x, y, z, vy: 0, air: false })

function advance(p, duration, frame, input = {}) {
  for (let t = 0; t < duration - 1e-9; t += frame) {
    const dt = Math.min(frame, duration - t)
    stepPlayer(p, { ...still, ...input, jump: t === 0 && input.jump }, 'play', t + dt, dt)
  }
}

test('a press 100 ms before landing on the deck launches once, even inside a long frame', () => {
  for (const frame of [1 / 60, 1 / 30, 0.12]) {
    const p = standing(0, 0)
    const deck = p.y
    advance(p, 0.6, frame, { jump: true })
    assert.ok(p.air && p.vy < 0)
    advance(p, 0.2, frame, { jump: true })
    // The first jump lasts 700 ms. The next jump is now exactly 100 ms old.
    assert.ok(Math.abs(p.y - deck - 0.6) < 1e-8)
    assert.ok(Math.abs(p.vy - 5) < 1e-8)
    advance(p, 0.7, frame)
    assert.equal(p.y, deck)
    assert.equal(p.air, false)
  }
})

test('an early second press cannot boost ascent or queue another jump beyond the window', () => {
  for (const when of [0.05, 0.55, 0.579]) {
    const p = standing(0, 0)
    const start = p.y
    advance(p, when, 1 / 30, { jump: true })
    advance(p, 0.6 - when, 1 / 30, { jump: true })
    assert.ok(Math.abs(p.y - start - 0.6) < 1e-8)
    advance(p, 0.25, 0.12)
    assert.equal(p.y, start)
    assert.equal(p.air, false)
  }
})

test('edge grace belongs to the step off a bench, including one late in a long frame', () => {
  const bench = obstacles.find((o) => o.kind === 'bench' && o.base === 0 && free(o.x + o.w / 2 + 1, o.z, 0.9))
  const edge = bench.x + bench.w / 2 + BODY_RADIUS
  for (const [duration, frame, inset, allowed] of [
    [2 / 30, 1 / 30, 0.04, true],
    [3 / 30, 1 / 30, 0.04, false],
    [0.089, 1 / 60, 0.04, true],
    [0.091, 1 / 60, 0.04, false],
    [0.12, 0.12, 0.35, true],
    [0.12, 0.12, 0.04, false],
  ]) {
    const p = standing(edge - inset, bench.z, bench.top)
    advance(p, duration, frame, { strafe: 1 })
    assert.ok(p.x > edge && p.air && p.vy < 0)
    advance(p, 1 / 30, frame, { jump: true })
    assert.equal(p.vy > 0, allowed)
    advance(p, 1, frame)
    assert.equal(p.air, false)
    assert.equal(p.y, groundY(p.x, p.z))
  }
})

test('a buffered jump below a bridge obeys the same low ceiling', () => {
  const x = tramSpan.from + 0.7
  const z = avenueZ(x)
  const ceiling = footCeiling(x, z, 0)
  assert.ok(ceiling > 0 && ceiling < 0.2)
  const p = { ...standing(x, z, 0.04), air: true, vy: -0.5 }
  let peak = 0
  for (let i = 0; i < 20; i++) {
    advance(p, 1 / 30, 1 / 30, { jump: i === 0 })
    peak = Math.max(peak, p.y)
    assert.ok(p.y >= 0 && p.y <= ceiling)
  }
  assert.equal(peak, ceiling)
  assert.equal(p.y, 0)
})

test('buffering a second jump against a wall cannot raise the peak or bypass the wall', () => {
  const wall = obstacles.find((o) => {
    const start = o.x - o.w / 2 - 1
    return o.kind === 'wall' && o.base === 0 && groundY(start, o.z) === 0 && free(start, o.z, 0.91)
  })
  const edge = wall.x - wall.w / 2 - BODY_RADIUS
  for (const dt of [1 / 30, 0.12]) {
    const p = standing(edge - 0.5, wall.z)
    let secondPeak = 0
    for (let i = 0; i * dt < 1.6; i++) {
      const jump = i === 0 || i === Math.round(0.6 / dt)
      advance(p, dt, dt, { strafe: 1, sprint: true, jump })
      assert.ok(p.x <= edge)
      if (i * dt > 0.7) secondPeak = Math.max(secondPeak, p.y)
    }
    assert.ok(secondPeak > 1.2 && secondPeak < 1.23)
    assert.equal(p.air, false)
  }
})

test('falling into the lake does not grant a second push off the bank or a buffered water jump', () => {
  const z = -40
  const p = standing(banksAt(z)[0] - 0.05, z)
  advance(p, 1 / 30, 1 / 30, { strafe: 1 })
  assert.ok(p.air && isWater(p.x, p.z))
  advance(p, 0.24, 0.12, { jump: true })
  assert.ok(p.vy < 0)
  advance(p, 0.2, 0.12, { jump: true })
  assert.equal(p.y, groundY(p.x, p.z))
  assert.equal(p.air, false)
})

test('driving and boarding discard both ground jump timers', () => {
  for (const phase of ['play', 'drop']) {
    const p = { ...standing(0, 0), index: 0, jumpGrace: 0.05, jumpBuffer: 0.07 }
    if (phase === 'drop') board(p, 0)
    else p.car = 0
    const start = p.x
    stepPlayer(p, { ...still, strafe: 1, jump: true }, phase, 0.04, 0.04)
    assert.equal(p.jumpBuffer, 0)
    assert.equal(p.jumpGrace, 0)
    if (phase === 'play') assert.equal(p.x, start)
    else assert.ok(p.drop < 1)
  }
})

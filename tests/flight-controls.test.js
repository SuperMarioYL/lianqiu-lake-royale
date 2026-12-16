import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Controls } from '../public/controls.js'

function setup(t) {
  const canvas = new EventTarget()
  canvas.focus = () => {}
  const touch = new EventTarget()
  const stick = {
    querySelector: () => ({ style: {} }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
    setPointerCapture() {},
    hasPointerCapture() {
      return false
    },
  }
  globalThis.window = new EventTarget()
  globalThis.document = Object.assign(new EventTarget(), {
    body: { classList: { contains: (name) => name === 'ingame' } },
    getElementById: (id) => (id === 'stick' ? stick : touch),
  })
  globalThis.innerWidth = 840
  t.after(() => {
    delete globalThis.window
    delete globalThis.document
    delete globalThis.innerWidth
  })
  const ctrl = new Controls(canvas, {})
  ctrl.enabled = true
  ctrl.setFlight('plane')
  return { ctrl, stick, canvas }
}

test('a tap is consumed once and crossing the ramp cannot replay a second action', (t) => {
  const { ctrl } = setup(t)
  ctrl.airAction()
  ctrl.airAction()
  assert.ok(ctrl.read().jump)
  assert.ok(ctrl.read(true).jump)
  assert.equal(ctrl.read(true).jump, false)
  ctrl.airAction()
  ctrl.setFlight('dive')
  assert.equal(ctrl.read(true).jump, false)
  ctrl.airAction()
  assert.equal(ctrl.read(true).jump, true)
  ctrl.setFlight('glide')
  ctrl.airAction()
  assert.equal(ctrl.read(true).jump, false)
  ctrl.setFlight(null)
  ctrl.airAction()
  assert.equal(ctrl.read(true).jump, false)
})

test('held movement can steer while descending without carrying an air action through touchdown', (t) => {
  const { ctrl } = setup(t)
  const down = (code) => window.dispatchEvent(Object.assign(new Event('keydown'), { code }))
  ctrl.setFlight('dive')
  down('KeyF')
  down('KeyW')
  down('KeyA')
  assert.equal(ctrl.read(true).interact, true)
  assert.equal(ctrl.read(true).interact, false)
  ctrl.setFlight('glide')
  down('Space')
  down('Enter')
  down('KeyQ')
  down('KeyR')
  assert.equal(ctrl.read().fire, false)
  ctrl.setFlight(null)
  const landed = ctrl.read(true)
  assert.equal(landed.forward, 1)
  assert.equal(landed.strafe, -1)
  for (const key of ['jump', 'fire', 'interact', 'recharge', 'heal']) assert.equal(landed[key], false)
  ctrl.driving = true
  down('Space')
  assert.equal(ctrl.read(true).jump, false)
  window.dispatchEvent(new Event('blur'))
  assert.equal(ctrl.read().forward, 0)
})

test('a second finger can steer while the first holds the stick through canopy inflation', (t) => {
  const { ctrl, stick, canvas } = setup(t)
  ctrl.setFlight('dive')
  canvas.setPointerCapture = () => {}
  canvas.hasPointerCapture = () => false
  const pointer = (pointerId, clientX, clientY) => ({ pointerId, clientX, clientY, preventDefault() {} })
  ctrl.pointerDown(pointer(1, 50, 0), stick, 'stick')
  ctrl.pointerDown(pointer(2, 525, 180), canvas, 'look')
  ctrl.airAction()
  assert.equal(ctrl.read(true).jump, true)
  ctrl.setFlight('glide')
  ctrl.pointerMove(pointer(2, 625, 195))
  const input = ctrl.read(true)
  assert.ok(input.forward > 0.99 && input.sprint && input.yaw > 0.4 && input.pitch < 0)
  ctrl.pointerMove(pointer(1, 50, 98))
  assert.ok(ctrl.read().forward < -0.95)
  ctrl.enabled = false
  assert.equal(ctrl.pointers.size, 0)
  assert.equal(ctrl.read().forward, 0)
  ctrl.airAction()
  assert.equal(ctrl.read(true).jump, false)
})

test('party and race shortcuts stay out of text inputs and a cancelled send preserves a slide edge', (t) => {
  const { ctrl } = setup(t)
  const calls = []
  ctrl.onBoarding = () => calls.push('board')
  ctrl.onMeet = () => calls.push('meet')
  ctrl.onSupport = () => calls.push('support')
  ctrl.onPanel = (panel) => calls.push(panel)
  const key = (code, repeat = false, field = false) =>
    ctrl.keyDown({ code, repeat, target: { matches: () => field }, preventDefault() {} })
  for (const k of ['KeyB', 'KeyP', 'KeyT', 'KeyG', 'KeyE']) key(k, false, true)
  assert.deepEqual(calls, [])
  key('KeyB')
  key('KeyB', true)
  ctrl.setFlight(null)
  key('KeyB')
  key('KeyP')
  key('KeyT')
  key('KeyG')
  key('KeyE')
  assert.deepEqual(calls, ['board', 'invite', 'challenges', 'meet', 'support'])
  ctrl.dashAction()
  assert.ok(ctrl.read().dash)
  assert.equal(ctrl.read(true).dash, true)
  assert.equal(ctrl.read(true).dash, false)
  ctrl.driving = true
  key('KeyC')
  assert.equal(ctrl.read(true).dash, false)
})

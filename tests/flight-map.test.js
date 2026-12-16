import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GameMap } from '../public/map.js'
import { groundY } from '../public/world.js'
import { carrierAt, altitude, board, stepFlight, FERRY_PERIOD } from '../public/airborne.js'
import { createCars } from '../public/driving.js'
import { vehicleSpec } from '../public/fleet.js'

// Record only the dynamic CSS-pixel commands; painting the atlas is a no-op.
function canvas(width, height) {
  const listeners = {},
    draw = []
  const noop = () => {}
  const ctx = new Proxy(
    {
      createLinearGradient: () => ({ addColorStop: noop }),
      measureText: (s) => ({ width: s.length * 8 }),
      drawImage: (_, ...args) => draw.push(['atlas', ...args]),
      fillText: (text) => draw.push(['label', text]),
      fillRect: (...args) => draw.push(['rect', ...args]),
      translate: (...args) => draw.push(['translate', ...args]),
      lineTo: (...args) => draw.push(['line', ...args]),
      setLineDash: (pattern) => draw.push(['dash', ...pattern]),
      arc: (...args) => draw.push(['arc', ...args]),
    },
    { get: (target, key) => target[key] ?? noop },
  )
  return {
    clientWidth: width,
    clientHeight: height,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    setAttribute: noop,
    addEventListener: (key, fn) => {
      listeners[key] = fn
    },
    listeners,
    draw,
  }
}

function setup(t, width = 900) {
  const mini = canvas(84, 84),
    full = canvas(width, Math.round((width * 816) / 2364))
  const atlas = canvas(1, 1)
  atlas.getContext().arc = atlas.getContext().lineTo = () => {}
  globalThis.window = { devicePixelRatio: 2 }
  globalThis.document = { createElement: () => atlas }
  t.after(() => {
    delete globalThis.window
    delete globalThis.document
  })
  const map = new GameMap(mini, full)
  const state = { time: FERRY_PERIOD - 0.55, cars: createCars(), events: [], items: [] }
  const me = { id: 'visitor', index: 0 }
  board(me, state.time)
  function draw(expanded = true) {
    const calls = (expanded ? full : mini).draw
    calls.length = 0
    map.last = -Infinity
    map.update(me, state, expanded)
    return calls
  }
  return { me, state, map, full, draw }
}

test('the marked flight interval ends at a fixed point across a lap and disappears after exit', (t) => {
  const { me, state, map, draw } = setup(t)
  const end = carrierAt(state.time + me.drop)
  for (const dt of [0, 0.725]) {
    state.time += dt
    stepFlight(me, {}, state.time, dt)
    const calls = draw()
    const plane = carrierAt(state.time)
    const at = (op, p) =>
      calls.some(
        ([kind, u, v]) => kind === op && Math.hypot(u - map.view.left(p.z), v - map.view.top(p.x)) < 0.001,
      )
    assert.ok(at('translate', plane))
    assert.ok(!at('translate', me))
    assert.ok(calls.some(([kind, d]) => kind === 'dash' && d > 0))
    assert.ok(at('line', end) && at('arc', end))
    assert.ok(calls.some(([kind, text]) => kind === 'label' && text.includes('机上')))
  }
  for (const stage of ['dive', 'glide']) {
    // Allow the passenger to cross the ramp before the descent begins.
    state.time += 0.6
    stepFlight(me, { jump: true, yaw: 0, strafe: 1 }, state.time, 0.6)
    assert.equal(me.flight, stage)
    const calls = draw()
    assert.ok(!calls.some(([kind, d]) => kind === 'dash' && d > 0))
    assert.ok(calls.some(([kind, text]) => kind === 'label' && text.includes(Math.ceil(altitude(me)) + ' m')))
  }
})

test('the airborne mini-map smoothly returns to the original ground scale', (t) => {
  const { me, draw } = setup(t)
  const scale = () => draw(false).find((c) => c[0] === 'atlas')[3]
  const aboard = scale()
  Object.assign(me, { flight: 'glide', y: 40, yaw: 0, airVX: 12, airVZ: 0 })
  const above = scale()
  assert.ok(aboard < above)
  // Looking east and moving south places the course arc to the right of
  // the upwards-facing arrow in its local coordinate system.
  const course = draw(false).find(([kind, x, y, r]) => kind === 'arc' && x === 0 && y === 0 && r === 14)
  assert.equal((course[4] + course[5]) / 2, 0)
  me.flight = null
  const ground = scale()
  assert.ok(above < ground)
  me.flight = 'glide'
  me.y = groundY(me.x, me.z)
  assert.equal(scale(), ground)
})

test('narrow overviews expand district initials to full names on zoom and allow arbitrary pins', (t) => {
  const { map, full, draw } = setup(t, 320)
  assert.ok(draw().some(([type, text]) => type === 'label' && text === 'G'))
  map.scaleBy(1)
  assert.ok(draw().some(([type, text]) => type === 'label' && text.startsWith('G ')))
  const x = map.view.x,
    z = map.view.z
  const tap = () => full.listeners.click({ clientX: map.view.left(z), clientY: map.view.top(x) })
  tap()
  assert.deepEqual(map.waypoint, { x, z })
  tap()
  assert.equal(map.waypoint, null)
})

test('a touch waypoint follows each parked motorcycle and clears when it is taken', (t) => {
  const { map, state, full, draw } = setup(t, 320)
  draw()
  function tap(p) {
    full.listeners.click({ clientX: map.view.left(p.z), clientY: map.view.top(p.x), pointerType: 'touch' })
  }
  for (const car of state.cars) {
    tap(car)
    assert.equal(map.waypoint?.carId, car.id)
    const calls = draw()
    assert.ok(calls.some(([type, text]) => type === 'label' && text.startsWith(vehicleSpec(car.id).name)))
    const u = map.view.left(car.z),
      v = map.view.top(car.x)
    // The distance badge should not cover the selected vehicle.
    for (const [type, x, y, w, h] of calls) {
      if (type !== 'rect' || w < 80 || w >= full.clientWidth) continue
      assert.ok(u < x || u > x + w || v < y || v > y + h)
    }
    tap(car)
    assert.equal(map.waypoint, null)
  }
  for (const bike of state.cars.filter((car) => vehicleSpec(car.id).kind === 'bike')) {
    tap(bike)
    assert.deepEqual(map.waypoint, { x: bike.x, z: bike.z, carId: bike.id, name: vehicleSpec(bike.id).name })
    tap(bike)
    assert.equal(map.waypoint, null)
    map.scaleBy(1, map.view.left(bike.z), map.view.top(bike.x))
    draw()
    tap(bike)
    assert.equal(map.waypoint.carId, bike.id)
    bike.driver = 'rider'
    draw()
    assert.equal(map.waypoint, null)
    map.scaleBy(-1)
    draw()
  }
  assert.equal(state.cars.filter((c) => c.driver === 'rider').length, 4)
})

test('zoom button hit areas follow the narrow vertical layout and the wide horizontal layout', (t) => {
  for (const w of [284, 320, 800]) {
    const { map, full, draw } = setup(t, w)
    const controls = draw().filter(
      ([type, x, y, width, height]) => type === 'rect' && width === height && width >= 24,
    )
    assert.equal(controls.length, 2)
    // Plus is above minus on phones and to its right on desktop.
    assert.equal(controls[0][1] === controls[1][1], w < 380)
    controls.sort((a, b) => (w < 380 ? a[2] - b[2] : b[1] - a[1]))
    const tap = ([, x, y, width, height]) =>
      full.listeners.click({ clientX: x + width / 2, clientY: y + height / 2, pointerType: 'touch' })
    tap(controls[0])
    assert.equal(map.zoom.level, 1)
    tap(controls[1])
    assert.equal(map.zoom.level, 0)
  }
})

test('the altimeter uses the exact map reading and the route follows the displayed ferry clock', (t) => {
  const { map, me, state, full } = setup(t)
  const time = state.time + 0.113
  const plane = carrierAt(time)
  const height = map.update(me, state, true, time)
  assert.equal(height, Math.ceil(altitude(me)))
  assert.ok(full.draw.some(([op, label]) => op === 'label' && label.endsWith(height + ' m')))
  assert.ok(
    full.draw.some(
      ([op, x, z]) =>
        op === 'translate' && Math.hypot(x - map.view.left(plane.z), z - map.view.top(plane.x)) < 0.001,
    ),
  )
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GameMap } from '../public/map.js'
import { courses } from '../public/courses.js'
import { createCars } from '../public/driving.js'
import { board } from '../public/airborne.js'
import { DROP_LAND, DROP_PERIOD } from '../public/challenges.js'
import { supplySpec, supplyTiers } from '../public/supplies.js'

function canvas(width, height) {
  const listeners = {}
  const labels = [],
    circles = [],
    rects = []
  const noop = () => {}
  const ctx = new Proxy(
    {
      createLinearGradient: () => ({ addColorStop: noop }),
      measureText: (s) => ({ width: s.length * 7 }),
      fillText: (text, x, y) => labels.push({ text, x, y }),
      fillRect: (x, y, w, h) => rects.push({ x, y, w, h, color: ctx.fillStyle }),
      arc: (x, y, r) => circles.push({ x, y, r }),
    },
    { get: (target, key) => target[key] ?? noop },
  )
  return {
    clientWidth: width,
    clientHeight: height,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width, height }),
    setAttribute: noop,
    setPointerCapture: noop,
    addEventListener: (key, fn) => {
      listeners[key] = fn
    },
    listeners,
    labels,
    circles,
    rects,
  }
}

function setup(t, width = 900, courses = []) {
  globalThis.window = { devicePixelRatio: 2 }
  const atlas = canvas(1, 1)
  atlas.getContext().arc = atlas.getContext().fillRect = () => {}
  globalThis.document = { createElement: () => atlas }
  t.after(() => {
    delete globalThis.window
    delete globalThis.document
  })
  const mini = canvas(84, 84),
    full = canvas(width, Math.round((width * 816) / 2364))
  const selected = [],
    marked = []
  const map = new GameMap(mini, full, {
    courses,
    onCourse: (id) => selected.push(id),
    onWaypoint: (p) => marked.push(p),
  })
  const me = { id: 'me', index: 0, name: '我', x: -100, z: 200, yaw: 0, squad: 'red', race: null }
  const state = { players: [me], time: 30, events: [], items: [], cars: [], pings: [] }
  const draw = (expanded = true) => {
    const ctx = expanded ? full : mini
    ctx.labels.length = ctx.circles.length = ctx.rects.length = 0
    map.last = -Infinity
    map.update(me, state, expanded)
    return ctx.labels.map((l) => l.text)
  }
  const click = (x, y) => full.listeners.click({ clientX: x, clientY: y, pointerType: 'touch' })
  const tap = (point) => click(map.view.left(point.z), map.view.top(point.x))
  return { map, me, state, mini, full, draw, click, tap, marked, selected }
}

const gates = [
  { x: 0, z: 0 },
  { x: 60, z: -200 },
  { x: 120, z: -420 },
  { x: 180, z: -650 },
]
const course = { id: 0, name: '环湖', gates, radius: 4.6, length: 700 }

test('the closest of a flag, parked vehicle and existing pin wins on a phone', (t) => {
  const { map, state, draw, tap, selected, marked } = setup(t, 320, [course])
  const car = { id: 8, driver: null, x: 0, z: 60 }
  state.cars.push(car)
  draw()
  assert.ok(map.view.scale * 60 < 14)
  tap(car)
  assert.equal(marked[0].carId, 8)
  tap(gates[0])
  assert.deepEqual(selected, [0])
  assert.equal(marked.length, 1)
  tap(car)
  assert.equal(marked[1], null)
  map.setWaypoint(0, 47)
  tap(car)
  assert.equal(marked[2].carId, 8)
  car.driver = 'other'
  draw()
  assert.equal(map.waypoint, null)
  assert.equal(marked.length, 3)
})

test('a flag sharing the same point as a parked vehicle remains selectable by its displaced icon', (t) => {
  const { map, state, draw, click, tap, selected, marked, full } = setup(t, 320, [course])
  const car = { id: 2, driver: null, ...gates[0] }
  state.cars.push(car)
  draw()
  const flag = full.circles.find(({ x, y, r }) => x > 0 && y > 0 && r >= 5)
  assert.ok(flag)
  assert.ok(Math.hypot(flag.x - map.view.left(car.z), flag.y - map.view.top(car.x)) > 10)
  tap(car)
  click(flag.x, flag.y)
  assert.equal(marked[0].carId, car.id)
  assert.deepEqual(selected, [0])
})

test('only deliberate pin gestures publish changes across wheel zoom, drag and programmatic clears', (t) => {
  const { map, draw, tap, marked, full } = setup(t, 320)
  const input = full.listeners
  draw()
  input.wheel({ deltaY: -1, preventDefault() {}, clientX: 160, clientY: 55 })
  draw()
  assert.equal(map.zoom.level, 1)
  input.pointerdown({ isPrimary: true, button: 0, clientX: 100, clientY: 75 })
  input.pointermove({ isPrimary: true, buttons: 1, clientX: 125, clientY: 60 })
  draw()
  tap(gates[0])
  assert.equal(marked.length, 0)
  tap(gates[0])
  assert.ok(Math.hypot(marked[0].x, marked[0].z) < 0.001)
  tap(gates[0])
  assert.equal(marked[1], null)
  map.setWaypoint(12, 24)
  map.setWaypoint(null)
  assert.equal(marked.length, 2)
})

test('both maps show only online squad members and their unexpired pings', (t) => {
  const { me, state, draw, map } = setup(t)
  state.players.push(
    { ...me, id: 'mate', name: '河畔', x: -100, z: 245 },
    { ...me, id: 'away', name: '风', x: -160, z: 132, away: true },
    { ...me, id: 'rival', name: '山', x: -160, z: 260, squad: 'blue' },
  )
  for (const id of ['mate', 'away', 'rival']) state.pings.push({ id, x: -100, z: 155, until: 31 })
  for (const expanded of [true, false]) {
    const labels = draw(expanded)
    assert.equal(labels.filter((s) => s === '河').length, 2)
    assert.ok(!labels.includes('风') && !labels.includes('山') && !labels.includes('我'))
  }
  state.time = 31
  assert.equal(draw().filter((s) => s === '河').length, 1)
  state.pings.push({ id: me.id, x: 125, z: -420, until: 32 })
  assert.ok(draw().includes('我'))
  map.setWaypoint(125, -420)
  assert.ok(!draw().includes('我'))
  me.squad = ''
  assert.ok(!draw().includes('河'))
})

test('coincident teammates with identical initials receive distinct identifiers clear of the player', (t) => {
  const { me, state, full, draw, map } = setup(t, 320)
  state.players.push({ ...me, id: 'a', name: '云舟', index: 2 }, { ...me, id: 'b', name: '云海', index: 7 })
  draw()
  const tags = full.labels.filter(({ text }) => text === '3' || text === '8')
  assert.equal(tags.length, 2)
  for (const tag of tags) assert.ok(Math.hypot(tag.x - map.view.left(me.z), tag.y - map.view.top(me.x)) > 12)
  assert.ok(Math.hypot(tags[0].x - tags[1].x, tags[0].y - tags[1].y) > 12)
})

test('following a course replaces starts with ordered remaining gates and a minimap edge guide', (t) => {
  const { me, draw, tap, selected, marked, mini } = setup(t, 900, [course])
  draw()
  tap(gates[0])
  me.race = { course: 0, next: 0, started: null }
  assert.deepEqual(
    draw().filter((s) => /^\d+$/.test(s)),
    ['1', '2', '3', '4'],
  )
  tap(gates[0])
  assert.deepEqual(selected, [0])
  assert.equal(marked.length, 1)
  me.race = { course: 0, next: 2, started: 0 }
  assert.deepEqual(
    draw().filter((s) => /^\d+$/.test(s)),
    ['3', '4'],
  )
  draw(false)
  const next = mini.labels.find((l) => l.text === '3')
  assert.ok(next && next.x > 42 && next.y > 42)
  assert.ok(Math.hypot(next.x - 42, next.y - 42) < 36)
  me.race = null
  assert.ok(!draw().includes('3'))
})

test('a zoomed-in course title selects the same route as the flag', (t) => {
  const { map, draw, full, click, selected, marked } = setup(t, 900, [course])
  draw()
  map.scaleBy(1, map.view.left(0), map.view.top(0))
  draw()
  const title = full.labels.find(({ text }) => text === course.name)
  assert.ok(title)
  click(title.x, title.y)
  assert.deepEqual(selected, [course.id])
  assert.equal(marked.length, 0)
})

test('following a teammate anchors their tag inside the ring without replacing my rally ping', (t) => {
  const { map, me, state, draw, full, marked } = setup(t)
  const mate = { ...me, id: 'mate', name: '秦舟', x: 50, z: -300 }
  state.players.push(mate)
  state.pings.push({ id: me.id, x: 210, z: 300, until: 40 })
  map.setWaypoint(mate.x, mate.z)
  Object.assign(map.waypoint, { name: mate.name, ally: mate.id })
  const labels = draw()
  assert.ok(labels.includes('我'))
  const tags = full.labels.filter(({ text }) => text === '秦')
  assert.equal(tags.length, 1)
  assert.ok(Math.hypot(tags[0].x - map.view.left(mate.z), tags[0].y - map.view.top(mate.x)) < 1)
  assert.equal(marked.length, 0)
})

test('a reserved car awaiting a new driver is not advertised as empty', (t) => {
  const { state, draw, tap, marked } = setup(t)
  const car = { id: 1, x: 0, z: 0, driver: null, passengers: ['rider'] }
  state.cars.push(car)
  draw()
  tap(car)
  assert.ok(marked[0] && marked[0].carId == null)
})

test('campus starts and parking spots stay individually selectable on a 320 px overview', (t) => {
  const { map, me, state, draw, tap, selected, marked } = setup(t, 320, courses)
  state.cars = createCars()
  for (const route of courses) {
    Object.assign(me, route.gates[0])
    map.setWaypoint(state.cars[2].x, state.cars[2].z, state.cars[2].id)
    draw()
    for (const entry of courses) {
      tap(entry.gates[0])
      assert.equal(selected.pop(), entry.id)
    }
    assert.equal(marked.length, 0)
  }
  map.setWaypoint(null)
  draw()
  for (const car of state.cars) {
    tap(car)
    assert.equal(marked.pop().carId, car.id)
    tap(car)
    assert.equal(marked.pop(), null)
  }
})

test('each campus checkpoint is visible from the preceding gate on the smallest minimap', (t) => {
  const { map, me, state, draw } = setup(t, 320, courses)
  state.cars = createCars()
  map.setWaypoint(state.cars[2].x, state.cars[2].z, state.cars[2].id)
  for (const entry of courses) {
    for (const [next, gate] of entry.gates.entries()) {
      Object.assign(me, entry.gates[next - 1] || gate)
      me.race = { course: entry.id, next, started: next ? 0 : null }
      assert.ok(draw(false).includes(String(next + 1)), entry.name + ' ' + (next + 1))
    }
  }
})

test('the flight overlay and selected vehicle leave the course flags tappable on small landscape screens', (t) => {
  const { map, state, me, draw, tap, selected, marked } = setup(t, 284, courses)
  state.cars = createCars()
  for (const time of [0.317, 9.317, 86.317, 88.317]) {
    state.time = time
    board(me, time)
    const car = state.cars[Math.floor(time) % state.cars.length]
    map.setWaypoint(car.x, car.z, car.id)
    draw()
    for (const entry of courses) {
      tap(entry.gates[0])
      assert.equal(selected.pop(), entry.id)
    }
    assert.equal(marked.length, 0)
  }
})

test('airborne crates lose their canopy at landing, on both maps', (t) => {
  const { map, me, state, mini, full, draw } = setup(t)
  me.squad = null
  state.drops = [{ id: 0, x: me.x, z: me.z + 35, claimedAt: null }]
  const canopy = (ctx) => ctx.circles.some(({ x, y, r }) => x === 0 && y === -2 && r === 8)
  for (const expanded of [true, false]) {
    const canvas = expanded ? full : mini
    state.dropPhase = DROP_LAND - 0.01
    draw(expanded)
    assert.ok(canopy(canvas))
    state.dropPhase = DROP_LAND
    canvas.circles.length = 0
    // A landing between two 20 Hz refreshes still updates the icon.
    map.last = performance.now()
    assert.equal(map.update(me, state, expanded), 0)
    assert.ok(!canopy(canvas))
  }
})

test('delivery zero can be shared and cancelled, and claiming it removes both pin and hit target', (t) => {
  const { map, me, state, draw, tap, marked } = setup(t)
  me.squad = null
  const drop = { id: 0, x: 95, y: 0, z: -130, claimedAt: null }
  state.dropPhase = DROP_LAND
  state.drops = [drop, { id: 1, x: -60, z: -120, claimedAt: 0 }]
  draw()
  tap(drop)
  assert.deepEqual(marked[0], { x: 95, z: -130, name: '巡回补给', dropId: 0 })
  assert.ok(draw().some((s) => s.includes('巡回补给')))
  tap(drop)
  assert.equal(marked[1], null)
  tap(drop)
  drop.claimedAt = DROP_LAND + 1
  map.last = performance.now()
  map.update(me, state, true)
  assert.equal(map.waypoint, null)
  assert.equal(marked.length, 3)
  for (const unavailable of state.drops) {
    tap(unavailable)
    assert.equal(map.waypoint.dropId, undefined)
  }
})

test('a fresh delivery at another site clears only a supply pin, silently', (t) => {
  const { map, state, draw, marked } = setup(t)
  const drop = { id: 2, x: -150, z: 380, claimedAt: null }
  state.drops = [drop]
  state.dropPhase = DROP_PERIOD - 0.05
  map.setWaypoint(drop.x, drop.z)
  Object.assign(map.waypoint, { dropId: drop.id, name: '巡回补给' })
  draw()
  assert.equal(map.waypoint.dropId, 2)
  state.dropPhase = 0.02
  drop.x += 80
  draw(false)
  assert.equal(map.waypoint, null)
  map.setWaypoint(drop.x, drop.z)
  state.drops = []
  draw()
  assert.deepEqual(map.waypoint, { x: drop.x, z: drop.z })
  assert.deepEqual(marked, [])
})

test('a delivery near the zoom buttons stays selectable during a race and avoids a nearby flag', (t) => {
  const { map, state, me, draw, click, tap, selected, marked } = setup(t, 320, [course])
  state.cars = createCars()
  state.drops = [
    { id: 0, x: 191, z: -1317, claimedAt: null },
    { id: 1, x: 0, z: 2, claimedAt: null },
  ]
  state.dropPhase = 0
  draw()
  tap(gates[0])
  assert.deepEqual(selected, [0])
  function choose(drop) {
    const icon = map.targets.find((t) => t.drop?.id === drop.id)
    assert.ok(icon)
    click(icon.x, icon.y)
    assert.equal(map.zoom.level, 0)
  }
  for (const drop of state.drops) {
    choose(drop)
    assert.deepEqual(marked.pop(), { x: drop.x, z: drop.z, name: '巡回补给', dropId: drop.id })
    draw()
    choose(drop)
    assert.equal(marked.pop(), null)
    me.race = { course: 0, next: 1, started: 1 }
    assert.ok(draw().includes('2'))
  }
})

test('ground tiers retain distinct device, chip and array silhouettes at both map scales', (t) => {
  const { map, me, state, draw, mini, full } = setup(t)
  state.items = supplyTiers.map((tier, id) => ({ id, tier, x: me.x + 20, z: me.z + 30 * (1 - id) }))
  for (const canvas of [mini, full]) {
    if (canvas === full) {
      draw()
      map.scaleBy(1, map.view.left(me.z), map.view.top(me.x))
    }
    draw(canvas === full)
    const [device, chip, array] = supplyTiers.map((tier) =>
      canvas.rects.filter((rect) => rect.color === supplySpec(tier).color),
    )
    assert.equal(device.length, 1)
    assert.ok(device[0].w > device[0].h)
    assert.equal(chip.length, 1)
    assert.ok(chip[0].h > chip[0].w)
    assert.equal(array.length, 3)
    assert.ok(array[1].y > array[0].y + array[0].h && array[2].y > array[1].y + array[1].h)
    assert.ok(device[0].w < chip[0].w && chip[0].w < array[0].w)
  }
  state.items = [{ id: 0, x: me.x + 20, z: me.z, kind: 'med' }]
  draw(false)
  assert.ok(mini.rects.some((rect) => rect.color === supplySpec('terminal').color))
})

test('tiered deliveries scale in order and support selection by sign and zoomed title', (t) => {
  const { map, state, draw, full, tap, click, marked, selected } = setup(t)
  state.drops = supplyTiers.map((tier, id) => ({ id, tier, x: 75, z: 50 - 380 * id, claimedAt: null }))
  state.dropPhase = DROP_LAND
  draw()
  const [device, chip, array] = map.targets
  assert.ok(device.radius < chip.radius && chip.radius < array.radius)
  const edge = array.radius * 0.9
  assert.ok(edge > 11)
  full.listeners.click({ clientX: array.x + edge, clientY: array.y + edge, pointerType: 'mouse' })
  assert.equal(marked.pop().tier, 'storage')
  tap(array.drop)
  assert.equal(marked.pop(), null)
  for (const drop of state.drops) {
    tap(drop)
    const { x, z, id: dropId, tier } = drop
    assert.deepEqual(marked.pop(), { x, z, dropId, tier, name: supplySpec(tier).name })
    tap(drop)
    assert.equal(marked.pop(), null)
  }
  map.scaleBy(1)
  draw()
  const named = map.targets.find((target) => target.label)
  assert.ok(named)
  click(named.label.x, named.label.y)
  assert.equal(marked[0].name, supplySpec(named.drop.tier).name)
  assert.equal(marked[0].tier, named.drop.tier)
  assert.deepEqual(selected, [])
})

test('a replacement at identical coordinates and ID retires the old delivery pin', (t) => {
  const { map, me, state, draw, tap, marked } = setup(t)
  const drop = { id: 0, x: 50, z: -75, claimedAt: null, tier: 'storage' }
  state.drops = [drop]
  state.dropPhase = DROP_PERIOD - 0.15
  draw()
  tap(drop)
  draw()
  drop.tier = 'ascend'
  map.last = performance.now()
  map.update(me, state, true)
  assert.equal(map.waypoint, null)
  assert.equal(map.targets[0].drop.tier, 'ascend')
  map.setWaypoint(drop.x, drop.z)
  map.waypoint.dropId = 0
  draw()
  assert.equal(map.waypoint.name, '昇腾补给')
  assert.equal(map.waypoint.tier, 'ascend')
  state.dropPhase = 0.1
  draw(false)
  assert.equal(map.waypoint, null)
  assert.equal(marked.length, 1)
})

test('a ground guide pin survives partial packets and clears silently on confirmed pickup', (t) => {
  const { map, me, state, draw, full, marked } = setup(t)
  const item = { id: 0, x: 75, z: -300, tier: 'storage' }
  state.items = [item]
  map.setWaypoint(item.x, item.z)
  map.waypoint.itemId = item.id
  draw()
  assert.equal(map.waypoint.name, '数存补给')
  assert.equal(map.waypoint.tier, item.tier)
  assert.equal(full.rects.filter((rect) => rect.color === supplySpec(item.tier).color).length, 3)
  delete state.items
  draw(false)
  assert.equal(map.waypoint.itemId, item.id)
  state.items = []
  map.last = performance.now()
  map.update(me, state, false)
  assert.equal(map.waypoint, null)
  assert.deepEqual(marked, [])
})

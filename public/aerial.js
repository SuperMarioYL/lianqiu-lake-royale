import { places, LIMIT, MIN_Z, MAX_Z } from './world.js'

const mid = (MIN_Z + MAX_Z) / 2
const clamp = (x, min, max) => Math.max(min, Math.min(max, x))

// Top down is oriented identically to the game atlas. Keep the ground below
// the cursor fixed while zooming. All units here refer to the ground plane.
export function viewScale(width, height, zoom) {
  return Math.max((MAX_Z - MIN_Z + 136) / width, (LIMIT * 2 + 165) / height) / zoom
}
export function project(x, z, view, w, h) {
  const s = viewScale(w, h, view.zoom)
  return [w * 0.5 - (z - view.z) / s, h * 0.5 + (x - view.x) / s]
}
export function focusAt(view, w, h, px, py, zoom) {
  const before = viewScale(w, h, view.zoom)
  view.zoom = clamp(zoom, 1, Math.max(10, (viewScale(w, h, 1) * h) / 78))
  const d = before - viewScale(w, h, view.zoom)
  view.x += (py - h * 0.5) * d
  view.z -= (px - w * 0.5) * d
  constrain(view)
}
function constrain(view) {
  const range = clamp((view.zoom - 1) * 2, 0, 1)
  view.x = clamp(view.x, -LIMIT * range, LIMIT * range)
  view.z = mid + clamp(view.z - mid, (MIN_Z - mid) * range, (MAX_Z - mid) * range)
}

export function aerial(canvas) {
  const view = { x: 0, z: mid, zoom: 1, active: false }
  const root = document.getElementById('survey')
  const scale = document.getElementById('surveyScale')
  const marks = document.getElementById('districts')
  let activeLabel = true
  // A close look at the hill garden should keep the top of A9 in frame.
  function paint() {
    if (!view.active) return
    const s = viewScale(innerWidth, innerHeight, view.zoom)
    for (const { x, z, el } of labels) {
      const [px, py] = project(x, z, view, innerWidth, innerHeight)
      el.hidden = px < 0 || px > innerWidth || py < 92 || py > innerHeight - 100 || s < 0.265
      el.style.transform = 'translate(' + px + 'px,' + py + 'px) translate(-50%,-50%)'
    }
    marks.classList.toggle('compact', s > 3.3)
    const metres = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].filter((m) => m <= s * 110).at(-1) || 1
    scale.style.width = Math.round(metres / s) + 'px'
    scale.textContent = metres + ' m'
    root.dataset.zoom = view.zoom.toFixed(2)
  }
  const labels = places.slice(0, 8).map(([x, z, name]) => {
    const el = document.createElement('button')
    const number = document.createElement('b'),
      text = document.createElement('span')
    number.textContent = name[0]
    text.textContent = name.substring(2)
    el.append(number, text)
    el.title = el.ariaLabel = '俯瞰' + name
    el.onclick = () => {
      view.x = x
      view.z = z
      view.zoom = (viewScale(innerWidth, innerHeight, 1) * innerHeight) / 352
      constrain(view)
      paint()
    }
    marks.append(el)
    return { x, z, el }
  })
  function reset() {
    Object.assign(view, { x: 0, z: mid, zoom: 1 })
    paint()
  }
  const pointers = new Map()
  function pair() {
    const [p, q] = pointers.values()
    if (!q) return [p.x, p.y, 1]
    return [(p.x + q.x) / 2, (p.y + q.y) / 2, Math.max(1, Math.hypot(p.x - q.x, p.y - q.y))]
  }
  function zoomAt(x, y, factor) {
    focusAt(view, innerWidth, innerHeight, x, y, view.zoom * factor)
    paint()
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!view.active) return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!view.active || !pointers.has(e.pointerId)) return
    const [x, y, d] = pair()
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const [u, v, r] = pair()
    const s = viewScale(innerWidth, innerHeight, view.zoom)
    view.x -= (v - y) * s
    view.z += (u - x) * s
    zoomAt(u, v, r / d)
  })
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    canvas.addEventListener(event, (e) => pointers.delete(e.pointerId))
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!view.active) return
      e.preventDefault()
      zoomAt(e.clientX, e.clientY, Math.exp(-0.00165 * e.deltaY))
    },
    { passive: false },
  )
  canvas.addEventListener('dblclick', (e) => {
    if (view.active) zoomAt(e.clientX, e.clientY, 2)
  })
  window.addEventListener('resize', paint)
  document.getElementById('zoomIn').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, 1.6)
  document.getElementById('zoomOut').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, 0.625)
  document.getElementById('allCampus').onclick = reset
  const toggle = document.getElementById('surveyNames')
  toggle.onclick = () => {
    activeLabel = !activeLabel
    marks.hidden = !activeLabel
    toggle.setAttribute('aria-pressed', String(activeLabel))
  }
  view.show = (active) => {
    root.hidden = !active
    view.active = active
    canvas.classList.toggle('aerial', active)
    pointers.clear()
    if (active) reset()
  }
  return view
}

import { campusEdge, lagoons } from './districts.js'
import { apronWidth, moonAprons } from './viaduct.js'
import { islandBanks, islandBridges, boardwalks, bridges, bridgeZ, deckBounds } from './lake.js'
import { buildings, bounds } from './footprints.js'
import { streets, track } from './paths.js'
import { lawnBand, lawnWidth, slopeBand, slopeWidth } from './east-site.js'
import { arcadeOutline, arcadePiers } from './arcade-site.js'
import { lotReviews } from './checklist.js'

const $ = (id) => document.getElementById(id)
const atlas = $('atlas')
const clip = (x, low, high) => Math.max(low, Math.min(high, x))

// Match the game's map orientation. Only the SVG uses these projected points.
function path(points, closed = false) {
  return 'M' + points.map(([x, z]) => -z + ' ' + x).join('L') + (closed ? 'Z' : '')
}
function append(parent, tag, attributes) {
  const elem = document.createElementNS(atlas.namespaceURI, tag)
  for (const [key, value] of Object.entries(attributes)) elem.setAttribute(key, value)
  parent.append(elem)
  return elem
}

function drawGround() {
  $('land').setAttribute('d', path(campusEdge, true))
  const water = lagoons
    .flat()
    .map((ring) => path(ring, true))
    .join('')
  const town = [...islandBanks.map((p) => [p.left, p.z]), ...islandBanks.map((p) => [p.right, p.z]).reverse()]
  const shores = water + path(town, true)
  $('water').setAttribute('d', shores)
  $('ripples').setAttribute('d', shores)
  for (const { x, z, w, d } of [...islandBridges, ...boardwalks]) {
    append($('walks'), 'rect', {
      x: -z - d / 2,
      y: x - w / 2,
      width: d,
      height: w,
      fill: '#967961',
      stroke: 'none',
    })
  }
  for (const apron of moonAprons)
    append($('walks'), 'path', {
      d: path(apron),
      fill: 'none',
      stroke: '#927e60',
      'stroke-width': apronWidth,
    })
  // The in-game deck is extruded along Z. Its narrowed bends would
  // appear much wider if the bridge were drawn as a single SVG stroke.
  for (const b of bridges) {
    const { from, to } = deckBounds(b)
    const edge = (side) =>
      Array.from({ length: to - from + 1 }, (_, i) => [from + i, bridgeZ(b, from + i) + side * b.d * 0.5])
    append($('walks'), 'path', {
      d: path(edge(-1).concat(edge(1).reverse()), true),
      fill: '#607b89',
      stroke: '#9c9876',
      'stroke-width': 0.58,
    })
  }
  $('rail').setAttribute('d', path(track.points, true))
  for (const s of streets) {
    append($('streets'), 'path', { d: path(s.points), 'stroke-width': s.width, class: s.kind })
  }
  // Keep the upper room distinct from the registered ground outline.
  append($('ground'), 'path', {
    d: path(arcadeOutline, true),
    fill: '#deca97',
    'fill-opacity': 0.27,
    stroke: '#ded1ac',
    'stroke-width': 0.5,
    'stroke-dasharray': '2 1',
  })
  for (const { x, z, w, d } of arcadePiers) {
    append($('ground'), 'rect', { x: -z - d / 2, y: x - w / 2, width: d, height: w, fill: '#fff2ca' })
  }
  for (const [band, width] of [
    [slopeBand, slopeWidth],
    [lawnBand, lawnWidth],
  ]) {
    append($('ground'), 'path', { d: path(band), fill: 'none', stroke: '#5e9ab2', 'stroke-width': width })
  }
  // Each guide label is printed only once. A shared group ID must not look
  // like a separately verified building number on each individual wing.
  const labels = []
  for (const b of buildings) {
    append($('buildings'), 'path', { d: path(b.ring, true) })
    const r = lotReviews[b.index]
    if (!r.guideId || r.confidence !== 'direct') continue
    const { x, z } = b.extent
    const node = append($('labels'), 'text', { x: -z, y: x })
    node.textContent = r.guideId
    labels.push({ node, b })
  }
  return labels
}

export function createRegisterMap(onSelect) {
  const labels = drawGround()
  const world = bounds(campusEdge)
  $('overview')
    .querySelector('svg')
    .setAttribute(
      'viewBox',
      [-world.z - world.d / 2 - 60, world.x - world.w / 2 - 60, world.d + 120, world.w + 120].join(' '),
    )
  const layers = [...$('layers').querySelectorAll('button')]
  const pointers = new Map()
  let focus = world,
    x = -world.z,
    y = world.x,
    scale = 1,
    framed = world
  let rows, selected, geometry, tap
  function hideGap() {
    $('separation').setAttribute('display', 'none')
  }
  function showGap(sample, guide) {
    const [gx, gz] = guide
    const { x, z } = sample
    $('separation').removeAttribute('display')
    $('residual').setAttribute('x1', -z)
    $('residual').setAttribute('y1', x)
    $('residual').setAttribute('x2', -gz)
    $('residual').setAttribute('y2', gx)
    const mark = (id, x, z) => {
      $(id).setAttribute('cx', -z)
      $(id).setAttribute('cy', x)
    }
    mark('guidePeak', gx, gz)
    mark('roadPeak', x, z)
    frame(bounds([[x, z], guide]))
    scale = Math.min(
      32,
      Math.max(
        scale,
        Math.min(atlas.clientWidth, atlas.clientHeight) / (4.5 * Math.max(1, Math.hypot(gx - x, gz - z))),
      ),
    )
    framed = null
    render()
  }

  function setLayer(value) {
    hideGap()
    for (const button of layers) button.setAttribute('aria-pressed', button.value === value)
    $('before').style.display = value === 'after' ? 'none' : ''
    $('after').style.display = value === 'before' ? 'none' : ''
    if (geometry) geometry.style.visibility = value === 'before' ? 'hidden' : ''
  }
  for (const button of layers) button.onclick = () => setLayer(button.value)

  function fitScale(box) {
    const { width, height } = atlas.getBoundingClientRect()
    const full = box === world
    const k = full ? 1 : 1.85
    // Reserve the control strips, including while the sheet is being resized.
    const availableW = Math.max(1, width - (full && width >= 480 ? 136 : 40))
    const availableH = Math.max(1, height - (full ? 140 : 100))
    return Math.min(availableW / Math.max(35, box.d * k), availableH / Math.max(35, box.w * k))
  }

  function render() {
    const { width, height } = atlas.getBoundingClientRect()
    if (width < 160 || height < 160) return
    const min = fitScale(world)
    scale = clip(scale, min, 32)
    x = clip(x, -world.z - world.d / 2, -world.z + world.d / 2)
    y = clip(y, world.x - world.w / 2, world.x + world.w / 2)
    const w = width / scale,
      h = height / scale
    atlas.setAttribute('viewBox', [x - w / 2, y - h / 2, w, h].join(' '))
    for (const [k, v] of Object.entries({ x: x - w / 2, y: y - h / 2, width: w, height: h })) {
      $('viewport').setAttribute(k, v)
    }
    $('labels').setAttribute('font-size', 12 / scale)
    $('guidePeak').setAttribute('r', 7 / scale)
    $('roadPeak').setAttribute('r', 4 / scale)
    for (const { node, b } of labels) {
      const show = b.extent.d * scale > 46 && b.extent.w * scale > 24 && b !== selected
      node.style.display = show ? '' : 'none'
    }
    $('zoomIn').disabled = scale >= 32
    $('zoomOut').disabled = scale <= min
    const units = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((n) => n * scale >= 42) || 1000
    $('scale').style.width = units * scale + 'px'
    $('scale').textContent = units + ' 场景米'
  }

  function frame(box) {
    framed = box
    x = -box.z
    y = box.x
    scale = fitScale(box)
    render()
  }

  function zoom(factor, offsetX = 0, offsetY = 0) {
    framed = null
    const next = clip(scale * factor, fitScale(world), 32)
    x += offsetX * (1 / scale - 1 / next)
    y += offsetY * (1 / scale - 1 / next)
    scale = next
    render()
  }

  $('locate').onclick = () => {
    hideGap()
    frame(focus)
  }
  $('overview').onclick = () => {
    hideGap()
    frame(world)
  }
  $('zoomIn').onclick = () => zoom(1.5)
  $('zoomOut').onclick = () => zoom(1 / 1.5)
  atlas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      const { left, top, width, height } = atlas.getBoundingClientRect()
      zoom(Math.exp(clip(-e.deltaY / 360, -1, 1)), e.clientX - left - width / 2, e.clientY - top - height / 2)
    },
    { passive: false },
  )
  atlas.onkeydown = (e) => {
    switch (e.key) {
      case '=':
      case '+':
        e.preventDefault()
        return zoom(1.5)
      case '-':
        e.preventDefault()
        return zoom(1 / 1.5)
      case 'ArrowLeft':
        x -= 60 / scale
        break
      case 'ArrowRight':
        x += 60 / scale
        break
      case 'ArrowUp':
        y -= 60 / scale
        break
      case 'ArrowDown':
        y += 60 / scale
        break
      default:
        return
    }
    e.preventDefault()
    framed = null
    render()
  }

  atlas.onpointerdown = (e) => {
    if (e.button !== 0) return
    atlas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, e)
    tap = pointers.size === 1 ? e : null
  }
  atlas.onpointermove = (e) => {
    const old = pointers.get(e.pointerId)
    if (!old) return
    pointers.set(e.pointerId, e)
    if (tap && Math.hypot(e.clientX - tap.clientX, e.clientY - tap.clientY) < 5) return
    tap = null
    framed = null
    if (pointers.size === 1) {
      x -= (e.clientX - old.clientX) / scale
      y -= (e.clientY - old.clientY) / scale
      render()
    } else if (pointers.size === 2) {
      const other = [...pointers.values()].find((p) => p.pointerId !== e.pointerId)
      const span = (p) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY)
      const { left, top, width, height } = atlas.getBoundingClientRect()
      zoom(
        span(e) / Math.max(1, span(old)),
        other.clientX - left - width / 2,
        other.clientY - top - height / 2,
      )
    }
  }
  atlas.onpointerup = (e) => {
    pointers.delete(e.pointerId)
    const row = rows[tap?.target.dataset.row]
    tap = null
    if (row) onSelect(row)
  }
  atlas.onpointercancel = (e) => {
    pointers.delete(e.pointerId)
    tap = null
  }

  new ResizeObserver(() => (framed ? frame(framed) : render())).observe(atlas)
  function selectShape(mode, results, r) {
    hideGap()
    const lot = mode === 'lot'
    const base = lot ? $('buildings') : $('streets')
    if (rows !== results) {
      rows = results
      $('targets').replaceChildren()
      $('targets').setAttribute('class', mode)
      rows.forEach((item, i) => {
        append($('targets'), 'path', { d: base.children[item.index].getAttribute('d'), 'data-row': i })
      })
    }
    if (geometry) geometry.style.visibility = ''
    geometry = r && base.children[r.index]
    selected = r && (lot ? buildings : streets)[r.index]
    $('layers').hidden = !r
    $('selection').setAttribute('class', mode)
    $('selection').style.display = r ? '' : 'none'
    $('locate').disabled = !r
    if (r) {
      const points = lot ? selected.ring : selected.points
      $('after').setAttribute('d', path(points, lot))
      $('before').setAttribute('d', r.was ? path(r.was, lot) : '')
      for (const button of layers) button.hidden = !r.was
      $('onlyCurrent').hidden = !!r.was
      setLayer(r.was ? 'both' : 'after')
      focus = bounds(points.concat(r.was || []))
    } else focus = world
    frame(focus)
  }
  return { selectShape, showGap }
}

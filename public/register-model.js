// Keep the list and plan independent of the 3D runtime until it is requested.
import { lotReviews } from './checklist.js'

const $ = (id) => document.getElementById(id)
export function bindModelViewer() {
  const canvas = $('modelCanvas')
  const dialog = document.querySelector('dialog')
  const slider = $('roadPosition')
  const sky = $('skySettings')
  const angles = [...$('angles').querySelectorAll('button')]
  const orbit = { started: 0, light: 'day', weather: 'clear' }
  const query = new URLSearchParams(location.search)
  const objectId = $('objectId')
  // The two island objects are scenery in the game.
  const objects = new Set(['IS1', 'IS2'])
  for (const row of lotReviews) if (row.blender.primary) objects.add(row.blender.primary)
  for (const code of [...objects].sort()) objectId.add(new Option(code, code))
  let pairing = query.get('view') === 'pair'
  let manualObject = objects.has(query.get('ref')) ? query.get('ref') : null
  let mode, index, scene, views
  let side = Math.max(
    0,
    angles.findIndex((_, i) => String(i) === query.get('side')),
  )
  let eye = query.get('eye') === '1',
    reverse = query.get('reverse') === '1'
  let active = pairing || query.get('view') === '3d',
    inView = false,
    loading = false,
    failed = false
  let resize = true,
    pending = false

  function visible() {
    return (
      active &&
      index != null &&
      inView &&
      !dialog.open &&
      !document.hidden &&
      canvas.clientWidth > 0 &&
      canvas.clientHeight > 0
    )
  }

  function fail(error) {
    failed = true
    $('modelLoad').hidden = false
    $('buildingScene').hidden = true
    $('buildLabel').textContent = '未能显示游戏模型。可返回平面图，或刷新页面重试。'
    console.error(error)
  }

  async function load() {
    loading = true
    try {
      const [runtime, poses] = await Promise.all([import('./scene.js'), import('./register-view.js')])
      if (!visible()) return
      views = poses
      scene = await runtime.createScene(
        canvas,
        'high',
        (percent, label) => {
          $('buildingScene').value = percent
          $('buildLabel').textContent = label + ' · ' + percent + '%'
        },
        { still: true },
      )
    } catch (error) {
      fail(error)
    } finally {
      loading = false
      update()
    }
  }

  // Coalesce slider input and resize notifications. A static inspection view
  // needs no continuous animation, and a hidden scene must not repaint.
  function update() {
    if (pending || loading || failed || !visible()) return
    pending = true
    requestAnimationFrame(() => {
      pending = false
      if (!visible()) return
      if (!scene) return load()
      try {
        if (resize) scene.resize()
        resize = false
        const size = [canvas.clientWidth, canvas.clientHeight]
        const shot =
          mode === 'lot'
            ? views.lotView(index, size, side)
            : views.roadView(index, size, slider.valueAsNumber / 100, eye, reverse)
        // Use a fixed frame so changing light does not move the train.
        scene.preview(shot, 30, orbit)
        $('modelLoad').hidden = true
      } catch (error) {
        fail(error)
      }
    })
  }

  function sync() {
    if (index == null) return
    const next = new URLSearchParams({ [mode]: index })
    if (active) {
      next.set('view', mode === 'lot' && pairing ? 'pair' : '3d')
      if (mode === 'lot') {
        if (side) next.set('side', side)
        if (pairing && manualObject) next.set('ref', manualObject)
      } else {
        if (eye) next.set('eye', '1')
        if (reverse) next.set('reverse', '1')
        if (slider.value !== '50') next.set('at', slider.value)
      }
      if (orbit.light === 'night') next.set('night', '1')
      if (orbit.weather === 'wet') next.set('wet', '1')
    }
    const url = '?' + next
    if (url !== location.search) history.replaceState(null, '', url)
  }

  function sourceView(on) {
    $('sourceView').hidden = $('sourceFoot').hidden = !on
    $('modelFrame').classList.toggle('paired', on)
    $('gameName').textContent = on ? '游戏 · #' + String(index).padStart(3, '0') : '游戏取景 · 校后模型'
    if (!on) return
    const { primary, match } = lotReviews[index].blender
    const id = manualObject || primary
    const caption = { path: '同一图示轮廓', group: '开源图为组合体', approx: '近似对应', none: '无独立对应' }
    $('matchType').textContent = manualObject && id !== primary ? '手动参照，非自动对应' : caption[match]
    $('resetObject').hidden = !manualObject
    const img = $('isolated')
    objectId.value = id ?? ''
    $('modelName').textContent = id
      ? 'Blender · ' + id + ' · ' + angles[side].textContent
      : 'Blender · 未匹配'
    $('fourSides').hidden = !id
    if (!id) {
      img.removeAttribute('src')
      img.hidden = true
      $('assetStatus').textContent = '没有独立对应项，可在下方手动选择。'
      return
    }
    img.style.transform = 'translate(' + (side % 2 ? -50 : 0) + '%,' + (side > 1 ? -50 : 0) + '%)'
    img.alt = id + ' 四向模型中的' + angles[side].textContent
    const src = 'elevations/' + id + '.webp'
    if (img.getAttribute('src') === src) return
    $('fourSides').href = src
    $('assetStatus').textContent = '载入 ' + id + '…'
    img.hidden = true
    img.onload = () => {
      if (img.getAttribute('src') !== src) return
      $('assetStatus').textContent = ''
      img.hidden = false
    }
    img.onerror = () => {
      if (img.getAttribute('src') === src) $('assetStatus').textContent = '单体图载入失败'
    }
    img.src = src
  }
  objectId.onchange = () => {
    manualObject = objectId.value
    sourceView(true)
    sync()
  }
  $('resetObject').onclick = () => {
    manualObject = null
    sourceView(true)
    sync()
  }
  $('pair').onclick = () => {
    pairing = !active || !pairing
    active = true
    resize = true
    show()
  }

  function show() {
    const open = active && index != null
    $('viewbar').hidden = index == null
    $('viewbar').classList.toggle('in-model', open)
    $('mapPane').hidden = open
    $('modelFrame').hidden = !open
    $('angles').hidden = mode !== 'lot'
    $('pair').hidden = mode !== 'lot'
    const paired = open && pairing && mode === 'lot'
    press($('pair'), paired)
    $('pair').textContent = paired ? '只看游戏' : '对照单体'
    sourceView(paired)
    sync()
    $('routeTools').hidden = mode !== 'road'
    sky.hidden = !open
    $('toggleModel').textContent = open ? '回平面图' : '看实景模型'
    $('toggleModel').setAttribute('aria-expanded', open)
    update()
  }
  $('toggleModel').onclick = () => {
    active = !active
    resize = true
    show()
  }

  const press = (button, value) => button.setAttribute('aria-pressed', value)
  for (const [i, button] of angles.entries())
    button.onclick = () => {
      side = i
      for (const item of angles) press(item, item === button)
      if (pairing) sourceView(true)
      sync()
      update()
    }
  for (const button of sky.querySelectorAll('button[value]'))
    button.onclick = () => {
      orbit.light = button.value
      for (const item of sky.querySelectorAll('button[value]')) press(item, item === button)
      sync()
      update()
    }
  $('wet').onclick = () => {
    orbit.weather = orbit.weather === 'wet' ? 'clear' : 'wet'
    press($('wet'), orbit.weather === 'wet')
    sync()
    update()
  }
  for (const button of [$('overhead'), $('streetLevel')])
    button.onclick = () => {
      eye = button === $('streetLevel')
      press($('overhead'), !eye)
      press($('streetLevel'), eye)
      sync()
      update()
    }
  $('reverse').onclick = () => {
    reverse = !reverse
    press($('reverse'), reverse)
    sync()
    update()
  }
  slider.oninput = () => {
    $('percent').textContent = slider.value + '%'
    sync()
    update()
  }
  new IntersectionObserver((entries) => {
    inView = entries.at(-1).isIntersecting
    update()
  }).observe(canvas)
  new ResizeObserver(() => {
    resize = true
    update()
  }).observe(canvas)
  dialog.addEventListener('close', update)
  document.addEventListener('visibilitychange', update)
  window.addEventListener('resize', update)
  canvas.addEventListener('webglcontextrestored', update)

  return (nextMode, nextIndex) => {
    if (!mode) {
      if (query.get('night') === '1') orbit.light = 'night'
      if (query.get('wet') === '1') orbit.weather = 'wet'
      for (const item of sky.querySelectorAll('button[value]')) press(item, item.value === orbit.light)
      press($('wet'), orbit.weather === 'wet')
      press($('streetLevel'), eye)
      press($('overhead'), !eye)
      press($('reverse'), reverse)
      angles.forEach((item, i) => press(item, i === side))
      if (query.has('at') && Number.isFinite(Number(query.get('at')))) slider.value = query.get('at')
      $('percent').textContent = slider.value + '%'
    } else if (nextMode !== mode || nextIndex !== index) {
      slider.value = '50'
      $('percent').textContent = '50%'
      manualObject = null
    }
    mode = nextMode
    index = nextIndex
    show()
  }
}

import { swatches } from './swatches.js'
import { studio, repository, revision } from './studio-views.js'
import { sights as field, timestamp } from './sightlines.js'
import { projectMarks, residuals } from './frame-metrics.js'

const $ = (id) => document.getElementById(id)
const canvas = document.querySelector('canvas')
const query = new URLSearchParams(location.search)
$('field').querySelector('small').textContent = field.length
$('studio').querySelector('small').textContent = studio.length
let sights = studio.some((s) => s.id === query.get('shot')) ? studio : field
let showStill = sights === studio && query.get('wipe') === '1'
let current = Math.max(
  0,
  sights.findIndex((s) => s.id === query.get('shot')),
)
let shot,
  scene,
  referenceVisible = false,
  marksVisible = query.has('marks')
let fileURL,
  chosen,
  raf = 0,
  invalidated = false
const mode = (button, on) => $(button).setAttribute('aria-pressed', String(on))
const pad = (n) => String(n).padStart(2, '0')
function render(resize = false) {
  if (!scene) return
  invalidated ||= resize
  if (raf) return
  raf = requestAnimationFrame(() => {
    raf = 0
    if (invalidated) scene.resize()
    invalidated = false
    // Keep the water and tram at the same instant between comparisons.
    scene.preview(shot, 42, {
      started: 42,
      light: $('light').value || shot.sun || shot.light || 'day',
      weather: $('weather').value,
    })
    $('building').hidden = true
    $('save').disabled = false
  })
}
function urlState() {
  const q = new URLSearchParams({ shot: shot.id })
  if ($('samples').open) q.set('materials', '1')
  if (marksVisible) q.set('marks', '1')
  if (referenceVisible) q.set('split', '1')
  else if (shot.still) q.set('split', '0')
  if (shot.still && showStill) q.set('wipe', '1')
  for (const k of ['light', 'weather']) if ($(k).selectedIndex) q.set(k, $(k).value)
  history.replaceState(null, '', '?' + q)
  $('tour').href =
    '/?tour=' +
    shot.tour +
    '&light=' +
    ($('light').value || shot.light || 'day') +
    '&weather=' +
    $('weather').value
}
function draw(type, attrs, parent = $('plot')) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', type)
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
  parent.append(el)
  return el
}
const label = (n) => (typeof n === 'number' ? '#' + String(n).padStart(3, '0') : n)
function highlight(key) {
  chosen = key
  for (const el of $('plot').querySelectorAll('g')) {
    el.classList.toggle('dim', key != null && key !== el.dataset.id)
    el.classList.toggle('focus', key === el.dataset.id)
  }
  for (const b of $('readings').children) b.setAttribute('aria-pressed', key === b.dataset.id)
}
function showMarks(on) {
  marksVisible = on
  mode('lines', on && !$('lines').disabled)
  $('plot').toggleAttribute('hidden', !on || $('lines').disabled)
  for (const el of document.querySelectorAll('.key')) el.hidden = $('plot').hasAttribute('hidden')
  if (!on) highlight(null)
  urlState()
}
function measurements() {
  const plot = $('plot')
  const [w, h] = shot.size
  const r = Math.max(2.4, w / 190)
  plot.replaceChildren()
  plot.setAttribute('viewBox', '0 0 ' + w + ' ' + h)
  $('readings').replaceChildren()
  const marks = projectMarks(shot)
  $('lines').disabled = !marks.length
  document.querySelector('.metrics').hidden = !marks.length
  if (!marks.length) return
  if (shot.path) draw('path', { d: shot.path })
  const groups = new Map()
  for (const m of marks) {
    const id = label(m.name)
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id).push(m)
  }
  for (const [id, points] of groups) {
    const group = draw('g', { class: 'feature', 'data-id': id })
    if (points.length > 2 && typeof points[0].name === 'number') {
      const path = points.map((m) => m.left + ' ' + m.top).join('L')
      draw('path', { d: 'M' + path + (points.length > 3 ? 'Z' : '') }, group)
    }
    for (const { a, b, left, top } of points) {
      draw('line', { x1: a, y1: b, x2: left, y2: top }, group)
      draw('circle', { cx: left, cy: top, r: 1.18 * r }, group)
      draw('circle', { class: 'point', cx: a, cy: b, r: 0.77 * r }, group)
    }
    const error = Math.sqrt(points.reduce((s, m) => s + m.distance ** 2, 0) / points.length)
    const b = document.createElement('button')
    b.dataset.id = id
    b.append(id)
    const unit = points.length > 1 ? points.length + ' 点' : { x: '水平', y: '垂直', xy: '' }[points[0].axis]
    const reading = document.createElement('small')
    reading.textContent = (unit ? unit + ' · ' : '') + error.toFixed(1) + ' px'
    b.title = (points[0].role ? '复核' : '定机位') + ' · 点击高亮'
    b.append(reading)
    b.onclick = () => {
      showMarks(true)
      highlight(chosen === id ? null : id)
      const bounds = canvas.getBoundingClientRect()
      if (bounds.bottom < 80) $('game').scrollIntoView({ block: 'center' })
    }
    $('readings').append(b)
  }
  $('summary').textContent = residuals(marks)
    .map(({ count, rms, edges }, i) => {
      const parts = []
      if (count) parts.push(count + ' 个点，均方根 ' + rms.toFixed(1) + ' px')
      if (edges) {
        const oneD = marks.filter((m) => m.role === i && m.axis !== 'xy')
        const rmsEdge = Math.sqrt(oneD.reduce((sum, p) => sum + p.distance * p.distance, 0) / edges)
        parts.push(edges + ' 条单轴边线，均方根 ' + rmsEdge.toFixed(1) + ' px')
      }
      return parts.length ? (i ? '复核' : '定机位') + ' · ' + parts.join('，另有 ') : ''
    })
    .filter(Boolean)
    .join('　 / 　')
  $('foot').textContent =
    '按原参考画幅读数。橙色为实拍读点和轮廓示意，青点是模型坐标的透视投影。点位误差按二维距离计算，单轴边线单列。复核点未参与机位求解，部分参与过建模。点击读数可单独高亮。'
  highlight(null)
}
function reference(show) {
  referenceVisible = show
  mode('split', show)
  $('stage').classList.toggle('split', show)
  $('reference').hidden = !show
  const root = $('sourceBox')
  root.replaceChildren()
  if (show) {
    if (shot.still) {
      const img = new Image()
      img.src = shot.still
      img.alt = 'Blender 样片 · ' + shot.title
      root.append(img)
    } else if (shot.player) {
      const frame = document.createElement('iframe')
      frame.title = shot.source + ' · ' + shot.title + ' 参考原片'
      frame.allowFullscreen = true
      frame.referrerPolicy = 'strict-origin-when-cross-origin'
      const source = $('open').cloneNode(true)
      source.removeAttribute('id')
      const standby = document.createElement('div')
      standby.className = 'standby'
      const label = document.createElement('b')
      label.textContent = shot.source + ' · ' + timestamp(shot.time)
      const description = document.createElement('p')
      description.textContent =
        shot.source === '抖音'
          ? '请在原片中定位到这一时刻。'
          : '原站链接带有起播时间。外链播放可能受平台限制。'
      const embed = document.createElement('button')
      embed.textContent = '尝试站外播放器'
      embed.onclick = () => {
        // Only contact a third-party player after the visitor selects it.
        frame.src = shot.player
        if (shot.source === '抖音') frame.className = 'portraitPlayer'
        root.replaceChildren(frame)
      }
      standby.append(label, description, source, embed)
      root.append(standby)
    } else {
      const a = $('open').cloneNode(true)
      a.removeAttribute('id')
      const text = document.createElement('div')
      text.textContent = '在来源页查看原图，或拖入本机图片滑动对照。'
      root.append(a, text)
    }
  }
  urlState()
  render(true)
}

function removeFile() {
  const clip = $('clip')
  clip.onloadedmetadata = clip.onerror = null
  if (clip.hasAttribute('src')) {
    clip.pause()
    clip.removeAttribute('src')
    clip.load()
  }
  clip.hidden = $('frameBar').hidden = true
  if (fileURL) URL.revokeObjectURL(fileURL)
  $('imageType').textContent = '本机图片'
  mode('slide', false)
  fileURL = null
  $('local').removeAttribute('src')
  $('local').hidden = $('seam').hidden = $('reveal').hidden = true
  $('file').value = ''
  $('fileInfo').textContent = '拖入图片或视频可滑动比对，文件只在本机读取。'
}
function wipe() {
  const position = Number($('wipe').value)
  $('seam').style.left = position + '%'
  $('clip').style.clipPath = $('local').style.clipPath = 'inset(0 ' + (100 - position) + '% 0 0)'
}
function slide(on) {
  removeFile()
  showStill = on
  if (on) {
    reference(false)
    $('imageType').textContent = 'Blender 样片'
    $('local').src = shot.still
    $('local').alt = 'Blender 样片 · ' + shot.title
    $('local').hidden = $('seam').hidden = $('reveal').hidden = false
    mode('slide', true)
    wipe()
  }
  urlState()
}
function seek(time) {
  const clip = $('clip')
  if (!Number.isFinite(clip.duration) || !Number.isFinite(time)) return
  clip.currentTime = Math.max(0, Math.min(clip.duration, time))
  $('seconds').value = clip.currentTime.toFixed(2)
  $('seekFrame').value = clip.currentTime
}
$('seekFrame').oninput = (e) => seek(e.target.valueAsNumber)
$('seconds').onchange = (e) => seek(e.target.valueAsNumber)
$('toStamp').onclick = () => seek(shot.time ?? 0)

function revealLocal(media, aspect) {
  const gap = Math.abs(aspect / (shot.size[0] / shot.size[1]) - 1)
  $('fileInfo').textContent = gap > 0.01 ? '宽高比不同，画面按比例留边。' : '本机参考已载入，拖动分隔线比对。'
  if (referenceVisible) reference(false)
  showMarks(false)
  $('wipe').value = 50
  wipe()
  media.hidden = $('seam').hidden = $('reveal').hidden = false
}

async function placeFile(file) {
  if (!file) return
  showStill = false
  removeFile()
  urlState()
  const video = ['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type)
  if (!video && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    $('fileInfo').textContent = '请选择 JPG、PNG、WebP、MP4、MOV 或 WebM。'
    return
  }
  const url = URL.createObjectURL(file)
  fileURL = url
  function failed() {
    if (fileURL !== url) return
    removeFile()
    $('fileInfo').textContent = '当前浏览器无法解码这份素材。'
  }
  if (video) {
    const clip = $('clip')
    clip.onerror = failed
    clip.onloadedmetadata = () => {
      if (fileURL !== url) return
      if (!Number.isFinite(clip.duration) || !clip.videoWidth) return failed()
      $('seekFrame').max = $('seconds').max = clip.duration
      $('frameBar').hidden = false
      $('imageType').textContent = '本机视频'
      const match = shot.time != null && shot.time < clip.duration
      $('toStamp').disabled = !match
      seek(match ? shot.time : 0)
      revealLocal(clip, clip.videoWidth / clip.videoHeight)
    }
    clip.src = url
    return
  }
  const img = $('local')
  img.src = url
  try {
    await img.decode()
    if (fileURL !== url) return
    img.alt = '本机参照图'
    revealLocal(img, img.naturalWidth / img.naturalHeight)
  } catch {
    failed()
  }
}

function select(n) {
  current = (n + sights.length) % sights.length
  shot = sights[current]
  $('shots').selectedIndex = current
  $('count').replaceChildren()
  const b = document.createElement('b')
  b.textContent = pad(current + 1)
  $('count').append(b, ' / ' + pad(sights.length))
  $('strip').querySelector('[aria-current]')?.removeAttribute('aria-current')
  const btn = $('strip').children[current]
  btn.setAttribute('aria-current', 'true')
  if ($('strip').scrollWidth > $('strip').clientWidth)
    $('strip').scrollLeft = btn.offsetLeft - $('strip').offsetLeft - 20
  for (const key of ['location', 'title', 'note']) $(key).textContent = shot[key]
  $('attribution').hidden = $('slide').hidden = !shot.still
  $('lines').hidden = !!shot.still
  $('kind').textContent = shot.still ? '开源渲染 · 非实拍' : shot.marks ? '透视配准' : '相近视角'
  $('size').textContent = shot.size.join(' × ')
  $('fov').textContent = '垂直视角 ' + shot.pose[6].toFixed(1) + '°'
  $('stage').style.setProperty('--ratio', shot.size[0] / shot.size[1])
  $('origin').textContent = shot.source
  $('stamp').textContent = shot.still
    ? '图 ' + shot.number + ' · 相机 ' + shot.camera
    : shot.player
      ? timestamp(shot.time)
      : '航拍'
  $('open').href = shot.photo || shot.url
  $('open').textContent = shot.still ? '查看来源 ↗' : shot.photo ? '查看原图 ↗' : '打开原片 ↗'
  $('article').hidden = !shot.photo
  $('article').href = shot.url
  $('hint').textContent = shot.still
    ? '参考场景为' + shot.season + '季，第 ' + shot.frame + ' 帧。机位已按游戏地标调整，可分屏或拖动分隔线。'
    : shot.photo
      ? '查看发布方原图，或使用标点核对原图轮廓。'
      : shot.source === '抖音'
        ? '原片请手动定位至 ' + timestamp(shot.time) + '。如播放器受限，请打开抖音原片。'
        : '原站从相邻整秒开始。按上方时间暂停比对，实际起播位置可能有偏差。'
  $('links').replaceChildren()
  for (const kind of ['lot', 'road']) {
    for (const n of shot[kind + 's'] || []) {
      if (shot.id === 'B' && n > 103) continue
      const a = document.createElement('a')
      a.href = '/register.html?' + kind + '=' + n
      a.textContent =
        shot.id === 'B' && n === 103
          ? 'B15 木屋群 ↗'
          : (kind === 'lot' ? '楼体 ' : '路段 ') + label(n) + ' ↗'
      $('links').append(a)
    }
  }
  removeFile()
  measurements()
  showMarks(marksVisible)
  reference(referenceVisible)
  if (shot.still && showStill) slide(true)
}
function prepare() {
  mode('studio', sights === studio)
  mode('field', sights === field)
  $('shots').replaceChildren()
  $('strip').replaceChildren()
  for (const [index, s] of sights.entries()) {
    $('shots').add(new Option(s.title, s.id))
    const button = document.createElement('button')
    const num = document.createElement('small'),
      title = document.createElement('span')
    num.textContent = pad(index + 1)
    title.textContent = button.title = s.title
    button.append(num, title)
    button.onclick = () => select(index)
    $('strip').append(button)
  }
}
function changeAlbum(set) {
  if (sights === set) return
  sights = set
  showStill = false
  referenceVisible = set === studio
  prepare()
  select(0)
}
$('studio').onclick = () => changeAlbum(studio)
$('field').onclick = () => changeAlbum(field)
function swatch(index) {
  const s = swatches[index]
  for (const [i, el] of [...$('swatchButtons').children].entries())
    el.setAttribute('aria-pressed', index === i)
  $('swatchName').textContent = s.name
  $('numbers').textContent = [
    '粗糙度 ' + s.roughness,
    '金属度 ' + s.metalness,
    '清漆权重 ' + s.coat,
    s.nodes + ' 个节点',
  ].join('   ')
  $('swatchNote').textContent = s.note
  $('sampleView').href = s.shot === 'carriage' ? '/?tour=59&light=golden' : '/compare.html?shot=' + s.shot
}
for (const [index, s] of swatches.entries()) {
  const b = document.createElement('button')
  b.title = s.name
  b.setAttribute('aria-label', s.name)
  b.onclick = () => swatch(index)
  $('swatchButtons').append(b)
}
swatch(0)
$('library').onclick = () => {
  $('samples').querySelector('img').src = 'reference/materials.png'
  $('samples').showModal()
  if (shot) urlState()
}
function credit(id, library) {
  const box = $(id)
  function link(text, href) {
    const a = document.createElement('a')
    a.textContent = text
    a.href = href
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    return a
  }
  box.append(
    link(library ? '《练秋湖 · 材质样板》' : '《华为上海练秋湖园区建模》', repository + '/tree/' + revision),
    ' © 2026 Lianqiu Lake Blender contributors，',
    link('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'),
    '。原图未改。列车参照样板调整车漆、茶色玻璃与黄铜参数，重新建模与布光。',
  )
  if (!library)
    box.append(
      ' 地图数据 © ',
      link('OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'),
      '，',
      link('ODbL 1.0', 'https://opendatacommons.org/licenses/odbl/1-0/'),
      '。',
    )
}
$('samples').onclose = urlState
credit('attribution', false)
credit('credits', true)
if (query.has('materials')) $('library').click()
$('shots').onchange = () => select($('shots').selectedIndex)
$('prev').onclick = () => select(current - 1)
$('next').onclick = () => select(current + 1)
$('lines').onclick = () => showMarks(!marksVisible)
$('split').onclick = () => {
  if (showStill) slide(false)
  else removeFile()
  reference(!referenceVisible)
}
$('slide').onclick = () => slide(!showStill)
$('pick').onclick = () => $('file').click()
$('file').onchange = () => placeFile($('file').files[0])
$('wipe').oninput = wipe
$('clear').onclick = () => slide(false)
$('seam').onpointerdown = (e) => e.currentTarget.setPointerCapture(e.pointerId)
$('seam').onpointermove = (e) => {
  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
  const rect = canvas.getBoundingClientRect()
  $('wipe').value = ((e.clientX - rect.left) * 100) / rect.width
  wipe()
}
$('stage').ondragover = (e) => e.preventDefault()
$('stage').ondrop = (e) => {
  e.preventDefault()
  placeFile(e.dataTransfer.files[0])
}
$('save').onclick = () => {
  const file = '练秋湖-' + shot.title + '.jpg'
  scene.requestPhoto((blob) => {
    if (!blob) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = file
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  })
  render()
}

for (const key of ['light', 'weather']) {
  const el = $(key)
  if ([...el.options].some((o) => o.value === query.get(key))) el.value = query.get(key)
  el.onchange = () => {
    urlState()
    render()
  }
}
function theatre(on) {
  document.body.classList.toggle('theatre', on)
  $('expand').querySelector('span').textContent = on ? '还原' : '放大'
  $('expand').setAttribute('aria-label', on ? '还原画面' : '放大画面')
  mode('expand', on)
  render(true)
}
$('expand').onclick = () => theatre(!document.body.classList.contains('theatre'))
document.addEventListener('keydown', (e) => {
  if (
    $('samples').open ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    ['INPUT', 'SELECT'].includes(e.target.tagName)
  )
    return
  if (e.key === 'Escape') theatre(false)
  if (e.code === 'KeyF' && !e.repeat) $('expand').click()
  const delta = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
  if (delta) {
    e.preventDefault()
    select(current + delta)
  }
})
new ResizeObserver(() => render(true)).observe(canvas)
prepare()
referenceVisible = query.has('split') ? query.get('split') === '1' : sights === studio
select(current)

try {
  const { createScene } = await import('./scene.js')
  scene = await createScene(
    canvas,
    'high',
    (n, label) => {
      $('progress').textContent = label
      $('building').querySelector('progress').value = n
    },
    { still: true },
  )
  window.addEventListener('resize', () => render(true))
  render(true)
} catch (error) {
  console.error(error)
  $('progress').textContent = '三维场景载入失败，请检查 WebGL 2 后刷新。'
  $('building').querySelector('progress').hidden = true
}

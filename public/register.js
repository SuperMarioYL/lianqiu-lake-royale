import { roadGaps } from './road-gaps.js'
import { sights } from './sightlines.js'
import { studio, repository, revision } from './studio-views.js'
import { buildings } from './footprints.js'
import { streets, pointAt } from './paths.js'
import { lotReviews, roadReviews } from './checklist.js'
import { createRegisterMap } from './register-map.js'
import { bindModelViewer } from './register-model.js'

const $ = (id) => document.getElementById(id)
const states = {
  lot: { direct: '直接对应', approx: '近似对应', unmatched: '无独立图号' },
  road: { guide: '图示对应', approx: '近似对应', inferred: '推定补绘' },
}
const roads = { drive: '外环路', boulevard: '中央弯道', walk: '步道', lane: '支路' }
const number = (i) => '#' + String(i).padStart(3, '0')
const dialog = document.querySelector('dialog')
const narrow = matchMedia('(max-width: 780px)')
const map = createRegisterMap(select)
const model = bindModelViewer()
let mode, visible, current

// Roads have no district field. This tag is only a way to find nearby paths.
function nearestArea(street) {
  const { x, z } = pointAt(street, street.length / 2)
  const distance = (b) => Math.hypot(b.extent.x - x, b.extent.z - z)
  return buildings.reduce((a, b) => (distance(a) <= distance(b) ? a : b)).district
}

const records = {
  lot: lotReviews.map((r) => ({
    ...r,
    status: r.confidence,
    title: r.area + ' 区 · ' + (r.guideId || '未标号'),
    summary: r.reason,
  })),
  road: roadReviews.map((r) => {
    const street = streets[r.index]
    const area = nearestArea(street)
    return {
      ...r,
      area,
      title: roads[street.kind] + ' · 邻近 ' + area + ' 区',
      summary: r.note,
      gap: r.meanGap,
    }
  }),
}

function setMode(key, index) {
  mode = key
  for (const k of Object.keys(records)) $(k).setAttribute('aria-pressed', k === mode)
  const nearby = mode === 'road'
  const area = nearby ? '邻近区' : '区域'
  $('area').setAttribute('aria-label', '按' + area + '筛选')
  $('area').replaceChildren(new Option('全部' + area, ''))
  for (const a of 'ABCDEFGH') $('area').add(new Option((nearby ? '邻近 ' : '') + a + ' 区', a))
  $('status').replaceChildren(new Option('全部状态', ''))
  for (const [value, label] of Object.entries(states[mode])) $('status').add(new Option(label, value))
  $('query').value = ''
  $('query').placeholder = nearby ? '搜索路段编号或备注' : '搜 A9、#070 或 BL:A09'
  filter(records[mode][index])
}

function matchText(r, text) {
  if (!text) return true
  if (/^#?\d+$/.test(text)) return r.index === Number(text.replace('#', ''))
  if (mode === 'lot' && text.startsWith('BL:')) return r.blender.primary === text.slice(3).trim()
  if (mode === 'lot' && /^[A-H]\d+$/.test(text))
    return r.guideId === text || (/^[A-H]0\d$/.test(text) && r.blender.primary === text)
  const values = [r.title, r.summary, r.source, r.change, r.blender?.reason, states[mode][r.status]]
  return values.join(' ').toUpperCase().includes(text)
}

function filter(preferred) {
  const area = $('area').value,
    state = $('status').value,
    query = $('query').value.trim().toUpperCase()
  visible = records[mode].filter(
    (r) => (!area || area === r.area) && (!state || state === r.status) && matchText(r, query),
  )
  $('total').textContent = visible.length + ' 项'
  document.querySelector('.filters .reset').hidden = !(area || state || query)
  $('nothing').hidden = !!visible.length
  $('list').hidden = !visible.length
  $('list').replaceChildren(
    ...visible.map((r) => {
      const link = $('entry').content.firstElementChild.cloneNode(true)
      link.href = '?' + mode + '=' + r.index
      link.querySelector('.number').textContent = number(r.index)
      link.querySelector('b').textContent = r.title
      link.querySelector('.summary').textContent = r.summary
      setStatus(link.querySelector('.state'), r)
      link.onclick = (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        select(r)
        if (dialog.open) dialog.close()
      }
      return link
    }),
  )
  select(visible.includes(preferred) ? preferred : visible[0])
}

function setStatus(node, r) {
  node.dataset.status = r.status
  node.textContent = states[mode][r.status]
}

function revealRow() {
  const row = $('list').querySelector('[aria-current]')
  if (row) row.scrollIntoView({ block: 'nearest' })
}

function select(r) {
  current = r
  $('detail').hidden = !r
  $('empty').hidden = !!r
  map.selectShape(mode, visible, r)
  model(mode, r?.index)
  if (!r) return
  const i = visible.indexOf(r)
  $('list').querySelector('[aria-current]')?.removeAttribute('aria-current')
  $('list').children[i].setAttribute('aria-current', 'true')
  revealRow()
  $('previous').disabled = i === 0
  $('next').disabled = i === visible.length - 1
  $('position').textContent = i + 1 + ' / ' + visible.length
  $('name').textContent = r.title + '  ' + number(r.index)
  setStatus($('state'), r)
  showMetrics(r)
  showEvidence(r)
}

function showMetrics(r) {
  const digits = mode === 'road' ? 3 : 2
  const format = (v) => (v == null ? '—' : v.toFixed(digits))
  $('metric').textContent = (mode === 'lot' ? '外框中心偏差' : '中线平均偏差') + ' · 场景米'
  document.querySelector('.values').hidden = r.gap == null && r.oldGap == null
  $('old').textContent = format(r.oldGap)
  $('now').textContent = format(r.gap)
  if (r.gap == null) {
    $('diff').textContent = '无可比的图示' + (mode === 'lot' ? '独立轮廓' : '中线')
  } else if (r.oldGap == null) {
    $('diff').textContent = '仅有校后偏差'
  } else {
    const delta = Number((r.gap - r.oldGap).toFixed(digits))
    $('diff').textContent =
      delta === 0 ? '偏差持平' : (delta < 0 ? '偏差减少 ' : '偏差增加 ') + format(Math.abs(delta))
  }
  const profile = mode === 'road' && roadGaps[r.index]
  $('coverage').textContent = profile ? '校后最大偏差 ' + format(r.maxGap) : ''
  $('differences').hidden = !profile
  if (profile) showProfile(r, profile)
}

function showProfile(r, profile) {
  const { start, end, peak, bars, guide } = profile
  const width = ((end - start) * 300) / bars.length
  $('covered').setAttribute('x', start * 300)
  $('covered').setAttribute('width', (end - start) * 300)
  $('bars').setAttribute(
    'd',
    bars
      .map((v, i) => {
        const height = (43 * v) / Math.max(0.01, r.maxGap)
        return 'M' + (start * 300 + i * width) + ' 50v-' + height + 'h' + width + 'V50Z'
      })
      .join(''),
  )
  $('peakLine').setAttribute('d', 'M' + peak * 300 + ' 1V50')
  $('findPeak').textContent = '定位最大偏差 · ' + (peak * 100).toFixed(2) + '%'
  $('findPeak').onclick = () => {
    const slider = $('roadPosition')
    if ($('modelFrame').hidden) {
      if (r.was) $('layers').querySelector('[value=both]').click()
      map.showGap(pointAt(streets[r.index], streets[r.index].length * peak), guide)
      $('mapPane').scrollIntoView({ block: 'nearest' })
    } else {
      slider.value = peak * 100
      slider.dispatchEvent(new Event('input'))
      $('modelFrame').scrollIntoView({ block: 'nearest' })
    }
  }
}

function showEvidence(r) {
  $('facts').replaceChildren()
  const field = (label, text) => {
    if (!text) return
    const dt = document.createElement('dt'),
      dd = document.createElement('dd')
    dt.textContent = label
    dd.textContent = text
    $('facts').append(dt, dd)
  }
  if (mode === 'lot') {
    field('依据', r.source)
    field('辨认', r.reason)
    const h = buildings[r.index].h
    const height = r.oldH == null ? '新增 ' + h : r.oldH === h ? h : r.oldH + ' → ' + h
    field('楼高', height + ' 场景米，模型标称值')
    field('建模', r.change)
    const item = r.blender
    const tags = { path: '同一图形', group: '组合对应', approx: '近似对应', none: '无独立对象' }
    const hint = (item.primary || '—') + ' · ' + tags[item.match] + '。' + item.reason
    const more = item.also.length ? '一并查看 ' + item.also.join('、') + '。' : ''
    field('样片库', hint + more)
    const link = document.createElement('a')
    link.textContent = 'Blender 工作编号表 ↗'
    link.href = repository + '/blob/' + revision + '/data/buildings.csv'
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    $('facts').lastChild.append(' ', link)
    if (!r.guideId) field('待核', '缺少独立图号，保留游戏编号。')
    else if (r.status === 'approx') field('待核', '图号与单栋轮廓的对应关系仍需核对。')
  } else {
    field('依据', r.sourceId == null ? '没有独立图示中线' : '导览图第 2 页 · 图形索引 ' + r.sourceId)
    field('说明', r.note)
    if (roadGaps[r.index])
      field('偏差图', '沿道路分段显示最大偏差，空白为未测段。定位时青点代表游戏，橙圈代表对应图线。')
    field(
      '范围',
      '参与对照 ' +
        r.measuredLength.toFixed(1) +
        ' 场景米，未计入 ' +
        r.excludedLength.toFixed(1) +
        ' 场景米。',
    )
    if (r.status === 'inferred') field('待核', '补绘段的走向和连接关系。')
    else if (r.excludedLength > 0) field('待核', '参考线未覆盖整段，偏差只反映可对照部分。')
    else if (r.status === 'approx') field('待核', '图示与游戏中线的局部差异。')
  }
  const matches = [...sights, ...studio].filter((v) => v[mode + 's']?.includes(r.index))
  if (matches.length) {
    field('机位', ' ')
    const target = $('facts').lastChild
    for (const s of matches) {
      const a = document.createElement('a')
      a.href = '/compare.html?shot=' + s.id
      a.textContent = (s.still ? '样片 · ' : '') + s.title + ' ↗'
      target.append(a, ' ')
    }
  }
  const limit =
    mode === 'lot' ? '对应状态仅指图号与游戏楼体的关系。' : '邻近区按路段中点最近的游戏楼体划分，仅供筛选。'
  $('limits').textContent = '偏差仅比较游戏与导览图，不能代表实地精度。' + limit
}

for (const key of Object.keys(records)) {
  $(key + 'Total').textContent = records[key].length
  $(key).onclick = () => {
    if (key !== mode) setMode(key, 0)
  }
}
for (const input of ['query', 'area', 'status']) $(input).oninput = () => filter(current)
for (const reset of document.querySelectorAll('.reset')) reset.onclick = () => setMode(mode, current?.index)
$('next').onclick = () => select(visible[visible.indexOf(current) + 1])
$('previous').onclick = () => select(visible[visible.indexOf(current) - 1])
$('list').onkeydown = (event) => {
  if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return
  event.preventDefault()
  const link = event.key === 'ArrowUp' ? event.target.previousElementSibling : event.target.nextElementSibling
  link?.focus()
}
$('openList').onclick = () => {
  dialog.append($('sidebar'))
  dialog.showModal()
  revealRow()
}
$('closeList').onclick = () => dialog.close()
dialog.onclose = () => {
  document.querySelector('.modes').after($('sidebar'))
  revealRow()
}
narrow.onchange = () => {
  if (!narrow.matches && dialog.open) dialog.close()
}

const query = new URLSearchParams(location.search)
const key = query.has('road') ? 'road' : 'lot'
setMode(key, Number(query.get(key)))

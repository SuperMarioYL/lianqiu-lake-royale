import { stats as metrics } from './performance.js'
import { SceneSlot, StartupBudget } from './startup.js'
import { shots, overview } from './viewpoints.js'
import { vehicleSpec, isMotorcycle } from './fleet.js'
import { icon } from './icons.js'
import { Controls } from './controls.js'
import { Connection } from './connection.js'
import { RemoteTimeline } from './timeline.js'
import { partyUI } from './party.js'
import { supplyGuide } from './supply-guide.js'
import { supplySpec } from './supplies.js'
import { characterById, characters } from './characters.js'
import { characterPicker } from './character-picker.js'

const $ = (id) => document.getElementById(id)
const canvas = $('view')
let sound, hud, races, prediction, carrierAt
const budget = new StartupBudget()
const builds = new SceneSlot()
const coarse = matchMedia('(pointer:coarse)').matches
const titles = {
  identity: '编辑昵称',
  guide: '操作指南',
  invite: '好友小队',
  challenges: '环湖挑战',
  supplies: '补给图鉴',
  settings: '设置',
  scores: '实时战绩',
  atlas: '练秋湖地图',
}
const climates = { clear: '晴', wet: '雨后', rain: '小雨', auto: '时段变化' }
const nextWeather = (mode) => ({ clear: 'wet', wet: 'rain', rain: 'auto', auto: 'clear' })[mode]
let settings = {
  weather: 'clear',
  name: '湖畔旅人' + Math.floor(1000 + Math.random() * 9000),
  audio: true,
  sensitivity: 100,
  quality: coarse ? 'low' : 'high',
  third: false,
}
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('lake.profile')))
} catch {}
settings.character = (characterById(settings.character) ?? characters[0]).id
let panel = null,
  scene,
  connection,
  state,
  me
let skew = 0,
  active = false,
  playing = false,
  reconnecting = false,
  serial = 0,
  toastTimeout
let helmet = false,
  closeFlight = false,
  receivedAt = 0,
  renderTime = 0
const timeline = new RemoteTimeline()
const picker = characterPicker(settings.character, (id) => {
  settings.character = id
  apply()
})
function send(message) {
  if (!connection?.action(message)) {
    toast('网络连接中，请稍后重试')
    return false
  }
  return true
}
const party = partyUI({ send, launch, showPanel, toast, follow: (player) => hud.followAlly(player) })
const supplies = supplyGuide({ markSupply: (item) => hud.markSupply(item), showPanel })

const controls = new Controls(canvas, {
  onMenu: () => showPanel(panel ? null : 'settings'),
  onView: () => {
    if (me?.flight) {
      closeFlight = !closeFlight
    } else if (isMotorcycle(me?.car)) {
      helmet = !helmet
    } else if (me?.car == null) {
      switchView()
      hud?.notice(settings.third ? '第三人称' : '第一人称')
    }
  },
  onPanel: (p) => showPanel(panel === p ? null : p),
  onMeet: party.meet,
  onSupport: party.support,
  onBoarding: party.boarding,
})
function apply() {
  try {
    localStorage.setItem('lake.profile', JSON.stringify(settings))
  } catch {}
  $('name').textContent = settings.name
  $('sound').innerHTML = icon(settings.audio ? 'sound' : 'mute')
  $('sound').title = settings.audio ? '关闭声音' : '开启声音'
  $('sound').setAttribute('aria-label', $('sound').title)
  $('rainSwitch').textContent = climates[settings.weather]
  $('audioSwitch').textContent = settings.audio ? '开启' : '关闭'
  sound?.setEnabled(settings.audio)
  $('sensitivity').value = settings.sensitivity
  $('sensitivity').nextElementSibling.textContent = settings.sensitivity + '%'
  controls.sensitivity = settings.sensitivity / 100
  $('walkLabel').textContent = $('perspective').textContent = settings.third ? '第三人称' : '第一人称'
  for (const el of document.querySelectorAll('[data-q]')) {
    el.classList.toggle('active', el.dataset.q === settings.quality)
    el.setAttribute('aria-pressed', el.classList.contains('active'))
  }
}
function switchView() {
  settings.third = !settings.third
  apply()
}
function toast(message, duration = 2400) {
  clearTimeout(toastTimeout)
  $('toast').textContent = message
  $('toast').hidden = false
  toastTimeout = setTimeout(() => ($('toast').hidden = true), duration)
}
function showPanel(p) {
  panel = p
  sound?.setPaused(!!panel || reconnecting)
  $('overlay').hidden = !p
  for (const id in titles) $(id).hidden = id !== p
  controls.enabled = playing && !p && !reconnecting
  if (!p) {
    if (controls.enabled) {
      canvas.focus()
      controls.lock()
    }
    return
  }
  $('modal').scrollTop = 0
  $('toast').hidden = true
  $('panelTitle').textContent = titles[p]
  $('close').focus({ preventScroll: true })
  if (p === 'identity') {
    $('nickname').value = settings.name
    $('nickname').select()
  }
  if (p === 'invite') party.open()
  if (p === 'challenges') races?.open()
  if (p === 'supplies') supplies.open(state, me)
}
for (const el of document.querySelectorAll('[data-panel]')) el.onclick = () => showPanel(el.dataset.panel)
for (const el of document.querySelectorAll('[data-q]'))
  el.onclick = () => {
    settings.quality = el.dataset.q
    apply()
    scene?.setQuality(settings.quality)
  }
$('close').onclick = $('resume').onclick = () => showPanel(null)
$('overlay').onclick = (e) => {
  if (e.target === $('overlay')) showPanel(null)
}
window.addEventListener('keydown', (e) => {
  if (!playing && panel && e.code === 'Escape') showPanel(null)
})
$('identity').onsubmit = (e) => {
  e.preventDefault()
  const name = $('nickname').value.trim()
  if (!/^[\p{L}\p{N}_·-]{1,12}$/u.test(name)) return toast('请使用 1 至 12 个汉字、字母或数字')
  settings.name = name
  apply()
  showPanel(null)
}
$('sound').onclick = $('audioSwitch').onclick = () => {
  settings.audio = !settings.audio
  apply()
}
$('sensitivity').oninput = () => {
  settings.sensitivity = +$('sensitivity').value
  apply()
}
$('walkView').onclick = $('perspective').onclick = switchView
$('rainSwitch').onclick = () => {
  settings.weather = nextWeather(settings.weather)
  apply()
}
$('fsAction').onclick = $('screen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    toast('此浏览器暂不支持全屏')
  }
}
document.addEventListener('fullscreenchange', () => {
  const title = document.fullscreenElement ? '退出全屏' : '全屏'
  $('screen').title = $('fsAction').textContent = title
  $('screen').setAttribute('aria-label', title)
})
const formatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})
async function status() {
  if (active) return
  try {
    const info = await (await fetch('/status', { cache: 'no-store' })).json()
    skew = info.clock - Date.now()
    $('population').textContent =
      info.online +
      ' / ' +
      info.capacity +
      ' 人在线' +
      (info.reserved ? ' · ' + info.reserved + ' 人重连中' : '')
    $('led').classList.add('on')
  } catch {
    $('population').textContent = '服务器未连接'
    $('led').classList.remove('on')
  }
}
function clock() {
  if (!active) $('clock').textContent = '北京时间 ' + formatter.format(Date.now() + skew)
}
apply()
metrics?.mark('menu')
clock()
status()
setInterval(clock, 1000)
setInterval(status, 5000)

function progress(n, message) {
  $('loading').querySelector('progress').value = n
  $('loadingText').textContent = message
}
function leave(reason) {
  builds.cancel()
  budget.ready()
  if (touring) {
    drag = null
    const url = new URL(location.href)
    url.searchParams.delete('tour')
    url.searchParams.delete('light')
    url.searchParams.delete('weather')
    history.replaceState(null, '', url)
    orbit.plan.show(false)
    setClean(false)
  }
  touring = false
  $('tour').hidden = true
  document.body.classList.remove('touring')
  serial++
  active = playing = reconnecting = false
  controls.enabled = false
  connection?.close()
  connection = null
  sound?.stop()
  scene?.reset()
  controls.setFlight(null)
  helmet = closeFlight = false
  document.body.classList.remove('ingame')
  $('home').hidden = false
  $('hud').hidden = $('loading').hidden = true
  if (me) party.reset()
  races?.reset()
  prediction?.reset()
  timeline.reset()
  state = me = null
  showPanel(null)
  if (reason) toast(reason, 5000)
  status()
}
// A restored WebGL context cannot recover the contents of the baked targets.
// Keep user settings and the lobby, then rebuild the world on the next entry.
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault()
  metrics?.sample('contextLost', 1)
  if (active) leave('图形设备已重置，恢复后请重新进入')
  scene?.dispose()
  scene = null
})
canvas.addEventListener('webglcontextrestored', () => {
  metrics?.sample('contextRestored', 1)
  toast('图形设备已恢复，可以重新进入')
})
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return
  serial++
  builds.cancel()
  sound?.stop()
  scene?.dispose()
  picker.dispose()
})

function receive(packet, id) {
  const player = packet.players.find((p) => p.id === id)
  if (!player) return
  const recovered = reconnecting
  const prior = me
  const oldDriver = state?.cars[me?.car]?.driver
  const reset = !me || me.id !== id || me.alive !== player.alive || reconnecting
  const stageChange = me?.flight !== player.flight
  const snap = reset || me.car !== player.car || stageChange
  receivedAt = performance.now()
  if (reset) renderTime = packet.time
  controls.setFlight(player.flight)
  controls.driving = player.car != null
  if (!isMotorcycle(player.car)) helmet = false
  if (stageChange) {
    if (me?.flight !== 'dive' || player.flight !== 'glide') closeFlight = false
    if (me?.flight && !player.flight) {
      controls.pitch = Math.max(-0.45, Math.min(0.45, controls.pitch))
      hud.notice('安全着陆')
    }
  }
  if (!playing) {
    metrics?.mark('snapshot')
    playing = true
    $('loading').hidden = true
    $('hud').hidden = false
    document.body.classList.add('ingame')
    hud.resetHUD()
    canvas.focus()
  }

  if (snap) {
    if (reset || me?.car !== player.car) {
      controls.yaw = player.yaw
      controls.pitch = player.pitch
    }
    if (reset) controls.clear()
    if (reconnecting) {
      reconnecting = false
      toast(
        connection.resumed ? '连接已恢复 · 已找回角色' : prior ? '原席位已释放，已重新进入世界' : '已连接',
      )
    }
    controls.enabled = !panel
    sound.setPaused(!!panel)
    if (recovered) sound.cue('online')
    if (!prior || prior.id !== id || recovered) {
      timeline.reset()
      prediction.reset()
      if (prior && prior.id !== id) {
        scene.reset()
        hud.resetHUD()
      }
    }
  }
  if (state && packet.reset !== state.reset) hud.notice('战绩已更新')
  me = player
  state = packet
  timeline.push(state, receivedAt)
  prediction.accept(state, me, receivedAt)
  party.update(state, me)
  races.update(state, me)
  supplies.update(state, me)
  if (prior?.squad !== me.squad && me.squad) {
    sound.cue('squad')
    if (panel !== 'invite') toast('已加入小队  ' + state.squadCode + (coarse ? '' : ' · P 查看队友'))
  } else if (prior?.squad && !me.squad) toast('已退出小队')
  if (
    prior?.car != null &&
    me.car === prior.car &&
    packet.cars[me.car].driver === me.id &&
    oldDriver !== me.id
  )
    hud.notice('你已接管驾驶')
  for (const e of packet.events) {
    scene.event(e, me)
    hud.eventHUD(e, me, state)
    races.event(e, me)
    sound.event(e, me)
    if (e.id === id && e.type === 'task') sound.cue('task')
    if (e.type === 'support' && (e.id === id || e.ally === id)) sound.cue('squad')
  }
}
$('airAction').onclick = () => controls.airAction()
$('dashButton').onclick = () => controls.dashAction()
$('cancel').onclick = $('leave').onclick = () => leave()
let touring = false,
  shot = 0,
  drag = null
const requested = new URLSearchParams(location.search).get('light')
const climate = new URLSearchParams(location.search).get('weather')
const orbit = {
  plan: null,
  weather: Object.hasOwn(climates, climate) ? climate : settings.weather,
  yaw: 0,
  pitch: 0,
  optical: 1,
  started: 0,
  angle: 0.63,
  height: 1.62,
  zoom: 1.045,
  light: ['day', 'golden', 'blue', 'night'].includes(requested) ? requested : 'auto',
}
$('photo').onclick = () => {
  if (!touring) return
  const title = shots[shot].name
  scene.requestPhoto((blob) => {
    if (!blob) return toast('图片生成失败')
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = '练秋湖-' + title + '.jpg'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  })
}
function syncTour() {
  if (!touring) return
  const url = new URL(location.href)
  url.searchParams.set('tour', String(shot + 1))
  if (orbit.light === 'auto') url.searchParams.delete('light')
  else url.searchParams.set('light', orbit.light)
  url.searchParams.set('weather', orbit.weather)
  history.replaceState(null, '', url)
}
const modes = { auto: '北京时间', day: '日景', golden: '晨光', blue: '蓝调', night: '夜景' }
const rainMode = $('rainMode')
rainMode.textContent = climates[orbit.weather]
rainMode.onclick = () => {
  orbit.weather = nextWeather(orbit.weather)
  rainMode.textContent = climates[orbit.weather]
  syncTour()
}
const timeMode = $('timeMode')
timeMode.textContent = modes[orbit.light]
timeMode.onclick = () => {
  orbit.light = { auto: 'golden', golden: 'blue', blue: 'night', night: 'day', day: 'auto' }[orbit.light]
  timeMode.textContent = modes[orbit.light]
  syncTour()
}

const groups = new Map()
for (const [index, entry] of shots.entries()) {
  const name = entry.name
  const prefix = name.split(' · ')[0]
  const group = ['supply', 'race', 'supplyLineup'].includes(entry.show)
    ? '环湖挑战'
    : entry.show || isMotorcycle(entry.car)
      ? '飞行、骑行与角色'
      : entry.car != null
        ? '鸿蒙智行'
        : entry.stop || entry.follow || entry.start != null
          ? '环湖列车'
          : ['森林小镇', '湖心岛', '山顶聚落', '水镇'].includes(prefix)
            ? prefix
            : entry.plan
              ? '园区总图'
              : '建筑与湖岸'
  if (!groups.has(group)) {
    const item = document.createElement('optgroup')
    item.label = group
    groups.set(group, item)
    $('viewSelect').append(item)
  }
  groups.get(group).append(new Option(name, String(index)))
}
function setClean(value) {
  $('tour').classList.toggle('clean', value)
  $('clearView').setAttribute('aria-pressed', String(value))
}
$('clearView').onclick = () => setClean(true)
canvas.addEventListener('click', () => {
  if (touring && $('tour').classList.contains('clean')) setClean(false)
})
$('viewSelect').onchange = (e) => {
  selectShot(+e.target.value)
  e.target.blur()
}
canvas.addEventListener('pointerdown', (e) => {
  if (!touring || orbit.plan.active) return
  canvas.setPointerCapture(e.pointerId)
  drag = { x: e.clientX, y: e.clientY, id: e.pointerId }
})
canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y
  if (shots[shot].car != null || shots[shot].show === 'pilot') {
    orbit.angle += dx * 0.009
    orbit.height = Math.max(0.49, Math.min(5, orbit.height + dy * 0.018))
  } else {
    orbit.yaw += dx * 0.0031 * orbit.optical
    orbit.pitch = Math.max(-1.42, Math.min(1.42, orbit.pitch + dy * 0.0031 * orbit.optical))
  }
  drag.x = e.clientX
  drag.y = e.clientY
})
canvas.addEventListener('lostpointercapture', () => (drag = null))
canvas.addEventListener('wheel', (e) => {
  if (!touring || orbit.plan.active) return
  if (shots[shot].car == null && shots[shot].show !== 'pilot') {
    orbit.optical = Math.min(1.6, Math.max(0.36, orbit.optical * Math.exp(e.deltaY * 0.001)))
    return
  }
  orbit.zoom = Math.min(1.65, Math.max(0.6, orbit.zoom * Math.exp(e.deltaY * 0.001)))
})

const supplyViews = document.querySelectorAll('[data-inspect]')
function inspectSupply(tier, ground) {
  Object.assign(orbit, { groundSupply: ground, supplyTier: tier, yaw: 0, pitch: 0, optical: 1 })
  $('showGround').textContent = ground ? '切换空投' : '切换地面'
  $('showGround').setAttribute('aria-pressed', ground)
  for (const view of supplyViews) view.setAttribute('aria-pressed', view.dataset.inspect === tier)
  const selected = tier ? supplySpec(tier).name : '三档对比'
  $('viewname').textContent = (ground ? '地面' : '空投') + ' · ' + selected
}
for (const view of supplyViews) {
  const tier = view.dataset.inspect
  if (tier) view.style.setProperty('--tier', supplySpec(tier).color)
  view.onclick = () => inspectSupply(tier, orbit.groundSupply)
}
$('showGround').onclick = () => inspectSupply(orbit.supplyTier, !orbit.groundSupply)
let lastView = 0
$('aerialMode').onclick = () => selectShot(shot === overview ? lastView : overview)
canvas.addEventListener('dblclick', () => {
  if (touring && !orbit.plan.active) selectShot(shot)
})
function selectShot(i) {
  if (shot !== overview) lastView = shot
  shot = (i + shots.length) % shots.length
  drag = null
  Object.assign(orbit, {
    yaw: 0,
    pitch: 0,
    optical: 1,
    angle: 0.63,
    height: 1.62,
    zoom: 1.045,
    started: performance.now() / 1000,
  })
  if (isMotorcycle(shots[shot].car)) Object.assign(orbit, { angle: -0.95, height: 1.03, zoom: 1 })
  if (shots[shot].show === 'pilot') Object.assign(orbit, { angle: -1.12, height: 1.35, zoom: 1 })
  orbit.plan.show(shot === overview)
  $('aerialMode').textContent = shot === overview ? '返回取景' : '全园俯瞰'
  syncTour()
  $('viewname').textContent = shots[shot].name
  $('supplySelect').hidden = shots[shot].show !== 'supplyLineup'
  if (!$('supplySelect').hidden) inspectSupply('', false)
  $('viewSelect').value = String(shot)
  const id = shots[shot].car
  $('carLabel').hidden = id == null
  if (id != null) {
    const { length, width, height, wheelbase } = vehicleSpec(id)
    $('carLabel').firstElementChild.textContent =
      [length, width, height].map((v) => Math.round(v * 1000)).join(' × ') +
      ' mm　轴距 ' +
      Math.round(wheelbase * 1000) +
      ' mm'
  }
  $('viewindex').textContent = String(shot + 1).padStart(2, '0') + ' / ' + shots.length
}
$('back').onclick = () => selectShot(shot - 1)
$('next').onclick = () => selectShot(shot + 1)
$('exitTour').onclick = () => leave()
window.addEventListener('keydown', (e) => {
  if (!touring || e.target === $('viewSelect')) return
  if (e.code === 'KeyH' && !e.repeat) setClean(!$('tour').classList.contains('clean'))
  if (e.code === 'Escape') {
    if ($('tour').classList.contains('clean')) setClean(false)
    else leave()
  }
  if (e.code === 'KeyM') $('aerialMode').click()
  if (e.code === 'ArrowRight') selectShot(shot + 1)
  if (e.code === 'ArrowLeft') selectShot(shot - 1)
})
$('enter').onclick = () => launch(false, { squad: party.code })
$('visit').onclick = () => launch(true)
$('supplyPreview').onclick = () => {
  showPanel(null)
  shot = shots.findIndex((s) => s.show === 'supplyLineup')
  launch(true)
}
async function launch(preview, options = {}) {
  if (active) return
  if (metrics) delete metrics.marks.ready
  metrics?.mark('launch')
  metrics?.frame(0, 'start')
  active = true
  // Keep activation in the click handler, including squad joins on a cold cache.
  let context
  if (!preview && settings.audio && window.AudioContext) {
    try {
      context = new AudioContext({ latencyHint: 'interactive' })
    } catch {
      // An unavailable output device must not prevent entry.
    }
  }
  const ticket = ++serial
  stamp = frames = 0
  $('home').hidden = true
  $('loading').hidden = false
  progress(6, '正在加载练秋湖')
  try {
    if (!scene) budget.start()
    const [runtime, mode] = await Promise.all([
      import('./scene.js'),
      preview ? import('./aerial.js') : import('./gameplay.js'),
    ])
    if (serial !== ticket) return
    if (preview) orbit.plan ??= mode.aerial(canvas)
    else {
      if (!hud) {
        ;({ sound, hud, races, prediction, carrierAt } = mode.prepareGame({
          send,
          showPanel,
          onWaypoint: party.waypoint,
        }))
      }
      sound.setEnabled(settings.audio)
      sound.unlock(context)
      context = null
    }
    if (!scene) {
      const next = await builds.load((signal) =>
        runtime.createScene(
          canvas,
          settings.quality,
          (n, label) => {
            if (!signal.aborted) progress(n, label)
          },
          { signal },
        ),
      )
      if (serial !== ticket) {
        next.dispose()
        return
      }
      scene = next
    }
    scene.setQuality(settings.quality)
    if (preview) {
      touring = true
      document.body.classList.add('touring')
      $('tour').hidden = false
      $('loading').hidden = true
      selectShot(shot)
      return
    }
    progress(98, '进入公共世界')
    connection = new Connection(settings.name, {
      ...options,
      character: settings.character,
      state: receive,
      warning: toast,
      disconnected: () => {
        reconnecting = true
        prediction.reset()
        timeline.reset()
        if (!playing) progress(98, '正在重新连接世界')
        sound.setPaused(true)
        controls.enabled = false
        if (!playing) toast('连接中断，正在重连…', 3000)
      },
      failed: leave,
    })
  } catch (err) {
    if (serial !== ticket) return
    console.error(err)
    leave('世界加载失败，请检查网络和 WebGL 2 支持后重试')
  } finally {
    context?.close().catch(() => {})
  }
}

let prevTime = 0
function sampleWorld(dt) {
  const now = performance.now()
  const view = timeline.sample(me.id, now) ?? state
  const car = me.car != null ? view.cars[me.car] : null
  const lead = Math.min(0.12, 0.042 + (connection.ping || 0) / 2000)
  const previous = renderTime
  const latest = state.time + Math.min(0.18, (now - receivedAt) / 1000 + lead)
  renderTime += dt
  const error = latest - renderTime
  renderTime = Math.abs(error) > 0.12 ? latest : renderTime + error * (1 - Math.exp(-dt * 12))
  renderTime = Math.min(state.time + 0.18, Math.max(state.time, renderTime))
  if (car) {
    controls.yaw = car.yaw
    controls.pitch = 0
  } else if (me.flight === 'plane') {
    const turn = carrierAt(renderTime).yaw - carrierAt(previous).yaw
    controls.yaw += Math.atan2(Math.sin(turn), Math.cos(turn))
  }
  controls.update(dt)
  const predictionFrame = prediction.sample(dt, controls.read(), renderTime, now)
  const player = predictionFrame?.player ?? { ...me }
  if (car) {
    if (predictionFrame?.car) {
      const mine = predictionFrame.car
      view.cars[me.car] = mine
      for (const id of mine.passengers ?? []) {
        const index = view.players.findIndex((p) => p.id === id)
        if (index >= 0)
          view.players[index] = { ...view.players[index], x: mine.x, z: mine.z, y: player.y, yaw: mine.yaw }
      }
    } else Object.assign(player, { x: car.x, z: car.z, yaw: car.yaw })
    controls.yaw = player.yaw
  }
  return { player, view }
}
setInterval(() => {
  if (!playing || !connection?.ready) return
  const input = controls.read()
  const seq = connection.send(input)
  // A short button tap stays latched until there is room on the socket.
  if (seq !== null) {
    controls.read(true)
    prediction.sent(seq, input)
  }
}, 1000 / 30)

let frames = 0,
  stamp = 0,
  stats = ''
function frameReady() {
  if (metrics && !metrics.marks.ready && !scene.lost) metrics.mark('ready')
  budget.ready()
}

function animate(time) {
  if (!active && !panel) picker.draw(time)
  // Timed input, snapshots and reconnect timers continue independently.
  const passive = (playing || touring) && budget.yielding(time, controls.interacting)
  if (passive && time - prevTime < 100) {
    metrics?.frame(time, 'passive')
    requestAnimationFrame(animate)
    return
  }
  const dt = Math.min(0.09, Math.max(0.001, (time - prevTime) * 0.001))
  prevTime = time
  if (metrics && (playing || touring)) {
    metrics.frame(time, document.hidden ? 'hidden' : passive ? 'passive' : scene.lost ? 'lost' : 'active')
  }
  if (touring) {
    try {
      scene.preview(shots[shot], time * 0.001, orbit)
      frameReady()
      if (metrics) {
        if (!stamp) stamp = time
        if (++frames >= 30) {
          $('meter').textContent =
            Math.round((frames * 1000) / (time - stamp)) +
            ' FPS · ' +
            scene.calls +
            ' 次绘制 · ' +
            (scene.triangles / 1e4).toFixed(1) +
            ' 万面'
          stamp = time
          frames = 0
        }
      }
    } catch (error) {
      console.error(error)
      leave('看景模式启动失败，请尝试流畅画质')
    }
  }
  if (playing) {
    if (!stamp) stamp = time
    try {
      const { player, view } = sampleWorld(dt)
      scene.frame(
        dt,
        view,
        player,
        settings.third,
        settings.weather,
        renderTime,
        closeFlight,
        helmet,
        passive,
      )
      frameReady()
      if (metrics && ++frames >= 30) {
        stats = Math.round((frames * 1000) / (time - stamp)) + ' FPS · ' + scene.calls + ' calls'
        frames = 0
        stamp = time
      }
      hud.drawHUD(player, view, controls, connection, stats, closeFlight, renderTime)
      races.draw(player, renderTime)
      sound.update(dt, player, view.cars[player.car], renderTime)
    } catch (error) {
      console.error(error)
      leave('渲染遇到问题，请尝试流畅画质')
    }
  }
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)

const landmark = Number(new URLSearchParams(location.search).get('tour'))
if (Number.isInteger(landmark) && landmark >= 1 && landmark <= shots.length) {
  shot = landmark - 1
  launch(true)
}

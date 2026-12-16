import { CRUISE_HEIGHT, OPEN_HEIGHT, exitTime } from './airborne.js'
import { vehicleSpec, isMotorcycle } from './fleet.js'
import { GameMap } from './map.js'
import { icon } from './icons.js'
import { supplySpec } from './supplies.js'
import { nearRide } from './carpool.js'
import { goals, sameSquad } from './challenges.js'
import { courses } from './courses.js'
import { LIMIT, placeAt, isWater, MIN_Z, MAX_Z } from './world.js'
import { CAPACITY, RELOAD, DASH_RECOVERY } from './motion.js'

const $ = (id) => document.getElementById(id)
let map
export function setupMap({ onCourse, onWaypoint }) {
  map = new GameMap($('mini'), $('fullmap'), { courses, onCourse, onWaypoint })
}
export function markSupply(item) {
  map.setWaypoint(item.x, item.z)
  const pin = map.waypoint
  if (item.kind) pin.itemId = item.id
  else pin.dropId = item.id
  pin.tier = item.tier
  pin.name = item.tier || item.kind ? supplySpec(item.tier).name : '巡回补给'
  notice('已标记' + pin.name + ' · 步行靠近领取')
}
export function followAlly(p) {
  if (map.waypoint?.ally === p.id) {
    map.setWaypoint(null)
    notice('已取消跟随')
    return
  }
  map.setWaypoint(p.x, p.z)
  map.waypoint.name = p.name
  map.waypoint.ally = p.id
  notice('正在跟随 ' + p.name)
}
const directions = ['北', '东北', '东', '东南', '南', '西南', '西', '西北']

for (let i = -180; i <= 540; i += 15) {
  const el = document.createElement('span')
  const deg = (i + 360) % 360
  el.textContent = directions[deg / 45] || deg
  el.style.left = i * 3 + 'px'
  $('headings').append(el)
}
const text = (id, value) => {
  const el = $(id)
  if (el.textContent !== String(value)) el.textContent = value
}
let supplyUntil = 0
function supplyNotice(e, me) {
  const spent = e.type === 'backup'
  const tier = spent ? 'storage' : (e.tier ?? 'terminal')
  const spec = supplySpec(tier)
  const award = e.award ?? {}
  const lines = []
  if (award.shield) lines.push('护盾 +' + award.shield)
  if (award.meds) lines.push('医疗包 +' + award.meds)
  if (award.boost) lines.push('疾行 ' + award.boost + ' 秒')
  if (award.backup) lines.push('备份 ×1')
  const shared = e.type === 'delivery' && e.owner !== me.id
  const title = (shared ? '队友共享 · ' : '') + spec.name + (e.points ? '  +' + e.points + ' 分' : '')
  text('supplyHeadline', spent ? '数存备份已启用' : title)
  text('supplyAward', spent ? '护盾 +' + e.amount + ' · 备份已消耗' : lines.join(' · '))
  $('supplyGlyph').innerHTML = icon(tier)
  $('supplyToast').style.setProperty('--tier', spec.color)
  $('supplyToast').hidden = false
  supplyUntil = performance.now() + (spec.rank === 3 ? 2900 : 2050)
}
let lastBoard = 0,
  hurt = 0,
  hit = 0,
  pulse = 0,
  showImpact = 0,
  noticeUntil = 0,
  lastUpdate = 0,
  entered = 0
export function notice(message) {
  text('notice', message)
  noticeUntil = performance.now() + 1800
}
export function resetHUD() {
  entered = performance.now()
  $('feed').replaceChildren()
  text('recap', '')
  $('linkState').hidden = true
  map.setWaypoint(null)
  lastBoard = 0
  supplyUntil = 0
  $('supplyToast').hidden = true
  lastUpdate = pulse = hit = hurt = showImpact = noticeUntil = 0
}
export function eventHUD(e, me, state) {
  const name = (id) => state.players.find((p) => p.id === id)?.name || '旅人'
  if (e.id === me.id) {
    if (e.type === 'delivery' || e.type === 'loot' || e.type === 'backup') supplyNotice(e, me)
    if (e.type === 'assist') notice('助攻  +' + e.points + ' 分')
    if (e.type === 'task')
      notice('挑战达成 · ' + goals.find((g) => g.key === e.key).title + '  +' + e.points + ' 分')
    if (e.type === 'pingMark') notice('已共享集合点')
    if (e.type === 'support') notice('已为 ' + name(e.ally) + ' 恢复 ' + e.amount + ' 点生命')
  } else if (e.type === 'pingMark') notice(name(e.id) + ' 标记了集合点')
  if (e.type === 'support' && e.ally === me.id) notice(name(e.id) + ' 为你恢复 ' + e.amount + ' 点生命')

  if (e.type === 'shot' && e.id === me.id) pulse = performance.now() + 82
  if (e.type === 'impact') {
    const now = performance.now()
    if (e.hit === me.id) hurt = now + 145
    if (e.id === me.id && e.hit) {
      hit = now + 150
      showImpact = now + 325
      const shield = e.absorbed > 0
      $('impact').classList.toggle('shield', shield)
      $('reticle').classList.toggle('shield', shield)
      const label = shield ? '护盾 ' + e.absorbed + (e.amount ? '  ·  ' + e.amount : '') : e.amount
      text('impact', label)
    }
  }
  if (e.type === 'kill') {
    const line = document.createElement('div')
    line.textContent = name(e.id) + '  ›  ' + name(e.victim)
    if (e.id === me.id || e.victim === me.id) line.style.color = 'var(--gold)'
    if (e.id === me.id)
      notice((e.streak > 1 ? e.streak + ' 连击  ·  ' : '击败  ') + name(e.victim) + '  +' + e.points + ' 分')
    if (e.victim === me.id) text('recap', name(e.id) + ' 击败了你　·　积分 ' + me.score)
    $('feed').prepend(line)
    if ($('feed').children.length > 3) $('feed').lastChild.remove()
    setTimeout(() => line.remove(), 4200)
  }
  if (e.type === 'heal' && e.id === me.id) notice('已使用医疗包')
}
function renderBoard(state, me) {
  const ordered = [...state.players].sort(
    (a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths || a.index - b.index,
  )
  const left = Math.ceil((state.reset - state.clock) / 1000)
  text(
    'scoreinfo',
    state.online +
      ' 人在线 · ' +
      ordered.filter((p) => p.bot).length +
      ' 名训练机器人　下次清榜 ' +
      Math.floor(left / 60) +
      ':' +
      String(left % 60).padStart(2, '0'),
  )
  const lines = document.createDocumentFragment()
  function row(values, active) {
    const div = document.createElement('div')
    if (active) div.className = 'mine'
    for (const v of values) {
      const el = document.createElement('span')
      el.textContent = v
      div.append(el)
    }
    lines.append(div)
  }
  row(['#', '玩家', '击败', '助攻', '倒地', '积分'])
  ordered.forEach((p, i) =>
    row(
      [
        i + 1,
        p.name +
          (p.bot
            ? ' · AI'
            : p.id === me.id
              ? ' · 你'
              : p.away
                ? ' · 重连'
                : sameSquad(p, me)
                  ? ' · 队友'
                  : ''),
        p.kills,
        p.assists,
        p.deaths,
        p.score,
      ],
      p.id === me.id,
    ),
  )
  $('ranklist').replaceChildren(lines)
}

function flightStatus(p, touch, close) {
  const flying = !!p.flight
  $('hud').classList.toggle('airborne', flying)
  $('airHelp').hidden = $('altimeter').hidden = !flying
  if (!flying) return
  const plane = p.flight === 'plane'
  const dive = p.flight === 'dive'
  const leaving = plane && p.drop <= exitTime(p.index)
  text('airStage', plane ? '云梭 07' : dive ? '自由落体' : p.open < 1 ? '正在开伞' : '翼伞滑翔')
  text('sink', plane ? '距地高度' : '↓ ' + Math.round(Math.max(0, -p.vy)) + ' m/s')
  $('airAction').hidden = (!plane && !dive) || leaving
  text('airLabel', plane ? '跳伞' : '开伞')
  text(
    'airInfo',
    plane
      ? leaving
        ? '正在离舱'
        : (p.followJump ? '跟跳已开启 · ' : p.waiting ? '等候队友 · ' : '') +
          Math.ceil(p.drop) +
          ' 秒后自动跳伞'
      : dive
        ? '离障碍约 ' + OPEN_HEIGHT + ' m 时自动开伞'
        : p.landing
          ? '正在避让 · 辅助着陆'
          : Math.round(Math.hypot(p.airVX, p.airVZ) * 3.6) + ' km/h',
  )
  const steer = touch ? '左侧摇杆控向   右侧滑动转向' : 'WASD 控向   鼠标转向   Shift 加速'
  text(
    'airControls',
    plane
      ? touch
        ? '轻点地图选落点   滑动环顾'
        : 'M 选落点   V ' + (close ? '巡航视角' : '后舱视角') + '   拖动环顾'
      : steer + (dive ? '' : touch ? '   后拉减速' : '   S 减速'),
  )
}
export function drawHUD(me, state, ctrl, connection, stats, close, renderTime) {
  const { ping, jitter, retries, stale } = connection
  if (map.waypoint?.ally) {
    const p = state.players.find((q) => q.id === map.waypoint.ally && sameSquad(me, q))
    if (!p || p.away) map.setWaypoint(null)
    else Object.assign(map.waypoint, { x: p.x, z: p.z })
  }
  const now = performance.now()
  const metres = map.update(me, state, !$('atlas').hidden, renderTime)
  if (metres != null && me.flight) {
    text('agl', metres)
    $('heightStrip').style.transform = 'scaleY(' + Math.min(1, metres / CRUISE_HEIGHT) + ')'
  }
  if (!$('scores').hidden && now - lastBoard > 250) {
    renderBoard(state, me)
    lastBoard = now
  }
  const degree = ((((me.yaw * 180) / Math.PI) % 360) + 450) % 360
  $('headings').style.transform = 'translateX(' + -3 * degree + 'px)'
  text('degree', (Math.round(degree) % 360) + '°')
  $('reticle').classList.toggle('hit', now < hit)
  $('reticle').classList.toggle('pulse', now < pulse)
  $('impact').hidden = now >= showImpact || !!me.flight || !me.alive
  $('hurt').style.opacity = now < hurt ? '1' : '0'
  if (now > noticeUntil) text('notice', '')
  if (supplyUntil && (now > supplyUntil || !me.alive)) {
    $('supplyToast').hidden = true
    supplyUntil = 0
  }
  // The physical display is driven every frame. Keep its HUD reading in
  // step even when a network update falls between broader layout updates.
  const car = me.car != null ? state.cars[me.car] : null
  const passenger = car && car.driver !== me.id
  const charge = car ? Math.round(Math.abs(car.speed) * 3.6) : me.ammo
  text('charge', charge)
  const wait = Math.max(0, (me.dashReady ?? 0) - renderTime)
  $('dashButton').hidden = !!car || !me.alive || !!me.flight
  $('dashButton').disabled = wait > 0 || me.air || me.y < 0 || me.focus
  $('dashButton').style.setProperty('--ready', Math.max(0, 1 - wait / DASH_RECOVERY) * 100 + '%')
  text('dashLabel', wait > 0 ? wait.toFixed(1) + ' s' : '滑步')
  if (now - lastUpdate < 65) return
  lastUpdate = now
  const near = !me.flight && !car && nearRide(me, state.cars, state.players)
  const touch = matchMedia('(pointer:coarse)').matches
  flightStatus(me, touch, close)
  $('hud').classList.toggle('driving', !!car)
  $('hud').classList.toggle('riding', isMotorcycle(car?.id))
  $('reticle').hidden = !!car || !me.alive || !!me.drop
  $('down').hidden = me.alive
  if (!me.alive) $('down').lastElementChild.textContent = Math.ceil(me.respawn) + ' 秒后自动复活'
  text('kda', me.score + ' 分　击败 ' + me.kills)
  $('linkState').hidden = !stale
  if (stale) text('linkState', retries ? '正在重连 · 第 ' + retries + ' 次' : '正在同步世界…')
  $('net').classList.toggle('lag', ping > 150 || jitter > 50)

  text(
    'net',
    state.online +
      ' 人在线   ' +
      (state.reserved ? state.reserved + ' 人重连中   ' : '') +
      (ping == null ? '' : ping + ' ms' + (stats ? '  抖动 ' + jitter + ' ms' : '')) +
      (stats ? '   ' + stats : ''),
  )
  text('place', placeAt(me.x, me.z))
  text('kits', '医疗包  ' + me.meds + (touch ? '' : '  [Q]'))
  text('boost', me.boost ? '疾行 ' + Math.ceil(me.boost) + 's' : '')
  $('backup').hidden = !me.backup
  $('armorbar').value = me.shield
  $('hpbar').value = me.hp
  text('hp', me.hp)
  text('armor', me.shield)
  text(
    'kit',
    car
      ? vehicleSpec(car.id).name +
          (passenger ? ' · 乘客' : car.passengers?.length ? ' · ' + (car.passengers.length + 1) + '人' : '') +
          (touch ? '' : '  ·  F 下车')
      : me.reload
        ? '能量回充中'
        : '极光  /  脉冲',
  )
  text('unit', car ? 'km/h' : '/ ' + CAPACITY)
  $('battery').value = car
    ? Math.min((Math.abs(car.speed) / vehicleSpec(car.id).speedLimit) * 30, 30)
    : me.reload
      ? (1 - me.reload / RELOAD) * 30
      : charge
  $('touchuse').hidden = !near && !car
  text('touchuse', car ? '下车' : near?.driver ? '合乘' : isMotorcycle(near?.id) ? '骑行' : '上车')
  const edge = Math.min(LIMIT - Math.abs(me.x), me.z - MIN_Z, MAX_Z - me.z)
  let hint = ''
  if (near)
    hint =
      (touch ? '' : '[F]  ') +
      (near.driver ? '与队友合乘 ' : isMotorcycle(near.id) ? '骑乘 ' : '驾驶 ') +
      vehicleSpec(near.id).name
  else if (edge < 6) hint = '已到园区边界'
  else if (me.protection && !car) hint = '重生保护  ' + Math.ceil(me.protection) + ' s'
  else if (car) hint = ''
  else if (isWater(me.x, me.z)) hint = '涉水减速'
  else if (me.reload) hint = '回充  ' + me.reload.toFixed(1) + ' s'
  else if (me.hp < 55 && me.meds) hint = touch ? '可使用医疗包' : '[Q]  使用医疗包'
  text('callout', hint)
  if (map.waypoint) {
    const x = map.waypoint.x - me.x,
      z = map.waypoint.z - me.z,
      dist = Math.hypot(x, z)
    if (
      dist < 3 &&
      !me.flight &&
      map.waypoint.dropId == null &&
      map.waypoint.itemId == null &&
      !map.waypoint.ally
    ) {
      map.setWaypoint(null)
      notice('已到达标记位置')
    }
    const a = Math.atan2(x, -z) - me.yaw
    const tier = map.waypoint?.tier
    $('marker').style.setProperty('--tier', tier ? supplySpec(tier).color : '')
    $('marker').hidden = !!map.waypoint?.ally && dist < 3
    $('marker').style.left = 50 + Math.max(-30, Math.min(30, Math.atan2(Math.sin(a), Math.cos(a)) * 32)) + '%'
    text('marker', (map.waypoint?.name ? map.waypoint.name + ' · ' : '') + Math.round(dist) + ' m')
  } else text('marker', '')
  text(
    'hints',
    passenger
      ? '队友驾驶中     F 下车     G 集合'
      : car
        ? 'W S  加减速     A D  转向     Shift  加速' + (isMotorcycle(car.id) ? '     V  骑手 / 跟车' : '')
        : now - entered < 22000 || !ctrl.locked
          ? 'WASD  移动     ' +
            (ctrl.locked ? '左键  发射' : '点击画面控制视角') +
            '     V  视角     M  地图     Esc  菜单'
          : '',
  )
}

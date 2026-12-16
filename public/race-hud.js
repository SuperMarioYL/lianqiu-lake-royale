import { courses, nearestCourse } from './courses.js'
import { goals, raceTime, TRIAL_LIMIT, nearestDrop, DROP_PERIOD, DROP_LAND } from './challenges.js'

const $ = (id) => document.getElementById(id)
function text(id, value) {
  const node = $(id)
  if (node.textContent !== value) node.textContent = value
}
const metres = (p, g) => Math.round(Math.hypot(g.x - p.x, g.z - p.z))
const labelTime = (ms) => (ms == null ? '—' : raceTime(ms))
function chart(course) {
  const gates = course.gates
  const east = gates.map((g) => -g.z),
    south = gates.map((g) => g.x)
  const middle = (a) => (Math.min(...a) + Math.max(...a)) / 2
  const sx = middle(east),
    sy = middle(south)
  const scale = Math.min(
    203 / (Math.max(...east) - Math.min(...east)),
    72 / (Math.max(...south) - Math.min(...south)),
  )
  const points = gates.map((_, i) => [(east[i] - sx) * scale + 122, (south[i] - sy) * scale + 52])
  const svg = $('routeLine')
  svg.replaceChildren()
  function draw(type, options) {
    const el = document.createElementNS(svg.namespaceURI, type)
    for (const [name, value] of Object.entries(options)) el.setAttribute(name, value)
    svg.append(el)
    return el
  }
  for (const w of [9, 3]) {
    draw('polyline', {
      points: points.join(' '),
      fill: 'none',
      'stroke-linejoin': 'round',
      'stroke-width': w,
      stroke: w === 9 ? '#142a3e' : '#85eaff',
    })
  }
  points.forEach(([cx, cy], i) => {
    const end = i === points.length - 1
    const edge = !i || end
    draw('circle', {
      cx,
      cy,
      r: edge ? 10 : 4,
      fill: end ? '#ffce50' : i ? '#c4f7ff' : '#74f7be',
      stroke: '#071b28',
      'stroke-width': 2,
    })
    if (edge)
      draw('text', {
        x: cx,
        y: cy + 3.8,
        'text-anchor': 'middle',
        fill: '#061623',
        'font-size': 11,
        'font-weight': 900,
      }).textContent = end ? '终' : '起'
  })
}

export function raceHUD({ send, showPanel, markDrop }) {
  let chosen,
    me,
    state,
    boardKey,
    lastFinish,
    until = 0
  const rows = goals.map((goal) => {
    const el = document.createElement('div')
    const title = document.createElement('b'),
      value = document.createElement('span'),
      bonus = document.createElement('small')
    title.textContent = goal.title
    bonus.textContent = '+' + goal.bonus
    el.append(title, value, bonus)
    $('taskRows').append(el)
    return { el, goal, value }
  })
  function choose(id) {
    if (!courses[id]) return
    chosen = courses[id]
    $('courseSelect').value = String(id)
    chart(chosen)
    text('courseLength', chosen.length + ' m')
    text('courseGates', chosen.gates.length + ' 道计时门')
    boardKey = null
    refresh()
  }
  function open() {
    if (!me) return
    const list = courses.slice().sort((a, b) => metres(me, a.gates[0]) - metres(me, b.gates[0]))
    $('courseSelect').replaceChildren(
      ...list.map((c) => new Option(c.name + (c.id === 0 ? '  ·  技巧弯' : ''), String(c.id))),
    )
    const recent = lastFinish && state.time - lastFinish.at < 45 ? lastFinish.course : null
    choose(me.race?.course ?? recent ?? list[0].id)
  }
  function follow(id) {
    if (send({ type: 'course', id })) showPanel(null)
  }
  $('navigateDrop').onclick = () => {
    const drop = nearestDrop(state.drops, me)
    if (!drop) return
    markDrop(drop)
    showPanel(null)
  }
  $('courseSelect').onchange = (e) => choose(+e.target.value)
  $('closestCourse').onclick = () => choose(nearestCourse(me.x, me.z).id)
  $('trackCourse').onclick = () => follow(chosen.id)
  $('cancelTrial').onclick = () => follow(null)
  function refresh() {
    if (!chosen || !me || $('challenges').hidden) return
    const seconds = Math.max(0, Math.ceil((state.reset - state.clock) / 1000))
    text('myPoints', String(me.score))
    text(
      'resetCountdown',
      Math.floor(seconds / 60) + '分' + String(seconds % 60).padStart(2, '0') + '秒后更新',
    )
    for (const { el, goal, value } of rows) {
      const done = Math.min(goal.target, me[goal.key])
      el.classList.toggle('complete', done >= goal.target)
      value.textContent = done + ' / ' + goal.target + ' ' + goal.unit
      el.style.setProperty('--progress', (done / goal.target) * 100 + '%')
    }
    text('courseRange', '起点距你 ' + metres(me, chosen.gates[0]) + ' m')
    const drop = nearestDrop(state.drops, me)
    const count = (state.drops || []).filter((d) => d.claimedAt == null).length
    const airborne = state.dropPhase < DROP_LAND
    const remaining = Math.ceil((airborne ? DROP_LAND : DROP_PERIOD) - state.dropPhase)
    text('deliveryStatus', count + ' 箱可寻 · ' + remaining + ' 秒后' + (airborne ? '落地' : '刷新'))
    text('navigateDrop', drop ? '最近 ' + metres(me, drop) + ' m' : '已领完')
    $('navigateDrop').disabled = !drop
    const current = me.race?.course === chosen.id
    text('trackCourse', current ? '返回赛道' : me.race ? '切换赛道' : '导航至起点')
    $('cancelTrial').hidden = !me.race
    const board = [['组别', '我的最佳', '全服最佳']]
    for (const mode of ['foot', 'motor']) {
      const record = state.records?.find((r) => r.course === chosen.id && r.mode === mode)
      const pb = state.personalBests?.[chosen.id + '-' + mode]
      board.push([
        mode === 'foot' ? '步行' : '载具',
        labelTime(pb),
        record ? record.name + '  ' + labelTime(record.ms) : '—',
      ])
    }
    const key = JSON.stringify(board)
    if (key !== boardKey) {
      $('courseTimes').replaceChildren(
        ...board.flatMap((row) =>
          row.map((content) => {
            const cell = document.createElement('span')
            cell.textContent = content
            return cell
          }),
        ),
      )
      boardKey = key
    }
  }
  function update(snapshot, player) {
    if (state?.reset !== snapshot.reset || me?.id !== player.id) lastFinish = null
    me = player
    state = snapshot
    refresh()
  }
  function event(e, player) {
    if (e.id !== player.id) return
    if (e.type === 'expired') {
      text('racePlace', '计时结束')
      text('gateResult', '下次再战')
      text('gateBonus', '按 T 重新选择赛道')
      until = performance.now() + 3100
    } else if (e.type === 'gate') {
      const course = courses[e.course]
      const top = state.records?.find((r) => r.course === e.course && r.mode === e.mode)
      const title =
        e.record && top?.ms === e.ms
          ? top.holders?.length > 1
            ? '并列全服纪录'
            : '全服纪录'
          : e.best
            ? '个人最佳'
            : '完赛'
      if (e.finish) lastFinish = e
      text('racePlace', course.name + '　' + (e.finish ? '完赛' : !e.gate ? '计时开始' : '通过计时门'))
      text(
        'gateResult',
        e.finish ? raceTime(e.ms) : !e.gate ? '出发' : e.gate + 1 + ' / ' + course.gates.length,
      )
      text('gateBonus', e.finish ? title + '  +' + e.points + ' 分' : '')
      $('checkpoint').classList.toggle('record', !!e.finish)
      until = performance.now() + (e.finish ? 4500 : 1050)
    }
  }
  function draw(player, time) {
    $('checkpoint').hidden = performance.now() > until || !player.alive
    const race = player.race
    const course = race ? courses[race.course] : nearestCourse(player.x, player.z)
    const gate = course.gates[race?.next ?? 0]
    const dist = metres(player, gate)
    const done = goals.filter((g) => player[g.key] >= g.target).length
    const finished = !race && lastFinish && time - lastFinish.at < 12
    text('raceName', race ? course.name : finished ? '查看成绩' : '环湖挑战')
    text(
      'raceHint',
      finished
        ? raceTime(lastFinish.ms) + ' · ' + player.score + ' 分'
        : race
          ? '进度 ' + race.next + ' / ' + course.gates.length + ' · ' + player.score + ' 分'
          : done + ' / ' + goals.length + ' · 最近 ' + dist + ' m',
    )
    $('courseRibbon').hidden = !race || !player.alive
    $('hud').classList.toggle('racing', !!race)
    if (!race) return
    const running = race.started != null
    const elapsed = running ? Math.max(0, time - race.started) : 0
    const finish = race.next === course.gates.length - 1
    text('gateName', !running ? '前往起点' : finish ? '冲向终点' : '第 ' + (race.next + 1) + ' 道门')
    text('gateRange', dist + ' m' + (running ? (race.mode === 'motor' ? ' · 载具' : ' · 步行') : ''))
    text('stopwatch', running ? raceTime(elapsed * 1000) : '')
    $('stopwatch').classList.toggle('urgent', TRIAL_LIMIT - elapsed < 20)
    const bearing = Math.atan2(gate.x - player.x, player.z - gate.z) - player.yaw
    $('turnArrow').style.transform = 'rotate(' + bearing + 'rad)'
    $('gateProgress').style.transform = 'scaleX(' + race.next / course.gates.length + ')'
  }
  function reset() {
    chosen = me = state = lastFinish = null
    until = 0
  }
  return { open, update, draw, follow, event, reset }
}

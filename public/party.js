import { inviteLink, qrImage } from './invite.js'
import { sameSquad, closestAlly, inviteCode, SQUAD_LIMIT } from './challenges.js'

const $ = (id) => document.getElementById(id)
const valid = (code) => /^[A-HJ-NP-Z2-9]{6}$/.test(code)
const distance = (a, b) => Math.round(Math.hypot(a.x - b.x, a.z - b.z)) + ' m'

export function partyUI({ launch, send, showPanel, toast, follow }) {
  let me, packet, rosterKey, peerKey
  const url = new URL(location.href)
  let requested = inviteCode(
    url.searchParams.get('squad') || new URLSearchParams(url.hash.slice(1)).get('squad'),
  )
  if (!valid(requested)) requested = ''
  if (requested) {
    $('entryMode').textContent = '加入小队 ' + requested
    $('squadCode').value = requested
  }
  let base = location.origin
  function hideQr() {
    $('inviteQr').hidden = true
    $('toggleQr').setAttribute('aria-expanded', 'false')
    $('qrImage').removeAttribute('src')
  }
  function updateLink() {
    const code = packet?.squadCode
    $('inviteLabel').textContent = code ? '邀请链接 · 含小队码' : '世界地址 · 无需小队码'
    const url = inviteLink(base, code)
    if ($('shareurl').value !== url) hideQr()
    $('shareurl').value = url
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
  async function address() {
    hideQr()
    updateLink()
    $('toggleQr').hidden = local
    if (!local) {
      $('shareinfo').textContent = '好友需能访问此服务地址。'
      return
    }
    let routes = []
    try {
      const reply = await (await fetch('/join-address', { cache: 'no-store' })).json()
      routes = reply.addresses ?? (reply.lan ? [reply.lan] : [])
    } catch {}
    if (!routes.includes(base)) base = routes[0] || location.origin
    $('routeChoice').hidden = routes.length < 2
    $('routeChoice').replaceChildren(...routes.map((r) => new Option(new URL(r).host, r)))
    $('routeChoice').value = base
    $('toggleQr').hidden = !routes.length
    updateLink()
    $('shareinfo').textContent = routes.length
      ? '局域网候选地址。好友需要能访问这台设备。'
      : '此地址仅限本机。跨设备请使用可达的局域网地址。'
  }
  $('routeChoice').onchange = (e) => {
    base = e.target.value
    updateLink()
  }
  $('toggleQr').onclick = async () => {
    if (!$('inviteQr').hidden) return hideQr()
    const value = $('shareurl').value
    try {
      const image = await qrImage(value)
      if ($('shareurl').value !== value || $('invite').hidden) return
      $('qrImage').src = image
      $('toggleQr').setAttribute('aria-expanded', 'true')
      $('inviteQr').hidden = false
      $('inviteQr').scrollIntoView({ block: 'nearest' })
    } catch {
      toast('二维码暂不可用，请复制邀请地址')
    }
  }
  async function copy(value, hint) {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      const field = $('shareurl')
      const original = field.value
      field.value = value
      field.select()
      const ok = document.execCommand('copy')
      field.value = original
      if (!ok) {
        field.select()
        return toast('已选中邀请地址，请手动复制')
      }
    }
    toast(hint)
  }
  $('copy').onclick = () => copy($('shareurl').value, '已复制地址')
  $('copyCode').onclick = () => copy(packet.squadCode, '已复制小队码')
  function join(code) {
    if (!me) {
      showPanel(null)
      launch(false, { squad: code, createSquad: !code })
      return
    }
    send({ type: 'squad', command: code ? 'join' : 'create', code })
  }
  $('newTeam').onclick = () => join()
  $('joinTeam').onsubmit = (e) => {
    e.preventDefault()
    const code = inviteCode($('squadCode').value)
    if (!valid(code)) return toast('请输入好友提供的 6 位小队码')
    join(code)
  }
  $('quitTeam').onclick = () => send({ type: 'squad', command: 'leave' })
  function waypoint(point) {
    if (me?.squad) send({ type: 'pingMark', x: point?.x ?? null, z: point?.z ?? null })
  }
  function meet() {
    if (!me?.squad) return showPanel('invite')
    waypoint(me)
  }
  function boarding() {
    if (!me?.squad) return showPanel('invite')
    if (me.flight === 'plane') send({ type: 'boarding' })
  }
  $('airSync').onclick = $('teamBoarding').onclick = boarding
  function support() {
    if (!me?.squad) return showPanel('invite')
    send({ type: 'support' })
  }
  $('partyMeet').onclick = $('shareSpot').onclick = meet
  $('support').onclick = support
  for (const container of [$('teamPeers'), $('partyMembers')]) {
    container.onclick = (e) => {
      const id = e.target.closest('[data-ally]')?.dataset.ally
      if (!id) return
      const target = packet.players.find((p) => p.id === id && sameSquad(p, me))
      if (!target) return
      follow(target)
      if (!$('invite').hidden) showPanel(null)
    }
  }
  function open() {
    $('createLabel').textContent = me ? '创建小队' : '创建小队并进入'
    address()
    refresh()
  }
  function makeRow(p, compact) {
    const self = p.id === me.id
    const el = document.createElement(self ? 'div' : 'button')
    if (!self) {
      el.dataset.ally = p.id
      el.title = '跟随 ' + p.name
    }
    const name = document.createElement('strong')
    const duplicate = packet.players.some((q) => q.id !== p.id && sameSquad(q, p) && q.name === p.name)
    name.textContent = (duplicate ? '#' + (p.index + 1) + ' ' : '') + p.name + (self ? ' · 我' : '')
    const status = document.createElement('small')
    el.append(name, status)
    updateRow(el, p, compact)
    return el
  }
  function updateRow(el, p, compact) {
    const status = el.lastElementChild
    const self = p.id === me.id
    const label = p.away
      ? '重连中'
      : !p.alive
        ? '等待复活'
        : self
          ? '在线'
          : p.car != null && p.car === me.car
            ? '同车'
            : distance(p, me)
    const info = compact ? label : label + ' · ' + p.hp + ' HP'
    if (status.textContent !== info) status.textContent = info
    el.className = 'teamRow' + (p.away ? ' away' : '')
    el.style.setProperty('--hp', p.hp + '%')
  }
  function refresh() {
    const code = packet?.squadCode
    const members = code ? packet.players.filter((p) => sameSquad(p, me)) : []
    const others = members.filter((p) => p.id !== me.id)
    const label = code ? members.length + '/' + SQUAD_LIMIT : ''
    $('teamKey').classList.toggle('teamed', !!code)
    if ($('teamCount').textContent !== label) $('teamCount').textContent = label
    $('teamStrip').hidden = !code
    const aboard = !!code && me.flight === 'plane' && me.drop > 0.55
    $('airSync').hidden = $('teamBoarding').hidden = !aboard
    if (aboard) {
      const lead = packet.pilotLead === me.id
      const action = lead ? (me.waiting ? '结束等候' : '等队友') : me.followJump ? '取消跟跳' : '跟随跳伞'
      if ($('syncLabel').textContent !== action) {
        $('syncLabel').textContent = action
        $('teamBoarding').textContent = action + (lead && !me.waiting ? ' · 最长等候 90 秒' : '')
      }
    }
    if (code) {
      const text = '小队  ' + code
      if ($('teamTag').textContent !== text) $('teamTag').textContent = text
      $('support').hidden = !closestAlly(me, members)
      const key = others.map((p) => p.id).join()
      if (peerKey !== key) {
        $('teamPeers').replaceChildren(...others.map((p) => makeRow(p, true)))
        peerKey = key
      } else {
        others.forEach((p, i) => updateRow($('teamPeers').children[i], p, true))
      }
    }
    if ($('invite').hidden) return
    $('inTeam').hidden = $('teamHelp').hidden = !code
    $('findTeam').hidden = !!code
    $('myCode').textContent = code || ''
    if (code) {
      const key = members.map((p) => p.id).join()
      if (rosterKey !== key) {
        $('partyMembers').replaceChildren(...members.map((p) => makeRow(p, false)))
        rosterKey = key
      } else members.forEach((p, i) => updateRow($('partyMembers').children[i], p, false))
    }
  }
  function update(state, player) {
    const changed = packet?.squadCode !== state?.squadCode
    packet = state
    me = player
    if (changed) {
      peerKey = rosterKey = null
      updateLink()
    }
    refresh()
  }
  function reset() {
    me = packet = null
    rosterKey = peerKey = null
    requested = ''
    $('squadCode').value = ''
    $('entryMode').textContent = '空降入场'
    const url = new URL(location.href)
    if (url.hash.startsWith('#squad=')) url.hash = ''
    url.searchParams.delete('squad')
    history.replaceState(null, '', url)
    updateLink()
  }
  return {
    open,
    update,
    waypoint,
    meet,
    support,
    boarding,
    reset,
    get code() {
      return requested
    },
  }
}

import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { randomBytes, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { networkInterfaces } from 'node:os'
import { WebSocket, WebSocketServer } from 'ws'
import { Match, SLOTS, roundWorld } from './match.js'
import { createCars } from '../public/driving.js'
import { advanceRides, useRide, dropRider } from '../public/carpool.js'
import { SnapshotEncoder } from '../public/snapshot-codec.js'
import { characterById } from '../public/characters.js'
import { courses } from '../public/courses.js'
import { Deliveries } from './delivery.js'

const root = new URL('../public/', import.meta.url)
const vendor = new URL('../node_modules/three/', import.meta.url)
const qrLibrary = new URL(import.meta.resolve('qrcode-generator'))
const types = {
  js: 'text/javascript',
  css: 'text/css',
  html: 'text/html',
  webp: 'image/webp',
  jpg: 'image/jpeg',
  png: 'image/png',
  hdr: 'application/octet-stream',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
}
const HALF_HOUR = 1800000
const DT = 1 / 30
export function lanAddresses(port, interfaces = networkInterfaces()) {
  const physical = (name) => /^(en\d|eth\d|wlan\d|wi-fi|ethernet)/i.test(name)
  const local = Object.entries(interfaces)
    .sort(([a], [b]) => Number(physical(b)) - Number(physical(a)))
    .flatMap(([, nets]) => nets)
    .filter(
      (net) =>
        !net.internal &&
        net.family === 'IPv4' &&
        /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(
          net.address,
        ),
    )
  return [...new Set(local.map((n) => 'http://' + n.address + ':' + port))]
}

export function createWorldServer({ now = Date.now, grace = 15000, fill = true } = {}) {
  const peers = new Map()
  const cars = createCars()
  const match = new Match([], {
    fill,
    cars,
    courses,
    updateCars(game, dt) {
      for (const p of game.players)
        if (!p.flight && game.getInput(p.id)?.interact) useRide(p, cars, game.byId)
      advanceRides(cars, game.byId, game.inputs, dt)
    },
  })
  const deliveries = new Deliveries()
  let period = Math.floor(now() / HALF_HOUR)
  function status() {
    const online = [...peers.values()].filter((peer) => peer.ws).length
    const reserved = peers.size - online
    return {
      online,
      capacity: SLOTS,
      clock: now(),
      reset: (period + 1) * HALF_HOUR,
      ...(reserved ? { reserved } : {}),
    }
  }
  const http = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-cache')
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
    let path = req.url.split('?')[0]
    if (path === '/status')
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(status()))
    if (
      path === '/join-address' &&
      ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
    ) {
      const addresses = http.address().address === '0.0.0.0' ? lanAddresses(http.address().port) : []
      const lan = addresses[0] ?? null
      return res
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ lan, addresses }))
    }
    if (path === '/') path = '/index.html'
    const paving = path === '/generated/paving.bin'
    const type = paving ? 'application/octet-stream' : types[path.split('.').at(-1)]
    if (
      (!paving && !Object.hasOwn(types, path.split('.').at(-1))) ||
      !/^\/[a-zA-Z0-9_./-]+$/.test(path) ||
      path.includes('..')
    )
      return res.writeHead(404).end()
    const url =
      path === '/vendor/invite.js'
        ? qrLibrary
        : path.startsWith('/vendor/')
          ? new URL(path.slice(8), vendor)
          : new URL('.' + path, root)
    if (url !== qrLibrary && !url.href.startsWith(root.href) && !url.href.startsWith(vendor.href))
      return res.writeHead(404).end()
    try {
      const info = await stat(url)
      if (!info.isFile()) return res.writeHead(404).end()
      // Let a second tab revalidate large HDRs and material maps while
      // keeping live iteration on the same URLs.
      const tag = 'W/"' + info.size.toString(16) + '-' + info.mtimeMs.toString(16) + '"'
      res.setHeader('ETag', tag)
      if (paving) res.setHeader('Content-Encoding', 'gzip')
      if (req.headers['if-none-match'] === tag) return res.writeHead(304).end()
      const file = req.method === 'HEAD' ? undefined : await readFile(url)
      res.writeHead(200, { 'Content-Type': type, 'Content-Length': file?.length ?? info.size }).end(file)
    } catch {
      res.writeHead(404).end()
    }
  })

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1536, perMessageDeflate: false })
  http.on('upgrade', (req, socket, head) => {
    const origin = req.headers.origin
    if (
      req.url !== '/ws' ||
      (origin && origin !== 'http://' + req.headers.host && origin !== 'https://' + req.headers.host) ||
      sockets.clients.size >= SLOTS * 3
    )
      return socket.destroy()
    sockets.handleUpgrade(req, socket, head, (ws) => sockets.emit('connection', ws))
  })

  function remove(peer) {
    dropRider(match.byId.get(peer.id), cars, match.byId)
    match.disconnect(peer.id)
    peers.delete(peer.token)
  }

  function notice(ws, message) {
    if (message) ws.send(JSON.stringify({ type: 'notice', message }))
  }
  function join(ws, msg) {
    let peer = peers.get(msg.token)
    if (peer && !peer.ws && peer.expire <= now()) {
      remove(peer)
      peer = null
    }
    if (peer?.ws) {
      // Duplicating a tab also copies sessionStorage. A fresh tab always
      // gets its own slot, while a retry waits for a live link to drain.
      if (!msg.reclaim) peer = null
      else if (performance.now() - peer.lastMessage < 2600) {
        ws.close(4002, 'session online')
        return
      } else {
        const old = peer.ws
        peer.ws = null
        old.terminate()
        match.clearInput(peer.id)
      }
    }
    const resumed = !!peer
    if (!peer) {
      const name =
        typeof msg.name === 'string'
          ? Array.from(msg.name.replace(/[^\p{L}\p{N}_·-]/gu, ''))
              .slice(0, 12)
              .join('')
          : ''
      const id = randomUUID().slice(0, 12)
      const p = match.join({ id, name: name || '游客' + id.slice(0, 4), character: msg.character })
      if (!p) {
        ws.close(4001, 'full')
        return
      }
      const token = randomBytes(18).toString('hex')
      peer = { id, token }
      peers.set(token, peer)
    }
    const player = match.byId.get(peer.id)
    // A reloaded lobby may reuse its saved token during the grace period.
    // Only a fresh selection can change the outfit, never a link retry.
    if (resumed && msg.reclaim === false && characterById(msg.character)) player.character = msg.character
    player.away = false
    peer.ws = ws
    peer.lastMessage = performance.now()
    peer.cooldowns = new Map()
    peer.encoder =
      msg.v === 2
        ? new SnapshotEncoder({ slot: player.index, capacity: SLOTS, frame: Math.floor(frame / 2) })
        : null
    peer.items = null
    peer.lastEvent = match.eventNumber
    ws.send(
      JSON.stringify({
        type: 'welcome',
        id: peer.id,
        token: peer.token,
        seq: player.seq,
        v: peer.encoder ? 2 : 1,
        resumed,
      }),
    )
    if (!resumed && (msg.squad || msg.createSquad)) {
      notice(ws, match.squads.change(player, msg.squad ? 'join' : 'create', msg.squad))
    }
    return peer
  }

  // Inputs and pongs have their own cadence; optional social actions cannot
  // crowd out the movement stream or continuously request large keyframes.
  const cooldowns = new Map([
    ['squad', 700],
    ['pingMark', 350],
    ['support', 350],
    ['course', 220],
    ['resync', 700],
    ['boarding', 350],
  ])
  function action(peer, msg) {
    if (!cooldowns.has(msg.type)) return
    if (peer.cooldowns.get(msg.type) > peer.lastMessage) {
      if (msg.type !== 'resync') return '操作太快，请稍后重试'
      return
    }
    peer.cooldowns.set(msg.type, peer.lastMessage + cooldowns.get(msg.type))
    const p = match.byId.get(peer.id)
    if (msg.type === 'squad') return match.squads.change(p, msg.command, msg.code)
    if (msg.type === 'pingMark') return match.squads.ping(p, msg.x, msg.z)
    if (msg.type === 'support') return match.squads.support(p)
    if (msg.type === 'boarding') return match.squads.boarding(p)
    if (msg.type === 'course') return match.activities.select(p, msg.id)
    if (msg.type === 'resync') peer.encoder?.reset()
  }
  sockets.on('connection', (ws) => {
    ws.isAlive = true
    ws.on('pong', () => {
      ws.isAlive = true
    })
    ws.on('error', () => ws.terminate())
    let peer
    const timer = setTimeout(() => ws.close(4000, 'join timeout'), 8000)
    let since = performance.now(),
      count = 0
    ws.on('message', (data, binary) => {
      if (binary || ws.readyState !== WebSocket.OPEN) return
      const at = performance.now()
      if (at - since > 1000) {
        count = 0
        since = at
      }
      if (++count > 120) return ws.close(4000, 'rate limit')
      let msg
      try {
        msg = JSON.parse(data)
      } catch {
        return ws.close(4000, 'invalid JSON')
      }
      if (!msg || typeof msg !== 'object') return
      if (!peer) {
        if (msg.type !== 'join') return
        clearTimeout(timer)
        peer = join(ws, msg)
        return
      }
      if (peer.ws !== ws) return
      peer.lastMessage = at
      if (msg.type === 'input') return match.input(peer.id, msg)
      if (msg.type === 'leave') {
        remove(peer)
        peer = null
        return ws.close()
      }
      if (msg.type === 'ping' && Number.isFinite(msg.sent)) {
        return ws.send(JSON.stringify({ type: 'pong', sent: msg.sent }))
      }
      notice(ws, action(peer, msg))
    })
    ws.on('close', () => {
      clearTimeout(timer)
      if (peer?.ws !== ws) return
      match.clearInput(peer.id)
      match.byId.get(peer.id).away = true
      peer.ws = null
      peer.expire = now() + grace
    })
  })

  // Each socket has an independent event cursor and baseline. A skipped
  // write must not move either, including when peers have different teams.
  function broadcast() {
    const state = match.snapshot()
    state.type = 'state'
    state.drops = deliveries.drops
    state.dropPhase = deliveries.phase
    Object.assign(state, status())
    state.cars = cars.map((c) => ({
      ...c,
      x: roundWorld(c.x),
      z: roundWorld(c.z),
      yaw: +c.yaw.toFixed(4),
      speed: +c.speed.toFixed(2),
    }))
    const itemKey = state.items.map((i) => i.id).join(',')
    for (const peer of peers.values()) {
      const ws = peer.ws
      if (!ws || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount > (peer.encoder ? 32 : 96) * 1024)
        continue
      const player = match.byId.get(peer.id)
      const events = state.events.filter(
        (e) => e.n > peer.lastEvent && (!e.squad || e.squad === player.squad),
      )
      const packet = { ...state, ...match.squads.view(player), ...match.activities.view(player), events }
      if (!peer.encoder && peer.items === itemKey) delete packet.items
      ws.send(JSON.stringify(peer.encoder ? peer.encoder.encode(packet) : packet))
      peer.items = itemKey
      peer.lastEvent = match.eventNumber
    }
  }
  let previous = performance.now(),
    acc = 0,
    frame = 0
  const loop = setInterval(() => {
    const current = performance.now()
    acc += Math.min(0.2, (current - previous) / 1000)
    previous = current
    const bucket = Math.floor(now() / HALF_HOUR)
    if (bucket !== period) {
      period = bucket
      match.resetScores()
    }
    for (const peer of peers.values()) if (!peer.ws && peer.expire <= now()) remove(peer)
    if (!peers.size) {
      acc = 0
      return
    }
    while (acc >= DT) {
      match.tick(DT)
      deliveries.step(match, now())
      acc -= DT
      if (++frame % 2 === 0) broadcast()
    }
  }, 1000 / 60)
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!ws.isAlive) {
        ws.terminate()
        continue
      }
      ws.isAlive = false
      ws.ping()
    }
  }, 10000)
  function close() {
    clearInterval(loop)
    clearInterval(heartbeat)
    for (const ws of sockets.clients) ws.terminate()
    sockets.close()
    return new Promise((resolve) => http.close(resolve))
  }
  return { http, match, cars, deliveries, close }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { http, close } = createWorldServer()
  // As PID 1 in the container, handle the termination signal sent by Kubernetes.
  process.once('SIGTERM', close)
  const port = Number(process.env.PORT || 4173)
  const host = process.env.HOST || '0.0.0.0'
  http.listen(port, host, () => {
    console.log('练秋湖 · 精英   http://localhost:' + http.address().port)
    if (host === '0.0.0.0')
      for (const addr of lanAddresses(http.address().port)) console.log('局域网   ' + addr)
  })
}

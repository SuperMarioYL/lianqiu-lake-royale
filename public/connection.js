import { SnapshotDecoder } from './snapshot-codec.js'

const sessionKey = 'lake.session'
const queueLimit = 8192
const warningDelay = 800
const joinTimeout = 5000
const stateTimeout = 3250
const probeInterval = 1250
const replyTimeout = 5000

// A connection survives blocked storage. Its in-memory token still lets the
// same tab reclaim an avatar after a transport interruption.
export class Connection {
  constructor(name, { state, disconnected, failed, warning, squad, createSquad = false, character }) {
    this.join = { type: 'join', v: 2, name, character, squad: squad || undefined, createSquad }
    this.receive = state
    this.disconnected = disconnected
    this.failed = failed
    this.warning = warning
    try {
      this.token = sessionStorage.getItem(sessionKey)
    } catch {}
    this.seq = 0
    this.retries = 0
    this.ready = this.closed = false
    this.open()
  }

  get stale() {
    const now = performance.now()
    return (
      !this.closed &&
      (this.retries > 0 ||
        now - this.lastFrame > warningDelay ||
        now - this.probe > warningDelay ||
        now - this.blocked > warningDelay)
    )
  }

  open() {
    if (this.closed) return
    this.decoder = new SnapshotDecoder()
    this.items = undefined
    this.welcomed = false
    this.lastFrame = performance.now()
    this.nextProbe = this.nextSync = 0
    this.probe = this.blocked = Infinity
    this.rtt = this.previousSample = this.ping = null
    this.variation = this.jitter = 0
    let ws
    try {
      ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws')
    } catch {
      return this.retry()
    }
    this.socket = ws
    ws.onopen = () => {
      if (this.socket === ws) this.write({ ...this.join, token: this.token, reclaim: this.id != null })
    }
    ws.onmessage = ({ data }) => {
      if (this.socket === ws) this.consume(data)
    }
    ws.onerror = () => {
      // If the browser has already started closing, wait for its close
      // code to distinguish a full world from a transport interruption.
      if (this.socket === ws && ws.readyState < 2) this.retry()
    }
    ws.onclose = ({ code }) => {
      if (this.socket === ws) this.retry(code)
    }
    this.monitor = setInterval(() => {
      if (this.socket === ws) this.checkLink(ws)
    }, 250)
  }

  checkLink(ws) {
    const now = performance.now()
    if (ws.bufferedAmount > queueLimit) this.blocked = Math.min(this.blocked, now)
    else this.blocked = Infinity
    // Pongs cannot mask a stalled simulation. Conversely, a steady stream
    // of snapshots says nothing about the path carrying our inputs.
    if (
      now - this.lastFrame >= (this.ready ? stateTimeout : joinTimeout) ||
      now - this.probe >= replyTimeout ||
      now - this.blocked >= stateTimeout
    )
      return this.retry()
    if (
      this.ready &&
      now >= this.nextProbe &&
      this.probe === Infinity &&
      this.write({ type: 'ping', sent: now })
    ) {
      this.probe = now
      this.nextProbe = now + probeInterval
    }
  }

  consume(data) {
    let msg
    try {
      msg = JSON.parse(data)
    } catch {
      return this.retry()
    }
    if (msg?.type === 'welcome' && !this.welcomed) {
      if (!msg.id || !msg.token || !Number.isSafeInteger(msg.seq)) return this.retry()
      this.welcomed = true
      this.resumed = msg.resumed ?? this.id === msg.id
      this.seq = Math.max(this.id === msg.id ? this.seq : 0, msg.seq + 1)
      this.id = msg.id
      this.token = msg.token
      try {
        sessionStorage.setItem(sessionKey, this.token)
      } catch {}
    } else if (msg?.type === 'state' && this.welcomed) {
      this.frame(msg)
    } else if (msg?.type === 'pong' && msg.sent === this.probe) {
      const sample = Math.max(0, performance.now() - this.probe)
      this.probe = Infinity
      this.rtt = this.rtt == null ? sample : this.rtt + (sample - this.rtt) * 0.25
      if (this.previousSample != null)
        this.variation += (Math.abs(sample - this.previousSample) - this.variation) * 0.25
      this.previousSample = sample
      this.ping = Math.round(this.rtt)
      this.jitter = Math.round(this.variation)
    } else if (msg?.type === 'notice' && typeof msg.message === 'string') this.warning?.(msg.message)
  }

  frame(message) {
    const now = performance.now()
    const v2 = message.v === 2
    const packet = v2 ? this.decoder.decode(message) : message
    // Legacy servers omit the item list when unchanged. A new connection
    // always needs an initial list, even when resuming the same avatar.
    if (!v2 && packet.items === undefined) packet.items = this.items
    if (
      !packet ||
      !Number.isFinite(packet.time) ||
      !Array.isArray(packet.items) ||
      !Array.isArray(packet.cars) ||
      !Array.isArray(packet.events) ||
      !Array.isArray(packet.players) ||
      !packet.players.some((p) => p?.id === this.id)
    ) {
      if (v2 && now >= this.nextSync && this.write({ type: 'resync' })) this.nextSync = now + 1000
      return
    }
    if (!v2) this.items = packet.items
    this.lastFrame = now
    this.ready = true
    this.retries = 0
    this.receive(packet, this.id)
  }

  write(message) {
    const ws = this.socket
    if (ws?.readyState !== 1 || ws.bufferedAmount > queueLimit) return false
    try {
      ws.send(JSON.stringify(message))
      return true
    } catch {
      this.retry()
      return false
    }
  }

  action(message) {
    return this.ready && this.write(message)
  }

  // The caller consumes one-shot controls only after a successful write.
  send(input) {
    if (!this.action({ ...input, type: 'input', seq: this.seq })) return null
    return this.seq++
  }

  stopSocket(leave) {
    const ws = this.socket
    this.socket = null
    this.ready = false
    clearInterval(this.monitor)
    if (!ws) return
    try {
      if (leave && ws.readyState === 1) ws.send('{"type":"leave"}')
    } catch {}
    if (ws.readyState < 2) ws.close()
  }

  retry(code) {
    this.stopSocket(false)
    const now = performance.now()
    if (!this.retries) this.retryStart = now
    // Keep the old token while an earlier socket is still draining. Cover
    // the server's heartbeat window, even if all dials close immediately.
    if (code === 4001 || now - this.retryStart >= 22000 || this.retries >= 12) {
      this.close()
      this.failed(
        code === 4001
          ? '园区已满，请稍后再进入'
          : code === 4002
            ? '原连接仍在线，请检查其他窗口'
            : '无法连接世界，请检查网络后重试',
      )
      return
    }
    const delay = Math.min(2400, 250 * 2 ** this.retries) + Math.random() * 120
    this.retryTimer = setTimeout(() => this.open(), delay)
    if (++this.retries === 1) this.disconnected()
  }

  close() {
    if (this.closed) return
    this.closed = true
    clearTimeout(this.retryTimer)
    this.stopSocket(true)
    try {
      if (sessionStorage.getItem(sessionKey) === this.token) sessionStorage.removeItem(sessionKey)
    } catch {}
  }
}

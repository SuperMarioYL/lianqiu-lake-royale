// Multiple copies of the same world can otherwise saturate the local GPU
// while a newcomer compiles shaders and bakes reflections. This channel
// carries only a per-page nonce and a boolean, never a player identity.
const quietTime = 900
const expiry = 14000

export class StartupBudget {
  constructor() {
    this.until = new Map()
    this.id = Math.random().toString(36)
    this.lastInput = -Infinity
    try {
      this.channel = new BroadcastChannel('lianqiu.graphics')
    } catch {
      return
    }
    this.channel.onmessage = ({ data }) => {
      if (typeof data?.id !== 'string' || data.id === this.id) return
      if (data.loading === true) this.until.set(data.id, performance.now() + expiry)
      else this.until.delete(data.id)
    }
    const active = () => {
      this.lastInput = performance.now()
    }
    for (const event of ['keydown', 'pointerdown', 'pointermove', 'wheel']) {
      window.addEventListener(event, active, { passive: true })
    }
    window.addEventListener('pagehide', () => this.ready())
  }

  start() {
    if (!this.channel || this.loading) return
    this.loading = true
    this.channel.postMessage({ id: this.id, loading: true })
  }

  ready() {
    if (!this.loading) return
    this.loading = false
    this.channel.postMessage({ id: this.id, loading: false })
  }

  // A closed or crashed tab cannot hold another window at the idle rate.
  yielding(now, interacting) {
    if (!this.until.size) return false
    for (const [id, deadline] of this.until) if (now >= deadline) this.until.delete(id)
    return this.until.size > 0 && !this.loading && now - this.lastInput > quietTime && !interacting
  }
}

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

// Only one build may own the canvas. A cancelled request stops publishing
// immediately, even if e.g. a shader compilation still has to drain.
export class SceneSlot {
  pending = Promise.resolve()

  load(build) {
    this.cancel()
    const controller = new AbortController()
    this.controller = controller
    const { signal } = controller
    const task = this.pending.then(async () => {
      signal.throwIfAborted()
      const scene = await build(signal)
      if (signal.aborted) {
        scene.dispose()
        signal.throwIfAborted()
      }
      return scene
    })
    const done = () => {
      if (this.controller === controller) this.controller = null
    }
    this.pending = task.then(done, done)
    return task
  }

  cancel() {
    this.controller?.abort()
  }
}

// Yield a browser task, not just a microtask. Short batches may run together.
export function buildBudget(signal) {
  let deadline = performance.now() + 12
  return async function checkpoint(force = false) {
    signal.throwIfAborted()
    if (!force && performance.now() < deadline) return
    if (globalThis.scheduler?.yield) await scheduler.yield()
    else await new Promise((resolve) => setTimeout(resolve, 0))
    signal.throwIfAborted()
    deadline = performance.now() + 12
  }
}

// Resources outlive an individual match. Only the owning renderer and its
// private targets belong here, never avatar attributes shared with the lobby.
export class SceneResources {
  entries = []
  disposed = false

  own = (resource) => {
    if (this.disposed) resource.dispose()
    else this.entries.push(resource)
    return resource
  }

  dispose = () => {
    if (this.disposed) return
    this.disposed = true
    for (const resource of this.entries.reverse()) resource.dispose()
    this.entries.length = 0
  }
}

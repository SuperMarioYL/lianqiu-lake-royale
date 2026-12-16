const bindings = {
  KeyW: 'forward',
  KeyS: 'back',
  KeyA: 'left',
  KeyD: 'right',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  Space: 'jump',
  KeyF: 'interact',
  KeyR: 'recharge',
  KeyQ: 'heal',
  KeyC: 'dash',
  Enter: 'fire',
  NumpadEnter: 'fire',
  ArrowLeft: 'lookLeft',
  ArrowRight: 'lookRight',
  ArrowUp: 'lookUp',
  ArrowDown: 'lookDown',
}
const panelKeys = { Tab: 'scores', KeyM: 'atlas', KeyP: 'invite', KeyT: 'challenges', KeyL: 'supplies' }
const edgeActions = new Set(['dash', 'jump', 'recharge', 'heal', 'interact'])
const clamp = (value) => Math.max(-1, Math.min(1, value))
const inGame = () => document.body.classList.contains('ingame')

export class Controls {
  constructor(canvas, { onMenu, onPanel, onView, onMeet, onSupport, onBoarding }) {
    this.canvas = canvas
    this.onBoarding = onBoarding
    this.onMeet = onMeet
    this.onSupport = onSupport
    this.onMenu = onMenu
    this.onPanel = onPanel
    this.onView = onView
    this.yaw = this.pitch = 0
    this.sensitivity = 1
    this.driving = false
    this.flight = null
    this.active = false
    this.locked = false
    this.skipEscapeUntil = 0
    this.held = new Map()
    this.pending = new Set()
    this.pointers = new Map()
    this.stick = document.getElementById('stick')
    this.thumb = this.stick.querySelector('i')
    this.strafe = this.forward = 0

    window.addEventListener('keydown', (e) => this.keyDown(e))
    window.addEventListener('keyup', (e) => this.held.delete(e.code))
    window.addEventListener('blur', () => this.clear())
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.clear()
    })
    document.addEventListener('pointerlockchange', () => this.lockChanged())

    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || (e.button !== 0 && e.button !== 2)) return
      e.preventDefault()
      this.mouseX = e.clientX
      this.mouseY = e.clientY
      this.press('mouse' + e.button, this.flight ? 'look' : e.button === 0 ? 'fire' : 'focus')
      this.lock()
    })
    window.addEventListener('mouseup', (e) => this.held.delete('mouse' + e.button))
    window.addEventListener('mousemove', (e) => {
      if (this.locked) this.turn(e.movementX, e.movementY, 0.0025)
      else if (this.held.has('mouse0') || this.held.has('mouse2')) {
        this.turn(e.clientX - this.mouseX, e.clientY - this.mouseY, 0.0025)
        this.mouseX = e.clientX
        this.mouseY = e.clientY
      }
    })

    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') this.pointerDown(e, canvas, 'look')
    })
    document.getElementById('touch').addEventListener('pointerdown', (e) => {
      const target = e.target.closest('#stick,[data-key]')
      if (target) this.pointerDown(e, target, target.dataset.key || 'stick')
    })
    window.addEventListener('pointermove', (e) => this.pointerMove(e))
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      window.addEventListener(type, (e) => this.releasePointer(e.pointerId))
    }
  }

  get interacting() {
    return this.held.size > 0 || this.pointers.size > 0
  }

  get enabled() {
    return this.active
  }
  set enabled(value) {
    this.active = !!value
    if (!this.active) {
      this.clear()
      this.locked = false
      if (document.pointerLockElement === this.canvas) document.exitPointerLock()
    }
  }

  clear() {
    for (const id of this.pointers.keys()) this.releasePointer(id)
    this.held.clear()
    this.pending.clear()
  }

  lock() {
    if (!this.enabled || document.pointerLockElement || matchMedia('(pointer: coarse)').matches) return
    // Sandboxed frames and some browsers disallow locking. Drag and arrow keys remain active.
    try {
      this.canvas.requestPointerLock?.()?.catch(() => {})
    } catch {}
  }

  lockChanged() {
    const wasLocked = this.locked
    this.locked = document.pointerLockElement === this.canvas
    if (this.locked && !this.enabled) document.exitPointerLock()
    if (!this.locked && wasLocked && this.enabled && inGame()) {
      // Escape can release the native lock without delivering a key event,
      // or deliver both notifications for the same gesture.
      this.skipEscapeUntil = performance.now() + 150
      this.onMenu()
    }
  }

  keyDown(e) {
    if (!inGame() || e.metaKey || e.altKey || e.ctrlKey || e.isComposing) return
    const code = e.code
    if (code === 'Escape') {
      if (!e.repeat && performance.now() >= this.skipEscapeUntil) this.onMenu()
      return
    }
    if (e.target.matches?.('input,textarea,select,[contenteditable]')) return
    if (Object.hasOwn(panelKeys, code)) {
      const panel = panelKeys[code]
      if (!this.enabled && document.getElementById(panel).hidden) return
      e.preventDefault()
      if (!e.repeat) this.onPanel(panel)
      return
    }
    if (!this.enabled) return
    if (code === 'KeyB' && this.flight === 'plane') {
      e.preventDefault()
      if (!e.repeat) this.onBoarding?.()
      return
    }
    if (code === 'KeyE' || code === 'KeyG') {
      e.preventDefault()
      if (!e.repeat) (code === 'KeyE' ? this.onSupport : this.onMeet)?.()
      return
    }
    if (!(code in bindings || code === 'KeyV')) return
    e.preventDefault()
    if (e.repeat) return
    if (code === 'KeyV') this.onView()
    else this.press(code, bindings[code])
  }

  press(source, action) {
    this.held.set(source, action)
    // A full press and release may fit between two network updates.
    if (edgeActions.has(action) || action === 'fire') this.pending.add(action)
  }

  dashAction() {
    if (this.enabled && !this.flight && !this.driving) {
      this.pending.add('dash')
      this.canvas.focus()
    }
  }

  airAction() {
    if (!this.enabled || (this.flight !== 'plane' && this.flight !== 'dive')) return
    this.pending.add('jump')
    this.canvas.focus()
  }

  setFlight(stage) {
    if (this.flight === stage) return
    this.flight = stage
    // Pressing to look around in the air must not carry an action
    // through to the next stage or trigger a pulse on touchdown.
    this.pending.clear()
    for (const [source, action] of this.held) {
      if (action === 'fire' || action === 'focus') this.held.delete(source)
    }
  }

  turn(dx, dy, scale) {
    if (!this.enabled || this.driving) return
    const gain = scale * this.sensitivity * (this.down('focus') && !this.flight ? 0.55 : 1)
    this.yaw += dx * gain
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - dy * gain))
  }

  pointerDown(e, target, action) {
    if (!this.enabled || (action === 'stick' && this.stickId != null)) return
    e.preventDefault()
    if (action === 'view') return this.onView()
    const id = e.pointerId
    target.setPointerCapture(id)
    this.pointers.set(id, { target, action, x: e.clientX, y: e.clientY })
    if (action === 'stick') {
      this.stickId = id
      this.pointerMove(e)
    } else if (action !== 'look') {
      target.classList.add('pressed')
      this.press(id, action)
    }
  }

  pointerMove(e) {
    const p = this.pointers.get(e.pointerId)
    if (!p) return
    if (p.action === 'stick') {
      const rect = this.stick.getBoundingClientRect()
      const radius = Math.max(1, rect.width * 0.37)
      const dx = e.clientX - rect.left - rect.width / 2
      const dy = e.clientY - rect.top - rect.height / 2
      const length = Math.hypot(dx, dy)
      const range = Math.max(radius, length)
      const scale = length < radius * 0.1 ? 0 : 1 / range
      this.strafe = dx * scale
      this.forward = -dy * scale
      this.thumb.style.translate = radius * this.strafe + 'px ' + -radius * this.forward + 'px'
    } else if (p.action === 'look' || p.action === 'fire') {
      this.turn(e.clientX - p.x, e.clientY - p.y, 3.5 / Math.max(480, innerWidth))
      p.x = e.clientX
      p.y = e.clientY
    }
  }

  releasePointer(id) {
    const p = this.pointers.get(id)
    if (!p) return
    this.pointers.delete(id)
    this.held.delete(id)
    if (p.target.hasPointerCapture(id)) p.target.releasePointerCapture(id)
    if (p.action === 'stick') {
      this.stickId = null
      this.strafe = this.forward = 0
      this.thumb.style.translate = ''
    } else if (p.action !== 'look') {
      for (const other of this.pointers.values()) if (other.target === p.target) return
      p.target.classList.remove('pressed')
    }
  }

  down(action) {
    for (const current of this.held.values()) if (current === action) return true
    return false
  }

  update(dt) {
    const dx = this.down('lookRight') - this.down('lookLeft')
    const dy = this.down('lookDown') - this.down('lookUp')
    if (dx || dy) this.turn(dx, dy, 2.3 * dt)
  }

  read(consume = false) {
    const foot = !this.driving && !this.flight
    const input = {
      forward: clamp(this.forward + this.down('forward') - this.down('back')),
      strafe: clamp(this.strafe + this.down('right') - this.down('left')),
      yaw: this.yaw,
      pitch: this.pitch,
      sprint: this.down('sprint') || this.forward > 0.84,
      dash: foot && this.pending.has('dash'),
      jump: !this.driving && this.pending.has('jump'),
      fire: foot && (this.down('fire') || this.pending.has('fire')),
      focus: foot && this.down('focus'),
      recharge: foot && this.pending.has('recharge'),
      heal: foot && this.pending.has('heal'),
      interact: this.pending.has('interact'),
    }
    if (consume) this.pending.clear()
    return input
  }
}

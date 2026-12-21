import { stats } from './performance.js'
import * as T from 'three'
import { characters } from './characters.js'
import { createRig } from './runner-rig.js'

const front = Math.PI - 0.28
const walkingView = Math.PI / 2 + 0.28

// A low display plinth keeps the feet grounded when a portrait crop puts
// the shoreline below the character.
function podium() {
  const base = new T.Group()
  const rim = new T.Mesh(
    new T.CylinderGeometry(0.64, 0.68, 0.052, 80),
    new T.MeshStandardMaterial({ color: 0x213c53 }),
  )
  rim.position.y = -0.027
  rim.receiveShadow = true
  base.add(rim)
  for (const [radius, color, width] of [
    [0.651, 0xffc449, 0.008],
    [0.554, 0x64839a, 0.004],
  ]) {
    const stripe = new T.Mesh(new T.TorusGeometry(radius, width, 6, 88), new T.MeshBasicMaterial({ color }))
    stripe.rotation.x = Math.PI / 2
    stripe.position.y = radius > 0.64 ? -0.012 : 0
    base.add(stripe)
  }
  return base
}

// Use a single small stage for all portraits and the interactive model. It
// doesn't need the world, its textures, or a connection to the server.
function createStage(canvas, portraits) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) return null
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(18, 1, 0.1, 12)
  const rig = createRig(0, { coat: 0xfff7e6, trim: 0xffb33a }, new T.Group())
  rig.suit.castShadow = true
  const key = new T.DirectionalLight(0xfff5e4, 2.05)
  key.position.set(-4.5, 5.5, 3.5)
  key.target.position.y = 1
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -1.25, right: 1.25, top: 1.25, bottom: -1.25, near: 3, far: 11 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.normalBias = 0.005
  key.shadow.bias = -0.0003
  key.shadow.radius = 3
  const rim = new T.DirectionalLight(0xffe5b3, 4.4)
  rim.position.set(2.5, 3, -4.3)
  const fill = new T.DirectionalLight(0xd5efff, 0.84)
  fill.position.set(2.5, 1.4, 3.6)
  scene.add(rig.root, key, key.target, rim, fill, new T.HemisphereLight(0xe5f1ff, 0xc4b2aa, 1.36))
  renderer.toneMapping = T.NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  function render(character, angle, time, dt = 0, speed = null) {
    rig.update(dt, speed ?? 0, 0, false, 0, time, { character, mode: speed === null ? 'lobby' : 'walk' })
    rig.root.rotation.y = angle
    renderer.render(scene, camera)
  }
  const stand = podium()
  scene.add(stand)
  // Render at most one icon per idle frame with the existing WebGL context.
  // Restore the live pose before presenting the canvas to the browser.
  const pending = Array.from(portraits)
  function draw(id, angle, time, dt, speed, idle) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const scale = Math.min(Math.max(1.25, devicePixelRatio), 2, 1500 / h)
    const width = Math.round(w * scale),
      height = Math.round(h * scale)
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false)
    if (idle && pending.length) {
      const [key, portrait] = pending.shift()
      if (width < 192 || height < 192) renderer.setSize(192, 192, false)
      renderer.setViewport(0, canvas.height - 192, 192, 192)
      stand.visible = false
      camera.aspect = 1
      camera.position.set(0, 1.65, 2.37)
      camera.fov = key === 'dragon' ? 26 : key === 'frog' ? 19 : 16.5
      camera.lookAt(0, key === 'dragon' ? 1.36 : 1.565, 0)
      camera.updateProjectionMatrix()
      render(key, Math.PI - 0.14, 0)
      portrait.getContext('2d').drawImage(canvas, 0, 0, 192, 192, 0, 0, 192, 192)
      stand.visible = true
      if (width < 192 || height < 192) renderer.setSize(width, height, false)
      else renderer.setViewport(0, 0, width, height)
    }
    camera.position.set(0, 1.34, 4.92)
    camera.lookAt(0, 0.88, 0)
    camera.aspect = w / h
    camera.fov = 26.3 * Math.max(1, 0.62 / camera.aspect)
    camera.updateProjectionMatrix()
    render(id, angle, time, dt, speed)
  }
  function dispose() {
    key.shadow.dispose()
    stand.traverse((part) => {
      if (part.isMesh) {
        part.geometry.dispose()
        part.material.dispose()
      }
    })
    renderer.dispose()
  }
  return { draw, pending, dispose }
}

export function characterPicker(selected, onChange) {
  const turn = document.getElementById('turnCharacter')
  const canvas = document.getElementById('characterView')
  const list = document.getElementById('characters')
  const trial = document.getElementById('previewWalk')
  const portraits = new Map()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let angle = front,
    target = front,
    drag,
    stage
  let last = -Infinity,
    dirty = true
  let walking = false,
    settleUntil = 0
  trial.onclick = () => {
    walking = !walking
    settleUntil = walking ? 0 : performance.now() + 950
    trial.setAttribute('aria-pressed', walking)
    document.getElementById('walkAction').textContent = walking ? '站立' : '试走'
    if (walking) target = walkingView
    dirty = true
  }
  for (const { id, name, color } of characters) {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'radio'
    input.name = 'character'
    input.value = id
    input.checked = id === selected
    input.onchange = () => {
      selected = id
      settleUntil = 0
      target = walking ? walkingView : front
      angle = reduced.matches ? target : target - 0.38
      dirty = true
      onChange(id)
    }
    const portrait = document.createElement('canvas')
    portrait.width = portrait.height = 192
    portrait.setAttribute('aria-hidden', 'true')
    portraits.set(id, portrait)
    const text = document.createElement('span')
    text.textContent = name
    label.style.setProperty('--tint', '#' + color.toString(16).padStart(6, '0'))
    label.append(input, portrait, text)
    list.append(label)
  }

  turn.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return
    turn.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, angle, moved: false }
    target = angle
  }
  turn.onpointermove = (e) => {
    if (!drag || !turn.hasPointerCapture(e.pointerId)) return
    const dx = e.clientX - drag.x
    if (Math.abs(dx) > 4) drag.moved = true
    if (drag.moved) {
      target = angle = drag.angle + dx * 0.015
      dirty = true
    }
  }
  // Browsers release capture before dispatching the click after a drag.
  turn.onpointercancel = () => {
    drag = null
  }
  turn.onclick = (e) => {
    if (e.detail && drag?.moved) return
    target += Math.PI
    dirty = true
  }
  const redraw = () => {
    dirty = true
  }
  const observer = new ResizeObserver(redraw)
  observer.observe(canvas)
  canvas.addEventListener('webglcontextrestored', redraw)
  function dispose() {
    observer.disconnect()
    canvas.removeEventListener('webglcontextrestored', redraw)
    stage?.dispose()
    stage = null
  }
  function draw(time) {
    if (stage === undefined) {
      stage = createStage(canvas, portraits)
      if (!stage) {
        turn.style.visibility = 'hidden'
        trial.hidden = true
        for (const portrait of portraits.values()) portrait.hidden = true
      }
    }
    if (!stage) return
    const icon = !dirty && stage.pending.length > 0 && !(drag && turn.hasPointerCapture(drag.id))
    if (!dirty && !icon && ((!walking && !settleUntil) || time - last < 1000 / 45)) return
    if (settleUntil && time >= settleUntil) {
      settleUntil = 0
      target = front
    }
    const dt = Math.min(0.09, (time - last) / 1000)
    angle = reduced.matches ? target : T.MathUtils.damp(angle, target, 14, dt)
    if (Math.abs(target - angle) < 0.003) angle = target
    stage.draw(
      selected,
      angle,
      reduced.matches && !walking ? 0 : time / 1000,
      dt,
      walking ? 4 : settleUntil ? 0 : null,
      icon,
    )
    if (stats && !stats.marks.character) stats.mark('character')
    last = time
    dirty = angle !== target
  }
  return { draw, dispose }
}

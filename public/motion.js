// Shared by client-side prediction and authoritative simulation. Distances in metres, time in seconds.
import { stepFlight } from './airborne.js'
import { BODY_RADIUS, footCeiling, groundY, move, propHeight } from './world.js'

export const EYE = 1.6
export const RELOAD = 1.6
export const FIRE_INTERVAL = 0.115
export const CAPACITY = 30
export const DASH_DURATION = 0.46
export const DASH_RECOVERY = 5
export function dashWeight(p) {
  return p.dash > 0 && !p.air && p.car == null
    ? Math.max(0, Math.sin((Math.PI * p.dash) / DASH_DURATION)) ** 0.73
    : 0
}
export function clearDash(p) {
  p.dash = 0
  p.dashYaw = 0
}

const GRAVITY = 20
const JUMP_SPEED = 7
const STEP_DOWN = 0.4
const JUMP_BUFFER = 0.12
const JUMP_GRACE = 0.09

function clearJump(p) {
  p.jumpBuffer = 0
  p.jumpGrace = 0
}

// A second jump from a bench can reach props taller than a standing jump.
// Use the same footprint as move(), checking only when above ground.
function footHeight(p, floor) {
  if (p.y <= floor) return floor
  return propHeight(p.x, p.z, p.y, BODY_RADIUS, floor)
}

export function stepPlayer(p, input, phase, time, dt, cars, players) {
  if (phase === 'drop' || p.car != null) {
    clearJump(p)
    if (p.dash) clearDash(p)
    if (phase === 'drop') return stepFlight(p, input, time, dt, cars, players)
    return
  }
  // Long prediction frames must respect the same thin railings as 30 Hz simulation.
  const steps = Math.ceil(dt * 30)
  if (!Number.isFinite(steps) || steps < 1) return
  const step = dt / steps
  if (input.jump) p.jumpBuffer = JUMP_BUFFER
  p.focus = !!input.focus
  p.sprint = !p.focus && !!input.sprint
  const speed = (p.focus ? 3.2 : p.sprint ? 8.4 : 5.4) * (p.boost > 0 ? 1.25 : 1)
  const { forward, strafe, yaw } = input
  if (input.jump && p.dash) clearDash(p)
  if (input.dash && !input.jump && !p.air && p.y >= 0 && !p.focus && !(p.dashReady > time - dt + 1e-7)) {
    p.dash = DASH_DURATION
    p.dashReady = time - dt + DASH_RECOVERY
    p.dashYaw = yaw + (Math.hypot(strafe, forward) > 0.1 ? Math.atan2(strafe, forward) : 0)
  }
  const stride = (speed * step) / Math.max(1, Math.hypot(forward, strafe))
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw)
  const dx = (forward * sin + strafe * cos) * stride
  const dz = (strafe * sin - forward * cos) * stride
  for (let i = 0; i < steps; i++) {
    const slow = p.y < 0 ? 0.58 : 1
    if (p.dash > 0) {
      // Integrate a short decelerating stride, then any remainder of the
      // regular step. All movement still goes through the original collision.
      const active = Math.min(step, p.dash)
      const run = active * (8 + (9 * (p.dash - active * 0.5)) / DASH_DURATION)
      const rest = 1 - active / step
      walk(p, run * Math.sin(p.dashYaw) + dx * rest, -run * Math.cos(p.dashYaw) + dz * rest, step)
      p.dash -= active
      if (p.air || p.y < 0 || p.dash < 1e-8) clearDash(p)
    } else walk(p, dx * slow, dz * slow, step)
  }
}

function walk(p, dx, dz, dt) {
  const before = groundY(p.x, p.z, p.y)
  move(p, dx, dz)
  const surface = groundY(p.x, p.z, p.y)
  let jump = p.jumpBuffer > 0 && (!p.air || p.jumpGrace > 0)
  // A grounded player follows the continuous arch in both directions.
  // A jump, stepping off a prop, or falling into the lake still uses gravity.
  if (!p.air && !jump && p.y - before < STEP_DOWN && surface >= before - STEP_DOWN) {
    p.y = surface
    p.vy = 0
    clearJump(p)
    return
  }
  const floor = footHeight(p, surface)
  // Resolve an early press at the exact touchdown time. Only the remainder
  // of this substep belongs to the new jump, even at low render rates.
  if (!jump && p.jumpBuffer > 0 && floor >= 0 && p.vy <= 0) {
    const impact = Math.sqrt(p.vy ** 2 + 2 * GRAVITY * Math.max(0, p.y - floor))
    const delay = (impact + p.vy) / GRAVITY
    if (delay <= Math.min(dt, p.jumpBuffer) + 1e-9) {
      dt = Math.max(0, dt - delay)
      p.y = floor
      jump = true
    }
  }
  if (jump) {
    clearJump(p)
    p.vy = JUMP_SPEED
  } else if (!p.air) {
    // Only walking off a support grants grace. A jump already spent it.
    p.jumpGrace = JUMP_GRACE
  }
  const ceiling = p.vy > 0 ? footCeiling(p.x, p.z, p.y) : Infinity
  // Integrate constant gravity exactly so a 30 Hz jump clears the same rail
  // segments as the 60 Hz prediction, even on the steep part of the arch.
  p.y += (p.vy - 0.5 * GRAVITY * dt) * dt
  p.vy -= GRAVITY * dt
  if (p.y > ceiling) {
    p.y = ceiling
    p.vy = 0
  }
  p.air = p.y > floor || (p.y === floor && jump && p.vy > 0)
  if (!p.air) {
    p.y = floor
    p.vy = 0
  }
  if (!p.air || floor < 0) clearJump(p)
  else {
    p.jumpGrace = Math.max(0, (p.jumpGrace ?? 0) - dt)
    p.jumpBuffer = Math.max(0, (p.jumpBuffer ?? 0) - dt)
  }
}

import * as T from 'three'
import { footrest, handleGrip, rake, saddle, steeringAngle } from './motorcycle-fit.js'
import { suitFinish } from './runner-finish.js'
import { characterById } from './characters.js'
import { limb, joints, suitGeometry, wearSuit, upperLeg, upperArm } from './runner-suit.js'

const { clamp, lerp, smoothstep, damp } = T.MathUtils
const { sqrt, sin, cos, PI } = Math
const lowerLeg = 0.43,
  ankleHeight = 0.083
const lowerArm = 0.275
const X = new T.Vector3(1, 0, 0)
const Y = new T.Vector3(0, 1, 0)
const Z = new T.Vector3(0, 0, 1)
const basis = new T.Matrix4()
const axis = new T.Vector3(),
  outward = new T.Vector3()
const right = new T.Vector3(),
  up = new T.Vector3(),
  back = new T.Vector3()
const a = new T.Vector3(),
  b = new T.Vector3(),
  q = new T.Quaternion(),
  r = new T.Quaternion()
const pole = new T.Vector3(),
  roll = new T.Vector3(),
  standby = new T.Euler()

export function strideRate(pace) {
  return 1.26 + 1.22 * pace
}

// Each link is placed directly in the runner's frame. Skinning still uses
// a single batch, without introducing an inverse transform per elbow or knee.
function aim(segment, end, reference) {
  up.subVectors(segment.position, end).normalize()
  right.copy(reference).addScaledVector(up, -reference.dot(up))
  if (right.lengthSq() < 1e-6) right.crossVectors(up, Z)
  right.normalize()
  back.crossVectors(right, up)
  segment.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, back))
}

// Intersect spheres around the two endpoints. The pole selects which
// direction the joint bends, including when the athlete raises both hands.
function bend(first, second, end, len1, len2, reference) {
  const start = first.position
  axis.subVectors(end, start)
  const distance = clamp(axis.length(), Math.abs(len1 - len2) + 0.0001, len1 + len2 - 0.0001)
  axis.normalize()
  outward.copy(pole).addScaledVector(axis, -axis.dot(pole))
  if (outward.lengthSq() < 1e-6) outward.crossVectors(axis, reference)
  outward.normalize()
  const along = (distance * distance + len1 * len1 - len2 * len2) / (2 * distance)
  const lift = sqrt(Math.max(0, len1 * len1 - along * along))
  second.position.copy(start).addScaledVector(axis, along).addScaledVector(outward, lift)
  aim(first, second.position, reference)
  aim(second, end, reference)
}

function fingers(part, extension) {
  const { palm, knuckles, tips } = part
  knuckles.position.set(0, 0.042, -0.007).applyQuaternion(palm.quaternion).add(palm.position)
  knuckles.quaternion.copy(palm.quaternion).multiply(q.setFromAxisAngle(X, 0.78 * extension))
  tips.position.set(0, -0.028, -0.034).applyQuaternion(knuckles.quaternion).add(knuckles.position)
  tips.quaternion.copy(palm.quaternion).multiply(q.setFromAxisAngle(X, 1.91 * extension))
}

// In the clay hands the digits continue down the length of the palm,
// whereas the rider's padded gloves have a folded knuckle at rest.
function bareFingers({ palm, knuckles, tips }, curl) {
  knuckles.position.set(0, 0, -0.026).applyQuaternion(palm.quaternion).add(palm.position)
  knuckles.quaternion.copy(palm.quaternion).multiply(q.setFromAxisAngle(X, -0.17 - 0.84 * curl))
  tips.position.set(0, 0, -0.04).applyQuaternion(knuckles.quaternion).add(knuckles.position)
  tips.quaternion.copy(knuckles.quaternion).multiply(q.setFromAxisAngle(X, -0.3 - 1.05 * curl))
}

// Only the front panel of the torso is weighted to this bone. Solve an
// underdamped spring analytically for the current footfall target, so an
// occasional long frame does not inject energy or snap the belly to rest.
function bellyMotion({ chest, belly }) {
  let offset = 0,
    velocity = 0
  return (dt, amplitude, step, walk, dash, reset) => {
    if (reset || !amplitude || dt > 0.15) offset = velocity = 0
    if (amplitude && !reset && dt > 0 && dt <= 0.15) {
      const stride = walk.run * (1 - walk.jump) * (1 - dash)
      // Two footfalls per cycle. Weight continues down as the planted
      // leg starts to straighten, then rebounds when both feet are still.
      const target = -amplitude * (0.63 * Math.cos(4 * PI * step) * stride + 0.85 * walk.landing)
      const omega = 17 + 15 * walk.pace
      const decay = 0.31 * omega
      const freq = sqrt(omega * omega - decay * decay)
      const x = offset - target
      const c = cos(freq * dt),
        s = sin(freq * dt) / freq,
        fade = Math.exp(-decay * dt)
      offset = target + fade * (x * c + (velocity + decay * x) * s)
      velocity = fade * (velocity * c - (decay * velocity + omega * omega * x) * s)
    }
    const y = clamp(offset, -amplitude, amplitude)
    belly.quaternion.copy(chest.quaternion)
    belly.position
      .set(0, y, y * 0.24)
      .applyQuaternion(chest.quaternion)
      .add(chest.position)
    belly.scale.set(1 - 0.48 * y, 1 + 0.43 * y, 1 - 0.32 * y).multiply(chest.scale)
  }
}

function actorLimb(bones, s) {
  const side = s < 0 ? 'L' : 'R'
  const part = { s, anchor: new T.Object3D(), rest: new T.Vector3(...footrest(s)) }
  part.anchor.name = 'riser' + side
  for (const k of limb) part[k] = bones[k + side]
  return part
}

function riding(part, turn) {
  const { palm, boot, rest, s } = part
  // Both contact frames use the same tilted steering axis as the bike.
  palm.position.fromArray(handleGrip(s, turn))
  palm.quaternion
    .setFromAxisAngle(X, rake)
    .multiply(q.setFromAxisAngle(Y, turn))
    .multiply(q.setFromAxisAngle(X, -rake - 0.09))
  // The footrest contacts the instep. The ankle stays outside the chassis.
  boot.rotation.set(0, -s * 0.075, 0)
  boot.position
    .set(-s * 0.033, -ankleHeight, -0.052)
    .applyQuaternion(boot.quaternion)
    .negate()
    .add(rest)
}

function flight(part, deploy, bank, brake, clock, release) {
  const { s, boot, palm } = part
  const pull = clamp(Math.max(brake, s * bank), 0, 1)
  const flutter = 0.037 * sin(clock * 4 + s * 2)
  // Brush the air with extended fingers in free fall. The palm rolls back
  // towards the riser as the packs inflate and the legs swing forward.
  palm.position.set(
    lerp(0.799, 0.344, deploy) * s,
    lerp(1.008 + flutter - bank * s * 0.128, 1.718 - pull * 0.17, deploy),
    lerp(-0.477 + bank * s * 0.12, -0.108, deploy),
  )
  palm.quaternion.setFromAxisAngle(Y, -s * 1.51).multiply(q.setFromAxisAngle(X, -0.11 + flutter))
  r.setFromAxisAngle(X, 1.07).multiply(q.setFromAxisAngle(Z, (s * PI) / 2))
  palm.quaternion.slerp(r, deploy)
  boot.position.set(
    s * lerp(0.294, 0.191, deploy),
    lerp(1.214 + flutter + 0.083 * s, 0.272 + 0.059 * s + 0.7 * flutter, deploy),
    lerp(0.73 + 0.051 * s, -0.168 - 0.11 * s + 0.03 * bank, deploy),
  )
  boot.rotation.set(lerp(-1.39, -0.4 + 0.15 * s, deploy), -0.21 * s, 0.057 * bank)
  if (release < 1) {
    // Leave the deck feet first. Sweep the ankles round the hips rather
    // than folding the knees through the torso on the way to level flight.
    const arc = sin(PI * release)
    palm.position.lerp(b.set(0.258 * s, 0.78, -0.122), 1 - release)
    palm.quaternion.slerp(q.setFromEuler(standby.set(-1.08, 0, -s * 0.92)), 1 - release)
    boot.position.lerp(b.set(0.15 * s, ankleHeight, -0.008 + 0.051 * s), 1 - release)
    boot.position.y -= 0.168 * arc
    boot.position.z += 0.191 * arc
    boot.quaternion.slerp(q.setFromAxisAngle(Y, -s * 0.073), 1 - release)
  }
}

// Use a constant-speed stance and a faster recovery arc. A heel stays on
// the ground on contact and rolls onto the toe before leaving it.
function stride(part, phase, state, slide, distant) {
  const { s, boot } = part
  const { forward, strafe, pace, run, jump, landing } = state
  const dash = slide.amount
  const u = (phase + (s < 0 ? 0.5 : 0)) % 1
  const support = 0.55 - 0.302 * pace
  const t = clamp((u - support) / (1 - support), 0, 1)
  const swing = sin(PI * t) ** 2
  const sweep = t ? cos(PI * t) : (2 * u) / support - 1
  const half = 0.166 + 0.26 * run
  const weight = run * (1 - jump) * state.stride
  const step = sweep * half * weight
  let tilt = lerp(
    (0.16 * (1 - smoothstep(u, 0.0, 0.11)) -
      0.83 * swing -
      0.28 * smoothstep(u, support - 0.091, support) * (1 - t) +
      0.16 * t) *
      run *
      state.stride,
    -0.42 - 0.25 * s,
    jump,
  )
  const turn = strafe * run
  let yaw = -s * 0.073 - 0.73 * turn
  const out = lerp(0.15, 0.115, run) + 0.042 * landing + 0.051 * jump
  // A sideways stride shortens on the crossing step. The lead foot
  // sets out wider and the hips turn towards it, clear of the other knee.
  const lateral = step * strafe
  let x = s * out - lateral * (s * lateral > 0 ? 0.075 : 0.79)
  let z = -0.008 + step * forward + 0.051 * s * (1 - run) + 0.24 * jump * s + 0.112 * s * turn
  let lift = swing * weight * (0.105 + 0.155 * pace) + jump * (0.133 + 0.058 * s)
  let heel = 0.089,
    toe = 0.197
  if (dash) {
    // Widen the stance across the slide instead of crossing the inside leg.
    // Travelling backwards reverses which sole rolls onto the toe.
    const { strafe, forward, lead } = slide
    const side = Math.abs(strafe)
    const front = s === lead ? forward : -forward
    x = lerp(x, s * (0.148 + 0.337 * side) + 0.132 * strafe, dash)
    z = lerp(z, s === lead ? -0.59 * forward - 0.103 * side : 0.375 * forward + 0.156 * side, dash)
    yaw = lerp(yaw, -s * 0.12 - strafe * (s === lead ? 0.94 : 0.31), dash)
    tilt = lerp(tilt, front * (front > 0 ? 0.085 : 0.47) - 0.11 * side, dash)
    // Roll onto the bottom face of each sole as the stride settles.
    // The distant boot has a seven-sided outline with a shorter toe.
    const contact = smoothstep(dash, 0, 0.65)
    heel = lerp(heel, 0.085, contact)
    toe = lerp(toe, distant ? 0.181364 : 0.189, contact)
    lift *= 1 - contact
  }
  const stand = ankleHeight * cos(tilt) + Math.max(heel * sin(tilt), -toe * sin(tilt))
  boot.rotation.set(tilt, yaw, 0, 'YXZ')
  boot.position.set(x, stand + lift, z)
}

function lowerStance({ hips, chest, helmet }, slide, look, breathe) {
  const dash = slide.amount
  const { strafe, forward, lead } = slide
  hips.position.lerp(a.set(-0.028 * strafe, 0.575, 0.038 * forward), dash)
  hips.rotation.set(
    lerp(hips.rotation.x, -0.132, dash),
    lerp(hips.rotation.y, -0.32 * strafe + 0.14 * lead * forward, dash),
    hips.rotation.z * (1 - dash),
  )
  chest.rotation.set(
    lerp(chest.rotation.x, -0.41 - 0.1 * forward + look * 0.135 + 0.009 * breathe, dash),
    lerp(chest.rotation.y, -0.044 * strafe - 0.06 * lead * forward, dash),
    lerp(chest.rotation.z, -0.25 * strafe - 0.041 * lead * forward, dash),
  )
  helmet.rotation.set(
    lerp(helmet.rotation.x, look * 0.71 - 0.117, dash),
    lerp(helmet.rotation.y, -0.13 * strafe, dash),
    lerp(helmet.rotation.z, -0.113 * strafe, dash),
  )
}

// Hand targets for the turntable. The same elbow solver as the live game
// bends the arms, so the poses remain connected when viewed from behind.
function lobbyHand({ s, palm }, id) {
  if (id === 'frog') {
    // Both hands meet just above the widest part of the belly.
    palm.position.set(0.084 * s, 1.224 - 0.011 * s, -0.411)
    palm.rotation.set(-0.12, s * 1.4, -0.37 * s, 'YXZ')
  } else if (id === 'dragon') {
    palm.position.set(s * 0.502, 0.907 + 0.029 * s, -0.112)
    palm.rotation.set(0.14, s * -0.31, -s * 0.58)
  } else {
    const reach = id === 'rdj' ? 0.556 : id === 'mj' ? 0.441 : 0.355
    palm.position.set(
      s * reach,
      id === 'rdj' ? 0.89 : id === 'mj' ? 0.78 : 0.836,
      id === 'rdj' ? -0.193 : -0.062,
    )
    palm.rotation.set(-1.44, -s * 0.17, -s * 1.47)
  }
}

function placeShoulder(part, character, chest, mode, carrying, forwardOffset, rise) {
  const { s, arm } = part
  const id = character?.id
  const locked = mode === 'bike' || mode === 'glide' || mode === 'dive'
  const shoulder = locked || carrying ? 0.203 : (character?.shoulder ?? 0.203)
  const height = locked ? 0.467 : id === 'frog' ? 0.392 : id === 'dragon' ? 0.118 : 0.467
  arm.position.set(s * shoulder, height - rise, -0.011 - forwardOffset - rise * 0.26)
  if (id === 'dragon' && !locked && !carrying) arm.position.set(s * 0.102, 0.034, 0.115)
  arm.position.applyQuaternion(chest.quaternion).add(chest.position)
  if (mode === 'lobby') {
    if (id === 'frog') arm.position.set(s * shoulder, 1.304, -0.117)
    if (id === 'rhino') arm.position.set(s * 0.215, 1.464, -0.014)
    if (id === 'dragon') arm.position.set(s * 0.043, 0.862, 0.188)
  }
}

function outfit(actor, gear) {
  const bones = Object.fromEntries(
    joints.map((name) => {
      const bone = new T.Bone()
      bone.name = name
      return [name, bone]
    }),
  )
  const root = new T.Group()
  root.name = '练秋湖 · 竞速员 ' + String(actor.slot + 1).padStart(2, '0')
  const suit = new T.SkinnedMesh(suitGeometry(0), suitFinish(actor.slot, actor.palette))
  suit.name = '竞速服与面镜'
  suit.receiveShadow = true
  const all = Object.values(bones)
  root.add(...all, suit, gear)
  // Vertices are authored in their own joint's frame. All rest transforms
  // are identity. A conservative sphere encloses all poses without a CPU
  // skinning pass for every visibility test.
  suit.bind(new T.Skeleton(all))
  suit.boundingSphere = new T.Sphere(new T.Vector3(0, 1, 0), 1.46)
  const limbs = [actorLimb(bones, -1), actorLimb(bones, 1)]
  const hand = limbs.map((l) => l.palm)
  const anchor = limbs.map((l) => l.anchor)
  root.add(...anchor)
  return { root, suit, limbs, bones, hand, anchor }
}

export function createRig(slot, palette, gear) {
  const { root, suit, limbs, bones, hand, anchor } = outfit({ slot, palette }, gear)
  const { hips, chest, helmet } = bones
  const bounce = bellyMotion(bones)
  const walk = { forward: 1, strafe: 0, pace: 0, run: 0, jump: 0, landing: 0 }
  const slide = { forward: 1, strafe: 0, lead: 0, amount: 0 }
  let step = 0,
    level = 0,
    character,
    impact = 1,
    airborne = false,
    lastMode,
    elapsed = 1
  function update(dt, speed, fire, air, pitch, time, pose = {}) {
    const mode = pose.mode ?? 'ground'
    const bike = mode === 'bike',
      flying = mode === 'glide' || mode === 'dive'
    const deployment = mode === 'glide' ? smoothstep(pose.open ?? 1, 0.01, 0.88) : 0
    if (mode === 'plane') elapsed = 0
    else if (mode === 'dive') elapsed = pose.stageTime ?? elapsed + dt
    else elapsed = flying ? elapsed + dt : 1
    const release = smoothstep(elapsed, 0, 0.44)
    const distance = pose.distance ?? 0
    const next = distance > (level === 2 ? 68 : 80) ? 2 : distance > (level === 0 ? 34 : 29) ? 1 : 0
    const switched = character?.id !== pose.character
    if (level !== next || switched) {
      character = characterById(pose.character)
      wearSuit(suit, suitGeometry(next, character?.id))
      level = next
    }
    const bank = clamp(pose.bank || 0, -1, 1)
    const breathe = sin(time * 2.6 + slot * 1.98)
    const look = clamp(pitch, -1.27, 1.27)
    const ground = mode === 'ground' || mode === 'walk'
    const lobby = mode === 'lobby'
    const short = character?.id === 'dragon'
    const pear = character?.id === 'frog'
    const robe = character?.id === 'rdj'
    // The cabin assigns 0.92 m lanes. Fit the entire figure to its lane,
    // then restore full size during the existing exit arc.
    const cabinScale = !character ? 1 : short ? 0.6 : pear || robe ? 0.65 : 0.87
    root.scale.setScalar(lerp(cabinScale, 1, release))
    // The number is printed directly on the back, with no separate pack
    // to obscure the silhouette in the turntable or exported meshes.
    suit.material.userData.bibHeight.value = lobby || mode === 'walk' ? 1 : short ? -0.15 : 0.297
    const hipWidth = bike ? 0.138 : (character?.hip ?? 0.095)
    const pace = ground ? clamp(Math.abs(speed) / 8.4, 0, 1) : 0
    const dash = ground && !air ? clamp(pose.dash || 0, 0, 1) : 0
    const starting = dash > 0 && slide.amount === 0
    slide.amount = dash
    const changed = mode !== lastMode || switched
    lastMode = mode
    walk.pace = pace
    walk.stride = short ? 0.43 : pear ? 0.78 : 1
    const jumping = ground && air ? 1 : 0
    walk.run = changed ? sqrt(pace) : damp(walk.run, sqrt(pace), 13, dt)
    walk.jump = changed ? jumping : damp(walk.jump, jumping, jumping ? 16 : 20, dt)
    if (ground && !air && airborne) impact = 0
    airborne = flying || (ground && air)
    walk.landing = impact < 0.28 ? sin((PI * impact) / 0.28) ** 1.5 : 0
    impact += dt
    const strafe = pose.strafe || 0,
      forward = pose.forward ?? (dash ? 0 : 1)
    const len = Math.hypot(strafe, forward)
    if (len > 0.01) {
      // A quick reversal can begin on a planted foot. Turn the running pose
      // towards the new heading as the slide takes the weight off that foot.
      const weight = changed ? 1 : 1 - Math.exp(-21 * dt * (dash ? dash * dash : 1))
      walk.strafe = lerp(walk.strafe, strafe / len, weight)
      walk.forward = lerp(walk.forward, forward / len, weight)
    }
    if (dash && (len > 0.01 || starting)) {
      slide.strafe = len > 0.01 ? strafe / len : walk.strafe
      slide.forward = len > 0.01 ? forward / len : walk.forward
    }
    if (starting) {
      // Preserve the foot that's already ahead, except on a lateral push
      // where the outside foot must lead.
      a.subVectors(limbs[1].boot.position, limbs[0].boot.position)
      const ahead = a.x * slide.strafe - a.z * slide.forward
      slide.lead = Math.abs(slide.strafe) > 0.14 ? Math.sign(slide.strafe) : ahead > 0 ? 1 : -1
    }
    step = (step + dt * strideRate(pace) * smoothstep(walk.run, 0.03, 0.36) * (1 - dash)) % 1
    const swing = sin(step * PI * 2) * walk.run * (1 - walk.jump)
    const bob = cos(step * PI * 4) * walk.run * (1 - walk.jump)
    const chin = bike ? -0.018 : 0
    const turn = bike ? (root.parent?.userData.steeringAngle ?? steeringAngle(speed, pose.steer ?? 0)) : 0

    if (bike) {
      hips.position.fromArray(saddle)
      hips.position.y += 0.0915
      hips.rotation.set(-0.055, 0.022 * turn, 0)
      chest.rotation.set(
        -0.364 - 0.163 * smoothstep(Math.abs(speed), 0, 27) + 0.007 * breathe,
        turn * 0.31,
        turn * 0.152,
        'YXZ',
      )
      helmet.rotation.set(-0.031 + look * 0.21, turn * 0.5, -turn * 0.12, 'YXZ')
    } else if (flying) {
      hips.position.set(
        0,
        lerp(0.851, lerp(1, 0.94, deployment), release),
        lerp(0.035, 0, deployment) * release,
      )
      hips.rotation.set(lerp(-1.24, -0.019, deployment) * release, 0, -bank * 0.095 * release)
      chest.rotation.set(
        lerp(-0.044, lerp(-1.39, 0.064, deployment), release),
        -0.095 * bank * release,
        -bank * lerp(0.14, 0.062, deployment) * release,
        'ZXY',
      )
      helmet.rotation.set(
        lerp(-0.515, -0.114, deployment) * release + look * lerp(0.76, 0.19, release),
        -0.164 * bank * release,
        -0.063 * bank * release,
        'YXZ',
      )
    } else {
      const ready = mode === 'plane'
      hips.position.set(
        0.016 * swing,
        0.921 - (0.102 * walk.run + 0.12 * walk.landing) * walk.stride - 0.013 * bob - (ready ? 0.07 : 0),
        0,
      )
      hips.rotation.set(
        -0.052 * walk.landing,
        0.096 * swing * walk.forward - 0.515 * walk.strafe * walk.run,
        0.035 * swing,
      )
      chest.rotation.set(
        -0.044 + look * 0.15 - 0.16 * walk.run * walk.stride - 0.19 * walk.landing + 0.009 * breathe,
        -0.084 * swing,
        -0.04 * swing - 0.081 * walk.strafe * walk.run,
        'YXZ',
      )
      helmet.rotation.set(0.76 * look - 0.087 * walk.landing, -0.034 * swing, -0.019 * swing, 'YXZ')
      if (lobby) {
        chest.rotation.set(0, 0, 0)
        helmet.rotation.set(0, 0, 0)
      }
      if (dash) lowerStance(bones, slide, look, breathe)
      for (const p of limbs) {
        stride(p, step, walk, slide, level === 2)
        const foot = p.boot.position
        if (lobby) {
          foot.x = p.s * (character?.stance ?? 0.15)
          foot.z = 0
          p.boot.rotation.y = -p.s * 0.08
        } else if (character) {
          // Wide bodies waddle on a wider track. Tuck in for a slide.
          foot.x += p.s * (1 - dash) * (1 - 0.48 * walk.run) * (character.stance - 0.15)
        }
        const dx = foot.x - hips.position.x - hipWidth * p.s,
          dz = foot.z - hips.position.z
        const down = sqrt(Math.max(0.01, (upperLeg + lowerLeg - 0.005) ** 2 - dx * dx - dz * dz))
        hips.position.y = Math.min(hips.position.y, foot.y + down)
      }
    }
    chest.position.copy(hips.position)
    // Most of the short characters' legs are concealed by the standing
    // body. Gather that volume above the saddle while keeping the rider's
    // pelvis, the hands and both insteps on the vehicle's contact frames.
    const rise = bike ? (character?.rise ?? 0) : 0
    chest.scale.setScalar(1)
    helmet.scale.setScalar(1)
    if (rise) {
      chest.position.y += rise
      chest.position.z += 0.045
      chest.rotation.x *= short ? 0.3 : 0.66
      chest.scale.set(robe ? 0.68 : 0.79, 1 - 0.73 * rise, 0.72)
      helmet.scale.setScalar(short ? 0.78 : 0.91)
    }
    if (character) {
      // The continuous neck bends around a pivot inside the sculpture.
      helmet.position
        .set(0, character.head * chest.scale.y, chin)
        .applyQuaternion(chest.quaternion)
        .add(chest.position)
      helmet.rotation.x *= character.id === 'dragon' || character.id === 'frog' ? 0.44 : 0.78
    } else {
      helmet.position.set(0, 0.68, -0.017).applyQuaternion(chest.quaternion).add(chest.position)
      helmet.position.add(a.set(0, 0.068, -0.031 + chin).applyQuaternion(helmet.quaternion))
    }

    // Gather the hem clear of the floor and the bike. The leg joints
    // have their own absolute transforms, so their contacts stay fixed.
    const hem = bike
      ? 0.42
      : flying
        ? 0.8
        : Math.max(0.4, (hips.position.y - 0.064 - 0.14 * walk.run) / 0.857)
    hips.scale.set(bike && robe ? 0.68 : 1, robe ? hem : 1, bike && robe ? 0.62 : 1)
    bounce(dt, character?.bounce ?? 0, step, walk, dash, changed || !ground)

    gear.visible = mode === 'ground' && level < 2
    // Shift the shoulders and both contacts together for deeper torsos.
    // This preserves arm lengths and the original hand poses at every pitch.
    const reachOffset = gear.visible && character ? Math.min(0.248, character.depth - 0.16) : 0
    if (ground) {
      gear.rotation.set(
        look * 0.9 + fire * 0.057 - 0.15 * walk.run - 0.13 * walk.landing,
        -0.056 * swing,
        -0.066 * walk.run,
        'YXZ',
      )
      gear.position
        .set(0.09, short ? 0.134 : 0.456, -0.038 - reachOffset)
        .applyQuaternion(chest.quaternion)
        .add(chest.position)
      gear.position.add(
        a.set(0.004, -0.124, -0.352 + fire * 0.021 + 0.009 * bob).applyQuaternion(gear.quaternion),
      )
    }
    for (const p of limbs) {
      const { s, arm, sleeve, thigh, shin, boot, palm } = p
      if (bike) riding(p, turn)
      else if (flying) flight(p, deployment, bank, pose.brake || 0, time, release)
      else if (lobby) lobbyHand(p, character?.id)
      else if (gear.visible) {
        if (s < 0) palm.position.set(-0.091, -0.052, -0.144)
        else palm.position.set(0.086, -0.06, 0.084)
        palm.position.applyQuaternion(gear.quaternion).add(gear.position)
        palm.quaternion.copy(gear.quaternion).multiply(q.setFromAxisAngle(Z, s * 1.15))
      } else {
        const reach = robe ? 0.574 : pear || short ? 0.546 : character ? character.shoulder + 0.115 : 0.258
        palm.position.set(reach * s, hips.position.y - 0.071, -0.122 + s * 0.308 * swing * walk.stride)
        if (dash)
          palm.position.lerp(
            a
              .set(0.126 * s, 0.25, -0.28)
              .applyQuaternion(chest.quaternion)
              .add(chest.position),
            dash,
          )
        palm.rotation.set(-1.08, 0, -s * 0.92)
      }

      thigh.position
        .set(hipWidth * s, 0, 0)
        .applyQuaternion(hips.quaternion)
        .add(hips.position)
      if ((short || pear) && !bike && !flying && !dash) {
        // The upper leg is inside the pear-shaped torso. Keep the visible
        // knee low even while the foot lifts, without breaking ankle contact.
        const x = boot.position.x - thigh.position.x,
          z = boot.position.z - thigh.position.z
        const span = short ? 0.838 : 0.815
        const lifted = boot.position.y + sqrt(Math.max(0, span * span - x * x - z * z))
        thigh.position.y = Math.max(thigh.position.y, lifted)
      }
      if (bike) pole.set(s * 0.54, 0.16, -1)
      else if (flying)
        pole.set(
          s * lerp(0.13, 0.21, release),
          -release * (1 - deployment),
          lerp(-1, 0.08, release * (1 - deployment)),
        )
      else
        pole.set(lerp(0.13 * s + 0.37 * walk.strafe * walk.run, 0.24 * s + 0.64 * slide.strafe, dash), 0, -1)
      bend(thigh, shin, boot.position, upperLeg, lowerLeg, X)

      p.anchor.position
        .set(0.147 * s, 0.483, 0.078)
        .applyQuaternion(chest.quaternion)
        .add(chest.position)
      placeShoulder(p, character, chest, mode, gear.visible, reachOffset, rise)
      if (bike) pole.set(0.91 * s, -0.306, 0.45)
      else if (flying)
        pole.set(lerp(0.56, 0.86, release) * s, lerp(-1, -0.91, release), lerp(0.23, 0.42, release))
      else if (lobby && character?.id === 'frog') pole.set(s, -0.19, -0.7)
      else if (lobby && character?.id === 'dragon') pole.set(-s, -0.14, -0.5)
      else if (lobby && robe) pole.set(0.17 * s, -1, -0.68)
      else if (lobby) pole.set(s, -0.4, 0.47)
      else if (reachOffset) pole.set(1.25 * s, -0.67, -0.26)
      else pole.set(0.56 * s, -1, 0.23)
      a.set(0, 0.005, 0.076).applyQuaternion(palm.quaternion).add(palm.position)
      if ((ground && !gear.visible) || mode === 'plane') {
        // Distant runners swing empty hands. Limit their reach when changing
        // from a long running stride into a tucked slide.
        const reach = upperArm + lowerArm - 0.001
        if (a.distanceToSquared(arm.position) > reach * reach) {
          b.subVectors(a, arm.position).setLength(reach).add(arm.position).sub(a)
          palm.position.add(b)
          a.add(b)
        }
      }
      // In free fall the upper arms can line up with the X axis. Use an
      // oblique roll reference to avoid flipping the sewn shoulder patches.
      bend(
        arm,
        sleeve,
        a,
        upperArm,
        lowerArm,
        flying ? roll.set(lerp(1, 0.54, release), 0, s * 0.84 * release) : X,
      )
      if (character) {
        // Keep the forearm's radial frame continuous across a tight bend.
        // Projecting world X separately onto each link twists the inside
        // of a fleshy elbow into a point when both hands meet.
        axis.subVectors(sleeve.position, arm.position).normalize()
        outward.subVectors(a, sleeve.position).normalize()
        sleeve.quaternion.setFromUnitVectors(axis, outward).multiply(arm.quaternion)
      }
      if (character && !pear && !short) bareFingers(p, gear.visible || bike ? 1 : deployment)
      else fingers(p, flying ? release * (1 - deployment) : 0)
    }
  }
  update(0, 0, 0, false, 0, 0)
  return { root, suit, hand, anchor, update }
}

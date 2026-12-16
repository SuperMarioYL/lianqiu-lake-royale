import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Color, Vector3 } from 'three'
import { createRunner } from '../public/avatars.js'
import { characters } from '../public/characters.js'
import { withRiderView } from '../public/rider-view.js'
import { DASH_DURATION, dashWeight } from '../public/motion.js'
import { createMotorcycle } from '../public/motorcycle.js'
import { footrest, handleGrip, saddle } from '../public/motorcycle-fit.js'

const body = (runner) => runner.root.children.find((part) => part.isSkinnedMesh)
const bone = (runner, key) => body(runner).skeleton.getBoneByName(key)
const dt = 1 / 60

function checkJoints(runner) {
  for (const side of ['L', 'R']) {
    const palm = bone(runner, 'palm' + side)
    const wrist = new Vector3(0, 0.005, 0.076).applyQuaternion(palm.quaternion).add(palm.position)
    for (const [name, end, length] of [
      ['thigh', bone(runner, 'shin' + side).position, 0.43],
      ['shin', bone(runner, 'boot' + side).position, 0.43],
      ['arm', bone(runner, 'sleeve' + side).position, 0.31],
      ['sleeve', wrist, 0.275],
    ]) {
      const node = bone(runner, name + side)
      const tip = new Vector3(0, -length, 0).applyQuaternion(node.quaternion).add(node.position)
      assert.ok(tip.distanceTo(end) < 0.001, name + side + ' joint disconnected')
    }
  }
}

test('runners share three indexed skins while pose, finish and race number remain per player', () => {
  const a = createRunner(0),
    b = createRunner(15)
  const skin = body(a)
  assert.equal(skin.geometry, body(b).geometry)
  assert.notEqual(skin.skeleton, body(b).skeleton)
  assert.notEqual(skin.material, body(b).material)
  const palette = (runner) => {
    const program = { vertexShader: '', fragmentShader: '', uniforms: {} }
    body(runner).material.onBeforeCompile(program)
    return program.uniforms
  }
  const first = palette(a),
    last = palette(b)
  assert.equal(first.raceNumber.value, 1)
  assert.equal(last.raceNumber.value, 16)
  assert.notEqual(first.jacket.value.getHex(), last.jacket.value.getHex())
  const near = skin.geometry
  const level = (distance) => {
    a.update(dt, 0, 0, false, 0, 0, { distance })
    return skin.geometry
  }
  const medium = level(40)
  assert.equal(medium, level(32))
  const far = level(90)
  assert.equal(far, level(74))
  assert.equal(a.projector.visible, false)
  assert.equal(medium, level(60))
  assert.equal(near, level(10))
  assert.equal(a.projector.visible, true)
  assert.ok(near.index.count > 2 * medium.index.count && medium.index.count > 2 * far.index.count)
  for (const g of [near, medium, far]) {
    assert.equal(g.groups.length, 0)
    const { position, normal, skinIndex, skinWeight } = g.attributes
    for (const i of g.index.array) {
      assert.ok(i < position.count)
      assert.ok(skinIndex.getX(i) < skin.skeleton.bones.length)
      assert.equal(skinWeight.getX(i), 1)
      assert.ok(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) > 0.99)
    }
  }
})

test('lobby, world and rider share each character skin across levels and seat reuse', () => {
  const a = createRunner(0)
  const b = createRunner(7)
  const classic = a.suit.geometry
  const skins = new Set()
  function pose(runner, character, mode, distance = 0) {
    runner.update(dt, 0, 0, false, 0, 0, { character, mode, distance, open: 1 })
    return runner.suit.geometry
  }
  for (const { id } of characters) {
    const near = pose(a, id, 'lobby')
    checkJoints(a)
    a.root.updateMatrixWorld(true)
    const bounds = new Box3().expandByObject(a.suit, true)
    assert.ok(Math.abs(bounds.min.y) < 1e-5 && bounds.max.y > 1.77 && bounds.max.y < 1.91, id)
    assert.equal(near, pose(b, id, 'ground'))
    checkJoints(b)
    assert.notEqual(a.suit.skeleton, b.suit.skeleton)
    const mid = pose(a, id, 'glide', 45)
    const far = pose(a, id, 'plane', 105)
    assert.ok(near.index.count > 2 * mid.index.count && mid.index.count > 2 * far.index.count)
    for (const skin of [near, mid, far]) {
      assert.ok(!skins.has(skin) && skin !== classic)
      skins.add(skin)
      assert.equal(skin.groups.length, 0)
      assert.ok(skin.attributes.position.array.every(Number.isFinite))
      const { skinIndex, position } = skin.attributes
      assert.ok(
        skin.index.array.every((i) => i < position.count && skinIndex.getX(i) < a.suit.skeleton.bones.length),
      )
    }
    assert.equal(near, pose(a, id, 'bike'))
    withRiderView(a, () => {
      const { attributes, index } = a.suit.geometry
      assert.equal(attributes.position, near.attributes.position)
      assert.ok(index.count > 0 && index.count < near.index.count)
      for (const i of new Set(index.array)) {
        const joint = a.suit.skeleton.bones[attributes.skinIndex.getX(i)]
        assert.match(joint.name, /^(sleeve|palm|knuckles|tips)/)
      }
    })
    assert.equal(a.suit.geometry, near)
  }
  assert.equal(pose(a, undefined, 'ground'), classic)
})

test('the three racing outfits keep their main, secondary and trim colours at every distance', () => {
  const runner = createRunner()
  const pixel = new Vector3()
  for (const id of ['mj', 'rdj', 'rhino']) {
    const kit = characters.find((c) => c.id === id)
    const palette = [kit.color, kit.base, kit.trim].map((hex) =>
      new Vector3().fromArray(new Color(hex).toArray()).normalize(),
    )
    for (const distance of [0, 45, 105]) {
      runner.update(dt, 0, 0, false, 0, 0, { character: id, mode: 'ground', distance })
      const { color } = body(runner).geometry.attributes
      const found = new Set()
      for (let i = 0; i < color.count && found.size < palette.length; i++) {
        // The folds darken the colours by a scalar before 16-bit quantisation.
        pixel.fromBufferAttribute(color, i).normalize()
        for (const tone of palette) if (pixel.dot(tone) > 0.9999) found.add(tone)
      }
      assert.equal(found.size, palette.length, id + ' at ' + distance + ' m')
    }
  }
})

test('wide models fit the boarding lanes, return to full size and keep their boots on the bike', () => {
  const runner = createRunner()
  const bounds = new Box3()
  const show = (character, mode) => {
    runner.update(dt, 0, 0, false, 0, 0, { character, mode, stageTime: 1 })
    runner.root.updateMatrixWorld(true)
    bounds.makeEmpty().expandByObject(runner.suit, true)
  }
  let nose = 0,
    tail = 0
  for (const { id } of characters) {
    show(id, 'plane')
    assert.ok(bounds.min.x > -0.46 && bounds.max.x < 0.46, id)
    nose = Math.max(nose, -bounds.min.z)
    tail = Math.max(tail, bounds.max.z)
    show(id, 'dive')
    assert.equal(runner.root.scale.x, 1)
    show(id, 'bike')
    assert.ok(bounds.min.y >= 0.32, id)
    show(id, 'lobby')
    assert.ok(Math.abs(bounds.min.y) < 1e-5 && bounds.max.y > 1.77, id)
  }
  assert.ok(nose + tail < 0.89)
})

test('the front skin rebounds after a footfall, settles after stopping and resets on a seat change', () => {
  const runner = createRunner()
  const { suit, root } = runner
  const chest = bone(runner, 'chest')
  const belly = bone(runner, 'belly')
  const channel = suit.skeleton.bones.indexOf(belly)
  const point = new Vector3()
  for (const id of ['mj', 'rdj', 'frog', 'dragon']) {
    const sample = (speed, t, mode = 'ground') => {
      runner.update(dt, speed, 0, false, 0, t, { character: id, mode })
      root.updateMatrixWorld(true)
    }
    sample(0, 0, 'lobby')
    const { position, skinIndex, skinWeight } = suit.geometry.attributes
    let front = -1,
      blended = 0
    for (let i = 0; i < position.count; i++) {
      const first = skinIndex.getX(i)
      const second = skinIndex.getY(i)
      if (first !== channel && second !== channel) continue
      assert.ok(position.getZ(i) < 0.13, 'only front and sides should sway')
      assert.equal(skinWeight.getX(i) + skinWeight.getY(i), 1)
      if (skinWeight.getY(i) > 0) blended++
      if (first === channel && (front < 0 || position.getZ(i) < position.getZ(front))) front = i
    }
    assert.ok(front >= 0 && blended > 20, id)
    const displacement = () => {
      suit.getVertexPosition(front, point)
      return chest.worldToLocal(point).y - position.getY(front)
    }
    const range = []
    for (let frame = 0; frame < 120; frame++) {
      sample(4, frame * dt)
      if (frame >= 60) range.push(displacement())
    }
    const amplitude = Math.max(...range) - Math.min(...range)
    const heavy = id === 'mj' || id === 'rdj'
    assert.ok(amplitude > (heavy ? 0.08 : 0.02) && amplitude < (heavy ? 0.21 : 0.09), id)
    const settling = []
    for (let i = 0; i < 120; i++) {
      sample(0, 2 + i * dt)
      settling.push(displacement())
    }
    assert.ok(Math.max(...settling) > 0.001 && Math.min(...settling) < -0.001)
    assert.ok(Math.abs(settling.at(-1)) < 0.0001)
    sample(4, 4, 'walk')
    for (let i = 1; i < 30; i++) sample(4, 4 + i * dt, 'walk')
    sample(4, 4.5, 'bike')
    assert.ok(belly.position.equals(chest.position) && belly.scale.equals(chest.scale))
  }
  for (const character of ['rhino', undefined]) {
    for (let i = 0; i < 60; i++) {
      runner.update(dt, 6, 0, false, 0, i * dt, { character })
      assert.ok(belly.position.equals(chest.position))
      assert.ok(chest.scale.equals(new Vector3(1, 1, 1)))
    }
  }
})

test('the belly spring is stable at different frame rates and never affects rider contacts', () => {
  for (const { id } of characters) {
    const runner = createRunner()
    const ranges = []
    for (const fps of [30, 60, 120]) {
      runner.update(0, 0, 0, false, 0, 0, { character: id, mode: 'lobby' })
      const y = []
      for (let i = 0; i < fps * 2; i++) {
        runner.update(1 / fps, 4, 0, false, 0, i / fps, { character: id, mode: 'walk' })
        if (i >= fps) y.push(bone(runner, 'belly').position.y - bone(runner, 'chest').position.y)
      }
      ranges.push(Math.max(...y) - Math.min(...y))
    }
    assert.ok(Math.max(...ranges) - Math.min(...ranges) < 0.012, id)
    for (const mode of ['plane', 'dive', 'glide', 'bike', 'ground']) {
      runner.update(dt, 4, 0, false, 0, 0, { character: id, mode, open: 1, stageTime: 1 })
      checkJoints(runner)
    }
  }
})

test('soles meet the ground, lateral strides clear both knees, jumping and landing flex the legs', () => {
  const a = createRunner()
  const hips = bone(a, 'hips'),
    l = bone(a, 'bootL'),
    r = bone(a, 'bootR')
  const rest = hips.position.y
  a.root.updateMatrixWorld(true)
  const box = new Box3().expandByObject(body(a), true)
  assert.ok(Math.abs(box.min.y) < 1e-5 && box.max.y > 1.78 && box.max.y < 1.88)
  const forward = a.emitter.getWorldPosition(new Vector3())
  a.update(dt, 0, 1, false, 0.6, dt)
  assert.ok(a.emitter.getWorldPosition(new Vector3()).y > forward.y + 0.28)
  let step = 0
  for (let i = 0; i < 360; i++) {
    const phase = (i * Math.PI) / 180
    a.update(dt, 8.4, 0, false, 1.4 * Math.cos(phase), i * dt, {
      strafe: Math.sin(phase),
      forward: Math.cos(phase),
    })
    checkJoints(a)
    assert.ok(l.position.x < r.position.x)
    assert.ok(bone(a, 'shinL').position.distanceTo(bone(a, 'shinR').position) > 0.16)
    step = Math.max(step, Math.abs(l.position.y - r.position.y))
  }
  assert.ok(step > 0.21)
  for (let i = 0; i < 40; i++) a.update(dt, 0, 0, true, 0, i * dt)
  assert.ok(l.position.y > 0.18 && r.position.y > 0.18)
  const foot = r.position.clone()
  a.update(dt, 0, 0, false, 0, 40 * dt)
  assert.ok(foot.distanceTo(r.position) < 0.15)
  for (let i = 41; i <= 48; i++) a.update(dt, 0, 0, false, 0, i * dt)
  assert.ok(hips.position.y < rest - 0.095)
  for (let i = 49; i < 90; i++) a.update(dt, 0, 0, false, 0, i * dt)
  assert.ok(Math.abs(hips.position.y - rest) < 0.001)
})

test('a ground dash follows the incoming heading with two planted soles and steady hand contacts', () => {
  const a = createRunner()
  const skin = body(a)
  const boots = [bone(a, 'bootL'), bone(a, 'bootR')]
  const hips = bone(a, 'hips'),
    chest = bone(a, 'chest'),
    head = bone(a, 'helmet')
  const point = new Vector3()
  function soleHeight(boot) {
    // Check the rendered boot, including the tread, independently of the
    // ankle offset used by the pose solver.
    const joint = skin.skeleton.bones.indexOf(boot)
    const { skinIndex } = skin.geometry.attributes
    let low = Infinity
    for (let i = 0; i < skinIndex.count; i++)
      if (skinIndex.getX(i) === joint) low = Math.min(low, skin.getVertexPosition(i, point).y)
    return low
  }
  const grip = (hand) => a.projector.worldToLocal(hand.getWorldPosition(new Vector3()))
  const rest = a.hand.map(grip)
  const frames = 28
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4
    const strafe = Math.sin(angle),
      forward = Math.cos(angle)
    const direction = new Vector3(strafe, 0, -forward)
    for (let k = 0; k < 22; k++) a.update(dt, 8.4, 0, false, 0, k * dt, { strafe, forward })
    const running = hips.position.y,
      sight = head.position.y
    for (let frame = 0; frame <= frames; frame++) {
      const t = (frame / frames) * DASH_DURATION
      const dash = dashWeight({ dash: DASH_DURATION - t })
      a.update(DASH_DURATION / frames, 12, 0, false, 0, t, { strafe, forward, dash })
      checkJoints(a)
      assert.ok(boots[0].position.x < boots[1].position.x)
      assert.ok(bone(a, 'shinL').position.distanceTo(bone(a, 'shinR').position) > 0.16)
      assert.equal(a.projector.visible, true)
      for (const [i, hand] of a.hand.entries()) assert.ok(grip(hand).distanceTo(rest[i]) < 1e-6)
      if (frame !== frames / 2) continue
      assert.ok(hips.position.y < running - 0.18 && head.position.y < sight - 0.18)
      assert.ok(chest.rotation.x < -0.27 && head.rotation.x < -0.08)
      if (Math.abs(strafe) > 0.6) assert.ok(chest.rotation.z * strafe < -0.08)
      a.root.updateMatrixWorld(true)
      for (const boot of boots) assert.ok(Math.abs(soleHeight(boot)) < 1e-5)
      const contact = boots.map((boot) => boot.position.dot(direction))
      assert.ok(Math.max(...contact) > 0.52 && Math.min(...contact) < -0.28)
      // A frame without movement data must not switch the leading foot.
      const left = boots[0].position.clone()
      a.update(dt, 12, 0, false, 0, t + dt, { strafe: 0, forward: 0, dash })
      assert.ok(boots[0].position.distanceTo(left) < 1e-6)
    }
    assert.ok(Math.abs(hips.position.y - running) < 0.03)
  }
  for (const distance of [45, 110]) {
    a.update(dt, 12, 0, false, 0, 1, { forward: 1, distance, dash: 1 })
    a.root.updateMatrixWorld(true)
    for (const boot of boots) assert.ok(Math.abs(soleHeight(boot)) < 1e-5)
  }
})

test('reversing into a dash blends both near and distant poses without losing a joint', () => {
  const a = createRunner()
  for (const distance of [0, 110]) {
    for (let i = 0; i < 25; i++) a.update(dt, 8.4, 0, false, 0, i * dt, { distance, forward: 1 })
    for (let t = dt; t < DASH_DURATION + dt; t += dt) {
      const dash = dashWeight({ dash: DASH_DURATION - t })
      const before = bone(a, 'bootL').position.clone()
      a.update(dt, 13, 0, false, 1.27 * Math.cos(t * 12), t, { distance, forward: -1, dash })
      assert.ok(bone(a, 'bootL').position.distanceTo(before) < 0.3)
      checkJoints(a)
    }
  }
})

test('dash input leaves jumping, flight and riding poses untouched', () => {
  const a = createRunner(2),
    b = createRunner(2)
  for (const mode of ['ground', 'bike', 'plane', 'dive', 'glide']) {
    const pose = { mode, forward: 0, strafe: 1, bank: 0.5 }
    a.update(dt, 9, 0, mode !== 'bike', 0.2, 0.7, pose)
    b.update(dt, 9, 0, mode !== 'bike', 0.2, 0.7, { ...pose, dash: 1 })
    for (const joint of body(a).skeleton.bones) {
      const other = bone(b, joint.name)
      assert.ok(joint.position.equals(other.position) && joint.quaternion.equals(other.quaternion))
    }
  }
})

test('leaving the deck spreads the arms, then opening the wing raises both hands independently', () => {
  const a = createRunner()
  const [left, right] = a.hand
  a.update(dt, 0, 0, true, 0, 0, { mode: 'plane' })
  const boarding = left.position.clone()
  for (let i = 0; i <= 35; i++) {
    a.update(dt, 21, 0, true, 0, i * dt, { mode: 'dive', stageTime: i * dt })
    if (!i) assert.ok(boarding.distanceTo(left.position) < 0.01)
    checkJoints(a)
    assert.equal(a.projector.visible, false)
  }
  assert.ok(right.position.x - left.position.x > 1.5)
  assert.ok(bone(a, 'helmet').position.z < -0.6)
  assert.ok(bone(a, 'bootR').position.z > 0.6)
  for (let i = 0; i <= 40; i++) {
    a.update(dt, 16, 0, true, 0, i * dt, { mode: 'glide', open: i / 40, bank: 1 })
    checkJoints(a)
    assert.equal(a.projector.visible, false)
  }
  assert.ok(left.position.y - right.position.y > 0.15)
  for (let j = 0; j < 2; j++) {
    assert.ok(a.hand[j].position.y > a.anchor[j].position.y)
    assert.ok(a.anchor[j].position.z > 0)
  }
  a.update(dt, 12, 0, true, 0, 1, { mode: 'glide', open: 1, brake: 1 })
  assert.ok(Math.abs(left.position.y - right.position.y) < 0.001)
  a.update(dt, 0, 0, false, 0, 1 + dt)
  assert.equal(a.projector.visible, true)
})

test('under full steering and lean the palms stay on the grips and insteps stay on the footrests', () => {
  const a = createRunner(3),
    bike = createMotorcycle(8)
  bike.mount.add(a.root)
  bike.root.position.set(-200, 4, 350)
  bike.root.rotation.set(0.03, 0.52, -0.02)
  for (const speed of [0, 16, 25, -3])
    for (const steer of [-1, 0, 1]) {
      bike.update(0.75, speed, steer, true)
      a.update(dt, speed, 0, false, 0, 0.75, { mode: 'bike', steer })
      bike.root.updateMatrixWorld(true)
      checkJoints(a)
      assert.equal(a.projector.visible, false)
      assert.ok(Math.abs(bone(a, 'hips').position.y - 0.0915 - saddle[1]) < 0.001)
      for (const [i, side] of [-1, 1].entries()) {
        const grip = new Vector3(...handleGrip(side, bike.mount.userData.steeringAngle)).applyMatrix4(
          bike.mount.matrixWorld,
        )
        assert.ok(grip.distanceTo(a.hand[i].getWorldPosition(new Vector3())) < 1e-6)
        const rest = new Vector3(...footrest(side)).applyMatrix4(bike.mount.matrixWorld)
        const boot = bone(a, i ? 'bootR' : 'bootL')
        const instep = boot.localToWorld(new Vector3(-side * 0.033, -0.083, -0.052))
        assert.ok(rest.distanceTo(instep) < 1e-6)
        assert.ok(side * boot.position.x > 0.254)
      }
    }
})

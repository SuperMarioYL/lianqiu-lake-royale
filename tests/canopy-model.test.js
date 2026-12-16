import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Line3, Matrix4, Triangle, Vector3 } from 'three'
import { createRunner } from '../public/avatars.js'
import { createCanopy } from '../public/canopy.js'

function vertices(wing) {
  const count = wing.geometry.attributes.position.count
  return Array.from({ length: count }, (_, i) =>
    wing.getVertexPosition(i, new Vector3()).applyMatrix4(wing.matrix),
  )
}

test('the wing unfurls from the pack before spanning all thirteen inflated cells', () => {
  const { root, update } = createCanopy(3)
  const wing = root.children[0]
  update(0.3, 0)
  assert.equal(root.visible, false)
  update(0.3, 0.1)
  const pack = new Box3().setFromPoints(vertices(wing))
  assert.ok(pack.max.x - pack.min.x < 0.55 && pack.max.y < 2.1)
  update(0.3, 0.35)
  const rising = new Box3().setFromPoints(vertices(wing))
  assert.ok(rising.min.y > 2.8 && rising.max.x - rising.min.x < 1.6)
  update(0.3, 1)
  const open = new Box3().setFromPoints(vertices(wing))
  const size = open.getSize(new Vector3())
  assert.ok(size.x > 7 && size.x < 7.4 && size.z > 2.4 && size.z < 2.8)
  assert.ok(open.max.y > 5.2 && open.max.y < 5.7 && open.min.y > 3.1)
  const pattern = wing.geometry.attributes.pattern
  const chambers = new Set()
  for (let i = 0; i < pattern.count; i++) {
    if (pattern.getZ(i) === 1 && pattern.getY(i) === 0 && Math.abs(pattern.getX(i)) < 0.999) {
      chambers.add(Math.floor((pattern.getX(i) + 1) * 6.5 + 1e-4))
    }
  }
  assert.equal(chambers.size, 13)
  update(0.3, 0)
  assert.equal(root.visible, false)
})

test('turns roll toward the input, and braking curls both trailing panels', () => {
  const { root, update } = createCanopy()
  const wing = root.children[0],
    pattern = wing.geometry.attributes.pattern
  const point = (u, t) => {
    for (let i = 0; i < pattern.count; i++)
      if (pattern.getZ(i) === 1 && pattern.getY(i) === t && pattern.getX(i) === u)
        return wing.getVertexPosition(i, new Vector3()).applyMatrix4(wing.matrix)
    assert.fail('missing corner')
  }
  update(0, 1)
  const neutral = [point(-1, 1), point(1, 1)]
  update(0, 1, 1)
  assert.ok(point(-1, 1).y - point(1, 1).y > 1.5)
  update(0, 1, -1)
  assert.ok(point(1, 1).y - point(-1, 1).y > 1.5)
  update(0, 1, 0, 1)
  assert.ok(point(-1, 1).y < neutral[0].y - 0.3 && point(1, 1).y < neutral[1].y - 0.3)
  update(0, 1)
  assert.ok(point(-1, 1).equals(neutral[0]) && point(1, 1).equals(neutral[1]))
})

test('suspension endpoints track the deformed skin and the current pose independently per player', () => {
  const runner = createRunner(0)
  const { root, update } = createCanopy(0, runner)
  const second = createCanopy(1)
  runner.root.add(root)
  const head = runner.root.getObjectByName('helmet').position
  const rope = new Line3(),
    nearest = new Vector3()
  const [wing, lines] = root.children
  assert.equal(wing.geometry, second.root.children[0].geometry)
  assert.notEqual(wing.morphTargetInfluences, second.root.children[0].morphTargetInfluences)
  assert.notEqual(lines.instanceMatrix.array, second.root.children[1].instanceMatrix.array)
  const m = new Matrix4()
  for (let frame = 1; frame <= 24; frame++) {
    const bank = Math.sin(frame * 0.45)
    const open = Math.min(1, frame / 14)
    const time = frame * 0.07
    runner.update(0.07, 13, 0, true, 0, time, { mode: 'glide', open, bank, brake: 0.24 })
    update(time, open, bank, 0.24)
    const starts = [],
      ends = []
    for (let i = 0; i < lines.count; i++) {
      lines.getMatrixAt(i, m)
      starts.push(new Vector3(0, -0.5, 0).applyMatrix4(m))
      ends.push(new Vector3(0, 0.5, 0).applyMatrix4(m))
      rope.set(starts[i], ends[i]).closestPointToPoint(head, true, nearest)
      assert.ok(nearest.distanceTo(head) > 0.19, 'line crosses the helmet during deployment')
    }
    for (const o of [...runner.hand, ...runner.anchor]) {
      assert.ok(starts.some((v) => v.distanceToSquared(o.position) < 1e-10))
    }
    const skin = vertices(wing)
    // A tie and its reinforcement can share the same upper end. Count
    // distinct contact points rather than duplicated vertices along seams.
    const contacts = ends.filter((p) => skin.some((e) => e.distanceToSquared(p) < 1e-10))
    const anchors = new Set(
      contacts.map((p) =>
        p
          .toArray()
          .map((n) => n.toFixed(4))
          .join(','),
      ),
    )
    assert.equal(anchors.size, 36)
    assert.ok(ends.every((v) => lines.boundingSphere.containsPoint(v)))
  }
})

test('deployment and full steering never collapse or flip a cell surface', () => {
  const { root, update } = createCanopy()
  const wing = root.children[0],
    g = wing.geometry
  const tri = new Triangle(),
    normal = new Vector3(),
    delta = new Vector3()
  for (const progress of [0.07, 0.37, 0.72, 1]) {
    for (const bank of [-1, 0, 1]) {
      update(progress * 1.5, progress, bank, bank ? 0 : 1)
      const vertices = [],
        normals = []
      for (let i = 0; i < g.attributes.position.count; i++) {
        vertices.push(wing.getVertexPosition(i, new Vector3()))
        const n = new Vector3().fromBufferAttribute(g.attributes.normal, i)
        for (const [j, attr] of g.morphAttributes.normal.entries())
          n.addScaledVector(delta.fromBufferAttribute(attr, i), wing.morphTargetInfluences[j])
        normals.push(n.normalize())
      }
      const idx = g.index.array
      for (let i = 0; i < idx.length; i += 3) {
        tri.set(vertices[idx[i]], vertices[idx[i + 1]], vertices[idx[i + 2]])
        assert.ok(tri.getArea() > 1e-6)
        tri.getNormal(normal)
        for (let j = 0; j < 3; j++) assert.ok(normal.dot(normals[idx[i + j]]) > 0)
      }
    }
  }
})

// Bake the live runner solver, including the belly, into portable glTF
// joints and tracks. Positions in the game are in independent link frames;
// an editor needs a common bind pose and parent-relative rotations.
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { characters } from '../public/characters.js'
import { createRig, strideRate } from '../public/runner-rig.js'
import { joints, upperLeg, upperArm } from '../public/runner-suit.js'

const output = resolve(process.argv[2] ?? 'dist/characters')
await mkdir(output, { recursive: true })

// GLTFExporter reads binary blobs with the browser FileReader API.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}

const parents = { hips: 'Root', chest: 'Root', helmet: 'chest', belly: 'chest' }
for (const side of ['L', 'R']) {
  for (const chain of [
    ['Root', 'thigh', 'shin', 'boot'],
    ['chest', 'arm', 'sleeve', 'palm', 'knuckles', 'tips'],
  ]) {
    for (let i = 1; i < chain.length; i++) parents[chain[i] + side] = chain[i - 1] + (i > 1 ? side : '')
  }
}
function readPose(rig) {
  const pose = {}
  for (const joint of rig.suit.skeleton.bones) {
    joint.updateMatrix()
    pose[joint.name] = joint.matrix.clone()
  }
  return pose
}

// Straighten the limbs while keeping the original end-effector offsets.
// For each blended vertex the two influencing joints now project it to
// exactly the same point in the common rest space.
function bindPose(pose) {
  const rest = { ...pose }
  for (const [side, s] of [
    ['L', -1],
    ['R', 1],
  ]) {
    for (const [first, second, length, tilt, tips] of [
      ['arm', 'sleeve', upperArm, 0.48, ['palm', 'knuckles', 'tips']],
      ['thigh', 'shin', upperLeg, 0.105, ['boot']],
    ]) {
      const start = first + side,
        end = second + side
      rest[start] = new T.Matrix4().makeRotationZ(s * tilt).copyPosition(pose[start])
      rest[end] = rest[start].clone().multiply(new T.Matrix4().makeTranslation(0, -length, 0))
      const delta = rest[end].clone().multiply(pose[end].clone().invert())
      for (const tip of tips) rest[tip + side] = delta.clone().multiply(pose[tip + side])
    }
  }
  return rest
}

function makeSkin(rig, rest) {
  const g = rig.suit.geometry.clone()
  const { position, normal, color, skinIndex, skinWeight } = g.attributes
  const inverse = rig.suit.skeleton.boneInverses
  const transforms = joints.map((name, i) => rest[name].clone().multiply(inverse[i]))
  const normalFrames = transforms.map((m) => new T.Matrix3().getNormalMatrix(m))
  const v = new T.Vector3()
  const rgb = new Float32Array(3 * position.count)
  for (let i = 0; i < position.count; i++) {
    const j = skinIndex.getX(i)
    v.fromBufferAttribute(position, i).applyMatrix4(transforms[j])
    position.setXYZ(i, v.x, v.y, v.z)
    v.fromBufferAttribute(normal, i).applyNormalMatrix(normalFrames[j])
    normal.setXYZ(i, v.x, v.y, v.z)
    v.fromBufferAttribute(color, i).toArray(rgb, i * 3)
    // Joint zero is the common ancestor in the exported hierarchy.
    skinIndex.setX(i, j + 1)
    if (skinWeight.getY(i)) skinIndex.setY(i, skinIndex.getY(i) + 1)
  }
  g.setAttribute('color', new T.BufferAttribute(rgb, 3))
  g.deleteAttribute('finish')
  g.rotateY(Math.PI)
  const surface = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.012 })
  surface.name = 'Satin'
  const mesh = new T.SkinnedMesh(g, surface)
  mesh.name = 'Body'
  return mesh
}

function applyPose(armature, pose) {
  const matrix = new T.Matrix4()
  for (const name of joints) {
    const joint = armature[name]
    const parent = pose[parents[name]]
    if (parent) matrix.copy(parent).invert().multiply(pose[name])
    else matrix.copy(pose[name])
    matrix.decompose(joint.position, joint.quaternion, joint.scale)
  }
}

const buildRig = () => createRig(0, { coat: 0xffffff, trim: 0xffffff }, new T.Group())

function motion(id, bones, name, speed, stop = false) {
  // A clip must not inherit the previous clip's gait phase or spring velocity.
  const rig = buildRig()
  const still = speed === 0
  const pose = { mode: still ? 'lobby' : 'walk', character: id, forward: 1 }
  const frames = still ? 1 : stop ? 120 : 48
  const dt = still ? 1 : stop ? 1 / 30 : 2 / (frames * strideRate(speed / 8.4))
  const samples = []
  // Warm the spring to avoid starting a looping walk with a stiff belly.
  for (let i = still ? 0 : -96; i <= frames; i++) {
    const t = i * dt
    rig.update(dt, stop && t >= 2.4 ? 0 : speed, 0, false, 0, t, pose)
    if (i < 0) continue
    applyPose(bones, readPose(rig))
    samples.push(
      Object.fromEntries(
        joints.map((key) => {
          const { position, quaternion, scale } = bones[key]
          return [
            key,
            { position: position.toArray(), quaternion: quaternion.toArray(), scale: scale.toArray() },
          ]
        }),
      ),
    )
  }
  if (!stop) samples[frames] = samples[0]
  const times = samples.map((_, i) => i * dt)
  const tracks = []
  for (const key of joints)
    for (const field of ['position', 'quaternion', 'scale']) {
      const values = samples.flatMap((sample) => sample[key][field])
      const Track = field === 'quaternion' ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack
      tracks.push(new Track(key + '.' + field, times, values).optimize())
    }
  return new T.AnimationClip(name, -1, tracks)
}

async function exportCharacter({ id, name }) {
  const rig = buildRig()
  rig.update(0, 0, 0, false, 0, 0, { character: id, mode: 'lobby' })
  const idle = readPose(rig),
    rest = bindPose(idle)
  const mesh = makeSkin(rig, rest)
  const bones = Object.fromEntries(
    ['Root', ...joints].map((key) => {
      const bone = new T.Bone()
      bone.name = key
      return [key, bone]
    }),
  )
  for (const child of joints) bones[parents[child]].add(bones[child])
  // glTF faces +Z. Rotate both the rest shape and its armature.
  bones.Root.rotation.y = Math.PI
  const scene = new T.Scene()
  scene.name = name
  scene.add(mesh, bones.Root)
  applyPose(bones, rest)
  scene.updateMatrixWorld(true)
  mesh.bind(new T.Skeleton([bones.Root, ...joints.map((key) => bones[key])]))
  const animations = [
    motion(id, bones, 'Stand', 0),
    motion(id, bones, 'Walk', 4),
    motion(id, bones, 'Run', 8.4),
    motion(id, bones, 'WalkStop', 4, true),
  ]
  applyPose(bones, idle)
  scene.updateMatrixWorld(true)
  const data = await new GLTFExporter().parseAsync(scene, { binary: true, animations })
  await writeFile(resolve(output, id + '.glb'), new Uint8Array(data))
  console.log(id, mesh.geometry.index.count / 3, 'triangles', data.byteLength, 'bytes')
}
for (const character of characters) await exportCharacter(character)

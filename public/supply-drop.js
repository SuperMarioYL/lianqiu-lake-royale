import * as T from 'three'
import { DROP_LAND, DROP_PERIOD } from './challenges.js'
import { dusk } from './daylight.js'
import { supplyTiers } from './supplies.js'
import { dropModels, nacelles, anchors, caseTop, hoistBase } from './drop-model.js'
import { beaconGeometry, beaconMaterial, placeBeacon, showBeacon } from './drop-beacon.js'

const { smoothstep } = T.MathUtils
const hover = 3.52,
  reelTime = 0.56,
  departure = 6

export function dropHeight(elapsed) {
  return 82 * Math.max(0, 1 - elapsed / DROP_LAND) ** 1.8
}

function model(name, near, far, metalness, nightTint) {
  const common = { vertexColors: true, transparent: true, side: T.DoubleSide, forceSinglePass: true }
  const shell = new T.MeshStandardMaterial({ ...common, metalness, roughness: 0.315 })
  const lamps = new T.MeshBasicMaterial({ ...common, depthWrite: false })
  const root = new T.Group()
  const body = new T.Mesh(near.body, shell)
  const glow = new T.Mesh(near.glow, lamps)
  root.name = name
  body.name = name + ' · 外壳'
  glow.name = name + ' · 灯带'
  glow.renderOrder = 2
  root.add(body, glow)
  function restyle(nextNear, nextFar, tint = nightTint) {
    const detailed = body.geometry === near.body
    near = nextNear
    far = nextFar
    nightTint = tint
    body.geometry = detailed ? near.body : far.body
    glow.geometry = near.glow
  }
  function show(distance, opacity, brightness) {
    root.visible = opacity > 0.002
    if (!root.visible) return
    const detail = distance < (body.geometry === near.body ? 39 : 34)
    body.geometry = detail ? near.body : far.body
    glow.visible = detail
    shell.opacity = lamps.opacity = opacity
    lamps.color.setScalar(brightness * (1.69 + 0.45 * dusk.value))
    shell.emissive.copy(nightTint).multiplyScalar(dusk.value)
  }
  return { root, shell, glow, restyle, show }
}

// A clear corridor along the hoist avoids a lateral sweep over the buildings.
// At handover the lines wind back into the belly before its vertical climb.
function aircraft(models) {
  const craft = model(
    '巡回空投 · 货运机',
    models.craftNear,
    models.craftFar,
    0.31,
    new T.Color(0.009, 0.016, 0.023),
  )
  const cables = new T.InstancedMesh(models.cables, craft.shell, anchors.length)
  cables.instanceMatrix.setUsage(T.DynamicDrawUsage)
  cables.boundingSphere = new T.Sphere(new T.Vector3(0, -0.5, 0), 1.08)
  const anchor = new T.Matrix4()
  let previousSkew
  function rig(scale, reel) {
    // The top sockets stay fixed. Shear the four unit lines so their lower
    // ends follow the lid anchors, then draw each back to its own socket.
    const skew = (1 - scale) * reel
    if (skew === previousSkew) return
    previousSkew = skew
    for (let i = 0; i < anchors.length; i++) {
      const [x, z] = anchors[i]
      anchor.makeTranslation(x, 0, z)
      anchor.elements[4] = x * skew
      anchor.elements[6] = z * skew
      cables.setMatrixAt(i, anchor)
    }
    cables.instanceMatrix.needsUpdate = true
    cables.boundingBox = null
  }
  cables.name = '巡回空投 · 吊缆'
  cables.position.y = hoistBase
  const rotors = new T.InstancedMesh(models.rotor, craft.shell, nacelles.length)
  rotors.name = '巡回空投 · 风扇'
  rotors.boundingSphere = new T.Sphere(new T.Vector3(), 2.1)
  rotors.instanceMatrix.setUsage(T.DynamicDrawUsage)
  craft.root.add(cables, rotors)
  const fan = new T.Object3D()
  function show(t, lift, radius, eye, scale) {
    if (t >= departure) {
      craft.root.visible = false
      return
    }
    const climb = Math.max(0, (t - reelTime) / (departure - reelTime))
    const center = hover + lift + 96 * climb ** 2
    const distance = Math.hypot(radius, eye - center)
    const clearance = Math.hypot(Math.max(0, radius - 1.87), Math.max(0, Math.abs(eye - center) - 0.38))
    const fade =
      smoothstep(clearance, 0.28, 1.55) *
      (1 - smoothstep(t, departure - 1.05, departure)) *
      (1 - smoothstep(distance, 265, 365))
    craft.root.position.y = center
    craft.show(distance, fade, 1 + 0.135 * Math.cos(t * 8.3))
    if (!craft.root.visible) return
    const top = caseTop * scale
    const inside = radius < 0.94 * Math.max(1, scale) && eye - lift > top - 0.28 && eye - lift < hover
    const reel = 1 - smoothstep(t, 0, reelTime)
    const length = (hover + hoistBase - top) * reel
    cables.visible = length > 0.01 && distance < 111 && !inside
    if (cables.visible) {
      cables.scale.y = length
      rig(scale, reel)
    }
    rotors.visible = craft.glow.visible
    if (!rotors.visible) return
    for (let index = 0; index < nacelles.length; index++) {
      const [x, z] = nacelles[index]
      fan.position.set(x, 0, z)
      fan.rotation.y = index * 0.74 + Math.sign(x * z) * t * 13.6
      fan.updateMatrix()
      rotors.setMatrixAt(index, fan.matrix)
    }
    rotors.instanceMatrix.needsUpdate = true
  }
  function restyle(next) {
    craft.restyle(next.craftNear, next.craftFar)
    rotors.geometry = next.rotor
  }
  return { root: craft.root, restyle, show }
}

function slot(id, scene, fleet) {
  const models = fleet.get('storage')
  const root = new T.Group()
  const craft = aircraft(models)
  const parcel = model('巡回空投 · 货箱', models.caseNear, models.caseFar, 0.364, models.skin.nightTint)
  const beacon = new T.Mesh(beaconGeometry(), beaconMaterial(id))
  root.name = '巡回空投 ' + (id + 1)
  const defaultYaw = 0.34 + id * 0.93
  root.rotation.y = defaultYaw
  root.visible = false
  beacon.name = '巡回空投 · 能量信标'
  beacon.renderOrder = 3
  root.add(craft.root, parcel.root, beacon)
  scene.add(root)
  const u = beacon.material.uniforms
  let placed = false,
    active
  function restyle(next) {
    const { skin } = next
    active = next
    root.userData.tier = skin.tier
    parcel.root.name = '巡回空投 · ' + skin.name
    parcel.restyle(next.caseNear, next.caseFar, skin.nightTint)
    craft.restyle(next)
    u.rank.value = skin.rank
    u.accent.value.copy(skin.accent)
  }
  function show(elapsed, camera, drop) {
    // Tier and location can rotate independently across epochs.
    const variant = fleet.get(drop.tier)
    const next = variant ?? models
    // Untiered tour recordings keep their original size and gold finish.
    const scale = variant?.skin.scale ?? 1
    if (next !== active) restyle(next)
    const yaw = drop.yaw ?? defaultYaw
    if (!placed || !root.position.equals(drop) || scale !== parcel.root.scale.x || yaw !== root.rotation.y) {
      root.rotation.y = yaw
      parcel.root.scale.setScalar(scale)
      beacon.scale.setScalar(scale)
      u.boxScale.value = scale
      root.position.copy(drop)
      u.padRadius.value = placeBeacon(beacon.geometry, drop, root.rotation.y, scale)
      placed = true
    }
    const t = elapsed - DROP_LAND
    const lift = dropHeight(elapsed)
    const eye = camera.position.y - drop.y
    const radius = Math.hypot(camera.position.x - drop.x, camera.position.z - drop.z)
    const distance = Math.hypot(radius, eye) / scale
    const unclaimed = drop.claimedAt == null
    const age = unclaimed ? -1 : Math.max(0, elapsed - drop.claimedAt)
    craft.show(t, lift, radius, eye, scale)
    // Keep the parcel available visually until its authoritative claim,
    // except when the camera is actually passing through the model.
    const side = next.skin.rank === 3 ? 0.89 : 0.73
    const localHeight = (eye - lift) / scale - 0.47
    const gap = Math.hypot(Math.max(0, radius / scale - side), Math.max(0, Math.abs(localHeight) - 0.47))
    const range = Math.hypot(radius / scale, localHeight)
    const fade = unclaimed ? smoothstep(gap, 0.17, 1.11) * (1 - smoothstep(range, 130, 205)) : 0
    parcel.root.position.y = lift
    parcel.show(range, fade, 1 + 0.109 * Math.sin(t * 3.64))
    const signal = (1 - smoothstep(distance, 185, 273)) * (1 - smoothstep(age, 1.08, 1.37))
    beacon.visible = signal > 0.002
    if (beacon.visible) {
      showBeacon(beacon.geometry, u.rank.value, distance, unclaimed)
      u.sinceLand.value = t
      u.sinceClaim.value = age
      u.rangeFx.value = distance
      u.opacity.value = signal
    }
    root.visible = parcel.root.visible || craft.root.visible || beacon.visible
  }
  return { root, show }
}

export function createSupplyDrops(scene) {
  const fleet = new Map(supplyTiers.map((tier) => [tier, dropModels(tier)]))
  const slots = Array.from({ length: 3 }, (_, id) => slot(id, scene, fleet))
  function clear() {
    for (const s of slots) s.root.visible = false
  }
  function update(elapsed, camera, drops) {
    clear()
    // The interpolated clock can lead a packet across the epoch boundary.
    // Only the next snapshot knows which sites to fly to.
    if (!drops || elapsed >= DROP_PERIOD) return
    for (const drop of drops) slots[drop.id]?.show(Math.max(0, elapsed), camera, drop)
  }
  return { update, clear }
}

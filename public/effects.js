import * as T from 'three'
import { createAurora } from './aurora-fx.js'
import { badgeMaterial, haloGeometry, haloMaterial, lampMaterial, moduleGeometry } from './ground-supply.js'
import { supplySpec, supplyTiers } from './supplies.js'
import { groundY, lootPoints } from './world.js'

const symbols = { shield: 0, med: 1, boost: 2 }
const white = new T.Color(0xffffff)
const styles = supplyTiers.map((tier) => {
  const spec = supplySpec(tier)
  const light = new T.Color(spec.color)
  return {
    light,
    paint: white.clone().lerp(light, 0.77),
    scale: spec.scale * 1.18,
    thickness: spec.rank === 1 ? 1.22 : spec.rank === 2 ? 0.82 : 0.68,
  }
})

function changing(count, size = 1) {
  return new T.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(T.DynamicDrawUsage)
}

// Upload the occupied prefix. A new frame can arrive before a previous
// version was consumed by the renderer, so replace any pending range.
function upload(attribute, count) {
  attribute.clearUpdateRanges()
  attribute.addUpdateRange(0, count * attribute.itemSize)
  attribute.needsUpdate = true
}

export function createEffects(scene, remoteOrigin) {
  function batch(name, geometry, material, size) {
    const mesh = new T.InstancedMesh(geometry, material, size)
    mesh.name = name
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.setColorAt(0, white)
    mesh.instanceColor.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.visible = false
    mesh.count = 0
    scene.add(mesh)
    return mesh
  }
  const count = lootPoints.length
  const modules = count * supplyTiers.length
  const { body, lamps } = moduleGeometry()
  const emblems = changing(modules)
  const stacks = changing(count, 4)
  const floorA = changing(count, 4),
    floorB = changing(count, 4)
  const icons = changing(count)
  const crates = batch(
    '地面补给 · 机身',
    body,
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.39,
      metalness: 0.29,
    }),
    modules,
  )
  const rims = batch('地面补给 · 灯带', lamps.setAttribute('emblem', emblems), lampMaterial(), modules)
  rims.instanceMatrix = crates.instanceMatrix
  const disc = haloGeometry()
    .setAttribute('stack', stacks)
    .setAttribute('floorA', floorA)
    .setAttribute('floorB', floorB)
  const halo = batch('地面补给 · 投影', disc, haloMaterial(), count)
  const badges = batch(
    '地面补给 · 标记',
    new T.PlaneGeometry().setAttribute('symbol', icons),
    badgeMaterial(),
    count,
  )
  badges.renderOrder = 2
  const aurora = createAurora(scene, remoteOrigin)
  const batches = [crates, rims, halo, badges]
  const transform = new T.Object3D()
  const sites = new Array(count)

  // Terrain is static. Sample the eight rays at the luminous ring only
  // when a site first comes into view or changes position or size.
  function siteAt(id, x, z, scale) {
    const cached = sites[id]
    if (cached && cached.x === x && cached.z === z && cached.scale === scale) return cached
    const y = groundY(x, z)
    const ring = 0.72
    const rays = disc.attributes.position
    const heights = Array.from({ length: 8 }, (_, j) => {
      const a = x + rays.getX(j + 1) * ring * scale
      const b = z + rays.getY(j + 1) * ring * scale
      return (groundY(a, b) - y) / ring
    })
    const site = { x, z, y, scale, first: heights.slice(0, 4), last: heights.slice(4) }
    sites[id] = site
    return site
  }

  function update(dt, time, items, camera, origin = null) {
    crates.count = halo.count = 0
    for (const { x, z, kind, id, tier } of items) {
      if (halo.count === count) break
      const dist2 = (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2
      if (dist2 > 100 ** 2 || !Object.hasOwn(symbols, kind)) continue
      const { rank } = supplySpec(tier)
      const { scale, thickness, light, paint } = styles[rank - 1]
      // Higher tiers grant a bundle. Show their tier insignia instead of
      // advertising only one of the three benefits.
      const icon = rank === 1 ? symbols[kind] : rank === 2 ? 3 : 4
      const site = siteAt(id, x, z, scale)
      const phase = time * 2.36 + id
      const halfHeight = scale * thickness * 0.134
      const lift = 0.26 + 0.075 * scale + halfHeight + 0.047 * Math.sin(phase)
      const spacing = scale * ((rank === 2 ? 0.325 : 0.27) + 0.025 * Math.sin(1.3 * phase))
      const yaw = time * 0.49 + id
      for (let layer = 0; layer < rank; layer++) {
        const slot = crates.count++
        const chip = rank === 2 && layer === 1
        transform.scale.set(scale * (chip ? 0.66 : 1), scale * thickness, scale * (chip ? 0.93 : 1))
        transform.position.set(x, site.y + lift + layer * spacing, z)
        transform.rotation.y = yaw + layer * 0.032 * Math.sin(phase)
        transform.updateMatrix()
        crates.setMatrixAt(slot, transform.matrix)
        crates.setColorAt(slot, paint)
        rims.setColorAt(slot, light)
        emblems.setX(slot, icon)
      }
      const i = halo.count++
      floorA.set(site.first, i * 4)
      floorB.set(site.last, i * 4)
      transform.matrix.makeScale(scale, 1, scale).setPosition(x, site.y + 0.046, z)
      halo.setMatrixAt(i, transform.matrix)
      halo.setColorAt(i, light)
      stacks.setXYZW(i, rank, lift - 0.046, spacing, phase)
      const top = site.y + lift + (rank - 1) * spacing + halfHeight
      transform.matrix.makeScale(scale, scale, scale).setPosition(x, top + 0.084, z)
      badges.setMatrixAt(i, transform.matrix)
      badges.setColorAt(i, light)
      icons.setX(i, icon)
    }
    rims.count = crates.count
    badges.count = halo.count
    if (halo.count) {
      upload(emblems, rims.count)
      upload(icons, badges.count)
      upload(stacks, halo.count)
      upload(floorA, halo.count)
      upload(floorB, halo.count)
    }
    for (const mesh of batches) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      if (mesh !== rims) upload(mesh.instanceMatrix, mesh.count)
      upload(mesh.instanceColor, mesh.count)
    }
    aurora.update(dt, time, origin)
  }
  return { event: aurora.event, demo: aurora.demo, clear: aurora.clear, update }
}

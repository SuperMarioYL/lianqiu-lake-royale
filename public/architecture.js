import * as THREE from 'three'
import { facadeMaterials, signUV, wallLighting } from './facades.js'

import { buildPavilion, crown, pavilionMaterials } from './pavilions.js'
import { bayMaterial, trimLights, terraceBlock } from './terraces.js'
import { buildingLevel } from './terrain.js'
import { gardenRoof, parkHall } from './east-terrace.js'

const bronze = 0xe7ad5d,
  charcoal = 0x1b2935
const axes = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
]
const palette = new Map()

// Bake quads straight into one indexed mesh per material per city block.
// Each elevation is drawn in its own frame: +x to the right, +z outward.
export class Block {
  constructor(materials) {
    this.materials = materials
    this.batches = {}
    this.offsetY = 0
  }

  face(i) {
    this.axis = axes[i]
  }

  quad(material, color, a, b, c, d, uv = [0, 0, 1, 1], wash) {
    let batch = this.batches[material]
    if (!batch) {
      // Metal and plain trim use a two-byte lighting gradient in place
      // of texture UVs. Scanned masonry needs both vertex streams.
      const surface = this.materials?.[material]
      const uvs = surface?.userData?.wallLighting && !surface.map ? null : []
      batch = this.batches[material] = { positions: [], colors: [], uvs, indices: [] }
    }
    const { positions, colors, uvs, indices } = batch
    const base = positions.length / 3
    // Two intensities (copper, warm white) at each end of a washed face.
    // Keep the construction data sparse until the whole block is batched.
    if (wash) (batch.washes ??= []).push(base, wash)
    const [cos, sin] = this.axis
    if (!palette.has(color)) palette.set(color, new THREE.Color(color))
    const tint = palette.get(color)
    // Darken the bottom of the plinth without requiring a screen-space AO pass.
    const contact = c[1] < 2 ? 0.56 : 0.86
    for (const [x, y, z] of d === c ? [a, b, c] : [a, b, c, d]) {
      positions.push(this.x + cos * x + sin * z, y + this.offsetY, this.z + cos * z - sin * x)
      const shade = y < 0.01 ? contact : 1
      colors.push(tint.r * shade, tint.g * shade, tint.b * shade)
      if (material === 'bays') (batch.site ??= []).push(this.lotIndex, this.topStorey)
    }
    if (uvs) {
      if (uv.length === 4) {
        const [u, v, u2, v2] = uv
        uvs.push(u, v, u2, v, d === c ? (u + u2) / 2 : u2, v2)
        if (d !== c) uvs.push(u, v2)
      } else uvs.push(...uv)
    }
    indices.push(base, base + 1, base + 2)
    if (d !== c) {
      indices.push(base, base + 2, base + 3)
    }
  }

  panel(x, y, z, w, h, color, material = 'trim', uv) {
    const l = x - w / 2,
      r = x + w / 2,
      low = y - h / 2,
      top = y + h / 2
    this.quad(material, color, [l, low, z], [r, low, z], [r, top, z], [l, top, z], uv)
  }

  box(x, y, z, w, h, d, color, material = 'trim', profile = 'full', wash) {
    const l = x - w / 2,
      r = x + w / 2
    const low = y - h / 2,
      top = y + h / 2,
      f = z + d / 2,
      b = z - d / 2
    const tile = material === 'stone' ? 4.8 : 2.25
    const fa = [l, low, f],
      fb = [r, low, f],
      fc = [r, top, f],
      fd = [l, top, f]
    const ba = [l, low, b],
      bb = [r, low, b],
      bc = [r, top, b],
      bd = [l, top, b]
    const frontUV = [0, 0, w / tile, h / tile]
    const sideUV = [0, 0, d / tile, h / tile]
    this.quad(material, color, fa, fb, fc, fd, frontUV, wash?.front)
    if (profile === 'full') this.quad(material, color, bb, ba, bd, bc, frontUV)
    this.quad(material, color, ba, fa, fd, bd, sideUV, wash?.side)
    this.quad(material, color, fb, bb, bc, fc, sideUV, wash?.side)
    if (profile !== 'post') {
      this.quad(material, color, fd, fc, bc, bd, [0, 0, w / tile, d / tile])
      if (low > 0.001) this.quad(material, color, ba, bb, fb, fa, [0, 0, w / tile, d / tile])
    }
  }

  // An applied moulding is always seated against the wall at z.
  trim(x, y, z, w, h, depth, color, material) {
    this.box(x, y, z + depth * 0.5, w, h, depth, color, material, 'trim')
  }

  // Both end caps are concealed by the elements the post joins.
  post(x, y, z, w, h, depth, color, material, wash) {
    this.box(x, y, z + depth * 0.5, w, h, depth, color, material, 'post', wash)
  }

  pane(x, y, z, w, h, variant, color = 0xffffff) {
    const col = variant % 4,
      row = (variant >> 2) % 2
    this.panel(x, y, z, w, h, color, 'glass', [
      (col + 0.01) / 4,
      (1.01 - row) / 4,
      (col + 0.99) / 4,
      (1.99 - row) / 4,
    ])
  }

  addTo(group, materials = this.materials) {
    for (const [name, { positions, uvs, colors, indices, site, washes }] of Object.entries(this.batches)) {
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      // Pack once. Uint8BufferAttribute would copy an already typed array.
      const packed = new Uint8Array(colors.length)
      for (let i = 0; i < colors.length; i++) packed[i] = Math.round(colors[i] * 255)
      geo.setAttribute('color', new THREE.BufferAttribute(packed, 3, true))
      const material = materials[name]
      if (uvs) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
      if (material?.userData?.wallLighting) {
        const light = new Uint8Array((positions.length / 3) * 2)
        for (let i = 0; i < (washes?.length ?? 0); i += 2) {
          const offset = washes[i] * 2
          const [a, b, c, d] = washes[i + 1]
          light[offset] = light[offset + 2] = Math.round(a * 255)
          light[offset + 1] = light[offset + 3] = Math.round(b * 255)
          light[offset + 4] = light[offset + 6] = Math.round(c * 255)
          light[offset + 5] = light[offset + 7] = Math.round(d * 255)
        }
        geo.setAttribute('wash', new THREE.BufferAttribute(light, 2, true))
      }
      if (site) geo.setAttribute('roomSite', new THREE.Uint16BufferAttribute(site, 2))
      geo.setIndex(indices)
      geo.computeVertexNormals()
      const mesh = new THREE.Mesh(geo, material)
      mesh.name = 'campus-' + name
      mesh.castShadow = mesh.receiveShadow = !['glass', 'sign', 'light', 'balustrade'].includes(name)
      group.add(mesh)
    }
  }
}

function entrance(b, x, z, width, style) {
  const w = Math.min(width, 3.9),
    h = 2.56
  b.box(x, h / 2, z + 0.055, w, h, 0.14, charcoal)
  for (const sign of [-1, 1]) {
    b.pane(x + sign * w * 0.234, 1.27, z + 0.135, w * 0.445, 2.33, 0)
    b.box(x + sign * 0.12, 1.14, z + 0.19, 0.04, 0.63, 0.08, bronze)
    b.box(x + sign * w * 0.5, 1.37, z + 0.11, 0.14, 2.74, 0.24, bronze)
  }
  b.box(x, 2.79, z + 0.56, w + 0.58, 0.16, 1.45, charcoal)
  b.panel(x, 2.778, z + 1.29, w + 0.44, 0.045, 0xffe8aa, 'light')
  b.box(x, 2.89, z + 0.56, w + 0.62, 0.048, 1.49, 0x988469, 'metal')
  b.panel(x, 2.37, z + 0.149, w * 0.88, 0.45, 0xffffff, 'sign', signUV(style))
}

// Continue a bay's room coordinates into the fanlight, or use the shared
// pane atlas for the pavilions that draw their own door and window panels.
function arch(b, x, y, z, width, rise, frame, tint, segments, bay) {
  const radius = width / 2,
    depth = 0.145,
    trim = Math.min(width * 0.064, 0.155)
  const center = [x, y, z]
  const point = (a, t, dz) => [x + Math.cos(a) * (radius + t), y + Math.sin(a) * (rise + t), z + dz]
  const origin = bay ? [bay.u + 0.5, bay.v] : [0.125, 0.265]
  const uv = (a) => [
    origin[0] + (bay ? 0.5 : 0.121) * Math.cos(a),
    origin[1] + (bay ? bay.rise : 0.21) * Math.sin(a),
  ]
  for (let k = 0; k < segments; k++) {
    const a = (k * Math.PI) / segments,
      end = ((k + 1) * Math.PI) / segments
    const p = point(a, 0, 0),
      q = point(end, 0, 0)
    const inner = point(a, 0, depth),
      next = point(end, 0, depth)
    const outer = point(a, trim, -0.027),
      edge = point(end, trim, -0.027)
    b.quad(bay ? 'bays' : 'glass', tint, center, p, q, q, [...origin, ...uv(a), ...uv(end)])
    b.quad('trim', frame, inner, outer, edge, next)
    b.quad('trim', 0x604d3b, q, p, inner, next)
  }
  b.trim(x, y + rise + trim * 0.53, z, trim * 1.6, trim * 1.5, depth + 0.047, frame)
}

export async function buildArchitecture(scene, buildings, checkpoint) {
  const group = new THREE.Group()
  group.name = 'campus'
  const materials = {
    ...facadeMaterials(scene.background),
    ...pavilionMaterials(),
    bays: bayMaterial(),
    light: trimLights(),
  }
  for (const material of [materials.metal, materials.trim, materials.stone]) wallLighting(material)
  const blocks = new Map()
  for (const [seed, building] of buildings.entries()) {
    await checkpoint()
    if (building.custom && !['arcstation', 'gables', 'shell', 'rotunda'].includes(building.style)) continue
    const { x, z } = building
    const key = Math.round(x / 184) + ':' + Math.round(z / 184)
    if (!blocks.has(key)) blocks.set(key, new Block(materials))
    const block = blocks.get(key)
    block.x = x
    block.z = z
    block.offsetY = buildingLevel(building)
    block.lotIndex = building.index ?? seed
    block.topStorey = Math.max(1, Math.round(building.h / 4) - 1)
    block.face(0)
    if (building.style === 'parkHall') {
      parkHall(block, building)
      continue
    }
    if (building.style === 'gardenroof') {
      gardenRoof(block, building)
      continue
    }
    if (buildPavilion(block, building, entrance, arch)) continue
    terraceBlock(block, building, block.lotIndex, entrance, arch)
    crown(block, building)
  }
  for (const block of blocks.values()) {
    block.addTo(group)
    await checkpoint()
  }
  scene.add(group)
  return group
}

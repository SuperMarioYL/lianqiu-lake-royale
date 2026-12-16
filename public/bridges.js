import { buildNorthArch } from './north-arch-model.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { moonBridge, moonPassages, slabDepth } from './viaduct.js'
import { approachSpans } from './viaduct-model.js'
import { bridges, bridgeZ, bridgeHeight, deckBounds } from './lake.js'
import { bridgeFinish, coat, runningSurface } from './bridge-finishes.js'

const V = T.Vector3
const sides = [-1, 1]
const up = new V(0, 1, 0)
const porcelain = 0xf4f5f1
const graphite = 0x384f5d
const nickel = 0xa8b7bf
const gold = 0xb0905c
const dark = [0, 0, 0]
const pearl = [0.48, 0.69, 0.98]
const amber = [1.44, 0.71, 0.19]
const violet = [1.33, 0.51, 2.62]
const warmWhite = [1.68, 1.39, 0.99]
const dim = (rgb, intensity) => rgb.map((v) => v * intensity)

// Batch by finish and by crossing so each bridge can be culled independently.
class Steelwork {
  solids = []
  panes = []
  cameraParts = []
  coatings = new Map()
  part = new T.Object3D()

  add(geometry, color, wash, frame = this.part) {
    if (frame) {
      frame.updateMatrix()
      geometry.applyMatrix4(frame.matrix)
    }
    geometry.deleteAttribute('uv')
    const tint = new T.Color(color)
    const colors = new T.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3)
    const emission = new T.BufferAttribute(new Float32Array(colors.array.length), 3)
    for (let i = 0; i < colors.count; i++) {
      colors.setXYZ(i, tint.r, tint.g, tint.b)
      emission.setXYZ(i, ...wash)
    }
    geometry.setAttribute('color', colors)
    geometry.setAttribute('wash', emission)
    this.solids.push(geometry)
    return geometry
  }

  box(color, x, y, z, w, h, d, wash = dark) {
    this.part.position.set(x, y, z)
    this.part.quaternion.identity()
    this.part.scale.set(w, h, d)
    return this.add(new T.BoxGeometry(1, 1, 1, w > 3 ? Math.ceil(w) : 1), color, wash)
  }

  rod(color, a, b, radius, segments = 1, wash = dark) {
    const axis = new V().subVectors(b, a)
    this.part.position.lerpVectors(a, b, 0.5)
    this.part.scale.set(radius, axis.length(), radius)
    this.part.quaternion.setFromUnitVectors(up, axis.normalize())
    return this.add(new T.CylinderGeometry(1, 1, 1, 8, segments), color, wash)
  }

  stay(foot, head, radius) {
    const cable = this.rod(0x53616b, foot, head, radius, 1, dim(pearl, 0.027))
    this.coatings.set(cable, coat.cable)
    for (const [a, b] of [
      [foot, head],
      [head, foot],
    ]) {
      const axis = new V().subVectors(b, a).normalize()
      const along = (s) => a.clone().addScaledVector(axis, s)
      this.rod(graphite, a, along(0.25), radius * 2.6)
      this.rod(nickel, along(0.21), along(0.63), radius * 2.1)
      this.rod(gold, along(0.39), along(0.45), radius * 2.4)
    }
  }

  // The last two entries at each corner are the day finish of the outgoing
  // face and the incident light at the corner. The latter blends across plates.
  ribbon(path, profile, count) {
    const positions = [],
      colors = [],
      wash = [],
      indices = []
    const stride = 2 * profile.length
    const tint = new T.Color()
    for (let i = 0; i <= count; i++) {
      const t = i / count
      const p = path(t)
      const tangent = path(t + 0.0001)
        .center.sub(path(t - 0.0001).center)
        .normalize()
      const normal = new V(-tangent.y, tangent.x, 0).normalize()
      const side = new V().crossVectors(tangent, normal)
      for (let j = 0; j < profile.length; j++) {
        const at = positions.length / 3
        tint.set(profile[j][2])
        for (const [y, z, , light] of [profile[j], profile[(j + 1) % profile.length]]) {
          const v = p.center
            .clone()
            .addScaledVector(normal, y * p.h)
            .addScaledVector(side, z * p.w)
          positions.push(v.x, v.y, v.z)
          colors.push(tint.r, tint.g, tint.b)
          wash.push(...light)
        }
        if (i) {
          const prev = at - stride
          indices.push(prev, at, at + 1, prev, at + 1, prev + 1)
        }
      }
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.setAttribute('wash', new T.Float32BufferAttribute(wash, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    this.solids.push(geometry)
    return geometry
  }

  arch(path, panels, moon = false) {
    const base = moon ? 0x173765 : 0xfffffb
    const bevel = moon ? 0x294970 : 0xf8f9f9
    const lip = moon ? 0x102341 : 0xdce2e6
    const glass = moon ? 0x37517a : 0xeef2f4
    const soffit = moon ? 0x122a48 : 0xcbd5da
    const light = moon ? violet : warmWhite
    const halo = dim(light, 0.63)
    const rim = moon ? [0.82, 0.64, 1.68] : dim(warmWhite, 0.78)
    const face = dim(light, moon ? 0.24 : 0.19)
    const led = dim(light, 1.34)
    const paint = moon ? coat.navy : coat.white
    // The diffuser sits below the plate. Give both faces the same lighting
    // profile so the coloured edge is visible from either end of the lake.
    const profile = [
      [-0.72, 1, lip, halo],
      [-0.65, 0.974, glass, led],
      [-0.51, 0.974, lip, led],
      [-0.45, 1, base, halo],
      [0.55, 1, bevel, face],
      [0.79, 0.95, bevel, rim],
      [1, 0.66, base, dim(light, 0.15)],
      [1, -0.66, bevel, dim(light, 0.15)],
      [0.79, -0.95, bevel, rim],
      [0.55, -1, base, face],
      [-0.45, -1, lip, halo],
      [-0.51, -0.974, glass, led],
      [-0.65, -0.974, lip, led],
      [-0.72, -1, soffit, halo],
      [-1, -0.62, soffit, dim(light, 0.26)],
      [-1, 0.62, soffit, dim(light, 0.26)],
    ]
    this.coatings.set(this.ribbon(path, profile, panels * 5), paint)
    for (let i = 1; i < panels; i++) {
      const seam = (t) => {
        const part = path((i + (t - 0.5) * 0.008) / panels)
        part.h += 0.005
        part.w += 0.005
        return part
      }
      const joint = this.ribbon(
        seam,
        profile.map(([y, z, , glow]) => [y, z, moon ? 0x102139 : 0xc9ccca, dim(glow, 0.61)]),
        1,
      )
      this.coatings.set(joint, paint)
    }
  }

  finish(group, span, blockers) {
    const combine = (parts) => {
      const geometry = mergeGeometries(parts)
      if (span.bend || span === moonBridge) {
        const points = geometry.attributes.position
        for (let j = 0; j < points.count; j++) {
          const x = span.x + points.getX(j)
          points.setZ(j, points.getZ(j) + bridgeZ(span, x) - span.z)
        }
        geometry.computeVertexNormals()
      }
      return geometry
    }
    const add = (parts, material, solid) => {
      const mesh = new T.Mesh(combine(parts), material)
      if (solid && this.coatings.size) {
        // Keep the original triangle order, including the camera occluders.
        const paint = new Uint8Array(mesh.geometry.attributes.position.count)
        let offset = 0
        for (const part of parts) {
          const end = offset + part.attributes.position.count
          if (this.coatings.has(part)) paint.fill(this.coatings.get(part), offset, end)
          offset = end
        }
        mesh.geometry.setAttribute('coating', new T.BufferAttribute(paint, 1))
      }
      mesh.name = span.name + (solid ? ' · 桥体' : ' · 玻璃')
      mesh.castShadow = mesh.receiveShadow = solid
      group.add(mesh)
    }
    add(this.solids, bridgeFinish(this.coatings.size > 0), true)
    add(
      this.panes,
      new T.MeshStandardMaterial({
        color: 0x91b5bf,
        roughness: 0.12,
        metalness: 0.32,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: T.DoubleSide,
        forceSinglePass: true,
      }),
      false,
    )
    // The shoulders project beyond the rails. Keep their curved triangles
    // available to the trailing lens without drawing these meshes again.
    for (const parts of this.cameraParts) {
      const geometry = combine(parts)
      geometry.computeBoundingBox()
      const blocker = new T.Mesh(geometry, new T.MeshBasicMaterial({ side: T.DoubleSide }))
      blocker.position.copy(group.position)
      blocker.updateMatrixWorld()
      blockers.push(blocker)
    }
  }
}

function deck(parts, span, elevation, stone) {
  const { from, to } = deckBounds(span)
  const w = to - from,
    d = span.d
  const middle = (from + to) / 2 - span.x
  const edge = d / 2
  const clear = w - 2 * (span.landing ?? 5)
  const lamp = stone ? amber : span.bend ? dim(warmWhite, 0.76) : dim(pearl, 1.22)
  const beam = stone ? 0xe7d3b4 : porcelain
  const railColor = stone ? 0xb59a6d : nickel
  parts.box(stone ? 0x90836f : 0x83949f, middle, -(slabDepth + 0.006) / 2, 0, w, slabDepth - 0.006, d - 0.64)
  for (const s of sides) {
    const z = edge * s
    const fascia = parts.box(beam, middle, -0.14, z - 0.18 * s, w, 0.312, 0.44, dim(lamp, 0.12))
    const coping = parts.box(stone ? 0xbe9c6a : 0xd5dfe5, middle, -0.345, z - 0.295 * s, w, 0.11, 0.29)
    if (!stone) {
      parts.coatings.set(fascia, coat.white)
      parts.coatings.set(coping, coat.white)
    }
    parts.box(graphite, middle, -0.26, z + 0.024 * s, w, 0.045, 0.059)
    parts.box(0xf7e8c7, middle, -0.206, z + 0.038 * s, w, 0.046, 0.036, lamp)
    // The bearing cap meets the end diaphragm below the surface.
    const abutment = s < 0 ? moonPassages[0].to + 0.69 : moonPassages[1].from - 0.69
    const end = span === moonBridge ? abutment : s * (span.w / 2 - 5)
    parts.box(graphite, end, 0.022, 0, 0.152, 0.012, d - 0.6)
    for (const k of sides) parts.box(nickel, end + k * 0.043, 0.029, 0, 0.032, 0.007, d - 0.6)
    const footing = elevation(end) + 1.4
    if (span === moonBridge) {
      for (const side of sides) {
        const base = new V(end, -footing, side * (edge - 1.33))
        const top = new V(end, -0.34, base.z)
        parts.rod(0xe5e2d9, base, top, 0.53)
        parts.rod(porcelain, top.clone().setY(-0.68), top, 0.69)
      }
    } else parts.box(0x79848a, end, -footing / 2 - 0.12, 0, 0.74, footing, d - 0.31)
    parts.box(beam, end, -0.284, 0, 0.91, 0.29, d + 0.08)

    const rail = z - s * 0.11
    parts.box(railColor, middle, 0.107, rail, clear, 0.146, 0.114)
    parts.box(graphite, middle, 0.902, rail, clear, 0.07, 0.108)
    parts.box(0xefd6a0, middle, 0.851, rail, clear, 0.032, 0.069, dim(amber, 0.64))
    parts.rod(
      railColor,
      new V(middle - clear / 2, 0.925, rail),
      new V(middle + clear / 2, 0.925, rail),
      0.038,
      clear,
    )
    const panels = Math.round(clear / 1.65)
    const pitch = clear / panels
    for (let k = 0; k <= panels; k++) {
      const x = middle + k * pitch - clear / 2
      const post = k === 0 || k === panels
      parts.box(post ? graphite : railColor, x, 0.475, rail, post ? 0.18 : 0.045, 0.871, 0.109)
      parts.box(graphite, x, 0.103, rail, 0.16, 0.164, 0.155)
      parts.box(post ? gold : porcelain, x, 0.867, rail, post ? 0.19 : 0.063, 0.097, 0.122)
      parts.box(beam, x, 0.035, rail, 0.25, 0.043, 0.191)
      if (k % 4 === 0) {
        parts.box(graphite, x, 0.438, rail, 0.15, 0.292, 0.15)
        parts.box(0xf7e5bd, x, 0.452, rail, 0.091, 0.184, 0.166, amber)
        parts.box(railColor, x, 0.557, rail, 0.17, 0.052, 0.175)
      }
      if (k < panels) {
        const pane = new T.PlaneGeometry(pitch - 0.067, 0.675, 2)
        pane.translate(x + pitch / 2, 0.512, rail)
        parts.panes.push(pane)
      }
    }
  }
  // Deform deck fittings before adding the free-standing ribs and cables.
  for (const geometry of [...parts.solids, ...parts.panes]) {
    const attr = geometry.attributes.position
    for (let i = 0; i < attr.count; i++) attr.setY(i, attr.getY(i) + elevation(attr.getX(i)))
    geometry.computeVertexNormals()
  }
}

function bearing(parts, x, y, z, edge) {
  const centre = ((edge - 0.61 + Math.abs(z) + 0.97) / 2) * Math.sign(z)
  const depth = Math.abs(z) + 1.58 - edge
  const cap = y - 0.45
  parts.box(0x7d8b94, x, (cap - 1.5) / 2, z, 2.12, cap + 1.5, 1.89)
  parts.box(nickel, x, y - 0.27, centre, 2.25, 0.41, depth)
  parts.box(graphite, x, y - 0.059, z, 1.86, 0.096, 1.6)
  parts.box(porcelain, x, y + 0.011, z, 1.96, 0.072, 1.7)
  for (const end of sides) {
    parts.box(0xd7dce2, x + end * 0.88, y + 0.077, z, 0.14, 0.094, 1.52)
    parts.box(0xc9d9e8, x + end * 0.88, y + 0.124, z, 0.062, 0.026, 1.2, pearl)
  }
}

function singleArch(parts, { d }, elevation) {
  const edge = d / 2
  const z = edge + 0.29
  const radius = 32.25
  const centerY = -7.9
  const angle = Math.acos((-1.68 - centerY) / radius)
  const path = (t) => {
    const a = (2 * t - 1) * angle
    return {
      center: new V(radius * Math.sin(a), centerY + radius * Math.cos(a), z),
      h: 0.66 + 0.36 * (2 * t - 1) ** 2,
      w: 0.59,
    }
  }
  parts.arch(path, 28, true)
  // The deck remains a thin slab over each path. Only the portions beyond
  // the two portals have full-height cheek walls and a filled embankment.
  for (const [a, b] of [
    [-80, moonPassages[0].from],
    [moonPassages[1].to, 80],
  ]) {
    const wall = parts.box(0xd2d6d8, (a + b) / 2, 0, 0, b - a, 1, d - 0.64)
    const p = wall.attributes.position
    for (let i = 0; i < p.count; i++)
      p.setY(i, p.getY(i) > 0 ? elevation(p.getX(i)) - slabDepth + 0.014 : -0.59)
  }
  for (const s of sides) {
    const x0 = 30.87 * s
    parts.rod(0x193459, new V(x0, -1.4, z), new V(x0, -0.07, z), 1.48)
    parts.rod(0x294875, new V(x0, -0.12, z), new V(x0, 0.07, z), 1.52)
    parts.rod(0x324f78, new V(x0, 0.04, z), new V(x0, 0.16, z), 1.34, 1, dim(violet, 0.14))
    // Stagger the two fans in depth. Each cable meets the inner radius,
    // including the change of section towards the springings.
    for (const [foot, head] of [
      [-16.64, 5.97],
      [0.81, 18],
      [15.09, 25.53],
    ]) {
      const x = s * head
      const lane = z + 0.146 * s
      const base = elevation(foot * s)
      const h = 0.66 + 0.36 * (Math.asin(x / radius) / angle) ** 2
      const y = centerY + Math.sqrt((radius - h + 0.12) ** 2 - x * x)
      parts.box(0xe7eced, foot * s, base - 0.071, lane, 0.76, 0.398, 1.04)
      parts.box(graphite, foot * s, base + 0.153, lane, 0.338, 0.11, 0.373)
      parts.stay(new V(foot * s, base + 0.154, lane), new V(x, y, lane), 0.071)
    }
  }
}

function twinArch(parts, { d }, elevation) {
  const edge = d / 2
  const y = (x) => 29.95 - 32.68 * (x / 59.27) ** 2
  for (const s of sides) {
    const z = (height) => s * (edge + 0.55 - 0.00393 * Math.max(height, 0) ** 2)
    const point = (x) => new V(x, y(x), z(y(x)))
    parts.arch(
      (t) => ({
        center: point(59.27 * (2 * t - 1)),
        h: 0.89 + 0.28 * (2 * t - 1) ** 4,
        w: 0.64,
      }),
      32,
    )
    for (const end of sides) {
      // Return wings leave the main rib at a tangent and land on the abutment.
      const endY = elevation(70 * end) + 0.16
      const shoulder = new T.CubicBezierCurve3(
        point(17),
        point(17).add(new V(25, -7.9, 1.69 * s)),
        new V(61.8, endY + 1.33, z(endY + 1.33)),
        new V(70, endY, z(endY)),
      )
      const wing = parts.ribbon(
        (t) => {
          const p = shoulder.getPoint(end === 1 ? t : 1 - t)
          p.x *= end
          return { center: p, h: 0.59, w: 0.49 }
        },
        [
          [-0.68, 1, porcelain, dim(warmWhite, 0.55)],
          [0.69, 1, 0xffffff, dim(warmWhite, 0.15)],
          [1, 0.7, 0xf9fafb, dim(warmWhite, 0.36)],
          [1, -0.7, 0xffffff, dim(warmWhite, 0.36)],
          [0.69, -1, porcelain, dim(warmWhite, 0.15)],
          [-0.68, -1, 0xd8dfe5, dim(warmWhite, 0.55)],
          [-1, -0.7, 0xc6d1d8, dim(warmWhite, 0.16)],
          [-1, 0.7, 0xd8dfe5, dim(warmWhite, 0.16)],
        ],
        58,
      )
      parts.coatings.set(wing, coat.white)
      // Keep the main arch unaltered. Its intersection with the raised
      // pavement shifts towards the centre, along with the two bearings.
      const height = elevation(55.3 * end)
      const foot = 59.27 * Math.sqrt((29.95 - height) / 32.68)
      bearing(parts, end * foot, height, z(height), edge)
      const pier = parts.box(porcelain, end * 70, endY - 0.01, z(endY), 1.1, 1.35, 1.55)
      const cap = parts.box(nickel, end * 70, endY + 0.63, z(endY), 1.2, 0.125, 1.6)
      parts.cameraParts.push([wing, pier, cap])
    }
    for (let i = -6; i <= 6; i++) {
      const x = i * 8
      const height = y(x)
      const head = new V(x, height - 0.76, z(height - 0.76))
      const foot = new V(x, elevation(x) + 0.11, s * (edge + 0.27))
      parts.box(0xd2dce0, x, foot.y - 0.181, foot.z, 0.75, 0.396, 0.95)
      parts.stay(foot, head, 0.061)
    }
  }
}

// Open spandrels. Two slender ribbons spring independently from each pier,
// tied across the width below the road. There is no wall behind the arcs.
function arcade(parts, { w, d }, elevation) {
  const pitch = (w - 10) / 7
  const radius = pitch / 2 - 0.24
  const side = d / 2 - 0.39
  const glow = dim(amber, 0.22)
  const edge = dim(amber, 0.66)
  const profile = [
    [-0.74, 1, 0xc5a16b, glow],
    [-0.53, 1, 0xffe9b4, amber],
    [-0.21, 1, 0xf5dcad, amber],
    [0.69, 1, 0xffeec9, glow],
    [1, 0.78, 0xc0a170, edge],
    [1, -0.78, 0xfce8c3, edge],
    [0.69, -1, 0xe3c696, glow],
    [-0.21, -1, 0xffe9b4, amber],
    [-0.53, -1, 0xc5a16b, amber],
    [-0.74, -1, 0xb89964, glow],
    [-1, -0.75, 0x998263, glow],
    [-1, 0.75, 0xc7a36e, glow],
  ]
  for (let i = -3; i <= 3; i++) {
    const center = i * pitch
    // A full-depth section folds into itself on the tight return of the
    // two shallow approach spans. Taper those ribs towards the waterline.
    const h = Math.min(0.205, elevation(center) * 0.125)
    const arc = (t) => {
      const a = Math.PI * (t - 0.5)
      const x = center + radius * Math.sin(a)
      const rise = T.MathUtils.lerp(elevation(center), elevation(x), 0.25)
      return new V(x, -0.75 + (rise + 0.75 - 0.41 - h) * Math.cos(a), 0)
    }
    for (const s of sides) {
      const z = s * side
      parts.ribbon((t) => ({ center: arc(t).setZ(z), h, w: 0.35 }), profile, 36)
      for (const t of [0.21, 0.79]) {
        const p = arc(t)
        const top = elevation(p.x) - 0.38
        if (top > p.y + h)
          parts.box(0xc7aa7e, p.x, (p.y + top) / 2, z, 0.149, top - p.y, 0.25, dim(amber, 0.08))
      }
    }
    for (const t of [0.21, 0.5, 0.79]) {
      const p = arc(t)
      parts.box(0xc3a77e, p.x, p.y, 0, 0.19, 0.23, 2 * side - 0.4, dim(amber, 0.05))
    }
  }
  for (let i = 0; i <= 7; i++) {
    const x = (i - 3.5) * pitch
    for (const s of sides) {
      const z = s * side
      parts.rod(0x937353, new V(x, -1.45, z), new V(x, -0.51, z), 0.65)
      parts.rod(0xf3dec0, new V(x, -0.56, z), new V(x, -0.39, z), 0.6, 1, glow)
      parts.rod(0xe4af62, new V(x, -0.41, z), new V(x, -0.36, z), 0.57, 1, amber)
    }
  }
}

export function buildBridges(scene) {
  const blockers = []
  buildNorthArch(scene, blockers)
  bridges.forEach((span, i) => {
    const group = new T.Group()
    group.position.set(span.x, 0, span.z)
    group.name = '练秋湖 · ' + span.name
    const parts = new Steelwork()
    const elevation = (x) => bridgeHeight(span, span.x + x)
    group.add(runningSurface(span))
    deck(parts, span, elevation, i === 2)
    if (i === 0) singleArch(parts, span, elevation)
    else if (i === 1) {
      twinArch(parts, span, elevation)
      approachSpans(parts, span, elevation)
    } else arcade(parts, span, elevation)
    parts.finish(group, span, blockers)
    scene.add(group)
  })
  const ray = new T.Raycaster()
  return (origin, direction, length) => {
    ray.set(origin, direction)
    ray.far = length
    return ray.intersectObjects(blockers, false)[0]?.distance ?? length
  }
}

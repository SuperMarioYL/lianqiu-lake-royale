import * as T from 'three'
import { stations, platformFrame, platformPoint, trackPoint, columnOffsets } from './paths.js'
import { Kit, Skin, at, frameAt } from './shore-parts.js'
import { springPlanting } from './spring-garden.js'
import { springShelter, springFinish, springSigns, springMaterials } from './spring-shelter.js'

const shell = 0xf7f4e9,
  bone = 0xe5d9c4,
  bronze = 0xa66a35,
  amber = 0xffba63
const granite = 0xb7b1a3,
  steel = 0x6e716e,
  dark = 0x223839
const fascia = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  roughness: 0.45,
  metalness: 0.11,
})

function stationPanel(stop, index, spring) {
  const sign = document.createElement('canvas')
  sign.width = 768
  sign.height = 192
  const c = sign.getContext('2d')
  c.fillStyle = '#123034'
  c.fillRect(0, 0, 768, 192)
  c.strokeStyle = '#d2ae73'
  c.lineWidth = 4
  c.strokeRect(7, 7, 754, 178)
  if (spring) {
    c.textAlign = 'center'
    c.fillStyle = '#fff3ce'
    c.font = '600 131px "PingFang SC",sans-serif'
    c.fillText([...stop.name].join('  '), 384, 144)
    for (const x of [48, 611]) {
      c.fillStyle = '#d2ae73'
      c.fillRect(x, 94, 109, 5)
    }
  } else {
    c.beginPath()
    c.arc(102, 96, 59, 0, Math.PI * 2)
    c.stroke()
    c.fillStyle = '#f3cb83'
    c.textAlign = 'center'
    c.font = 'bold 60px Arial'
    c.fillText(String(index + 1).padStart(2, '0'), 102, 117)
    c.fillStyle = '#fff8de'
    c.font = 'bold 92px "PingFang SC", sans-serif'
    c.fillText(stop.name, 449, 109)
    c.font = '27px "PingFang SC", sans-serif'
    c.fillText('湖 环 线    /    LIANQIU  LAKE', 449, 158)
  }
  const tex = new T.CanvasTexture(sign)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  return new T.MeshBasicMaterial({ map: tex })
}

// The boarding edge follows the rails while the column footings are fixed in
// the straight station survey frame used for collisions in world.js.
function platform(sample, deck, pieces, spring) {
  const paving = spring ? 0xc9c9c4 : granite
  const path = Array.from({ length: 73 }, (_, i) => {
    const s = (i - 36) / 2
    return { ...sample(s), y: 0.165 * Math.min(1, (18 - Math.abs(s)) / 2.5) }
  })
  // A recessed dark beam and intermittent piers leave the pale stone edge
  // cantilevered. Keep the same boarding level and both accessible ramps.
  const edge = spring
    ? [
        [2.18, -0.23, 0x332d25],
        [2.18, -0.087, 0x554a3a],
        [1.795, -0.087, 0xc8c1b2],
        [1.756, -0.071, 0xebe6d8],
        [1.756, -0.01, 0xfffcf1],
        [1.78, 0, 0xf3efe3],
      ]
    : [
        [1.83, -0.23, 0x5d5954],
        [1.83, -0.062, 0x847b6b],
        [1.76, -0.062, 0xb5a993],
        [1.76, -0.014, 0xe8decb],
        [1.78, 0, 0xe0d4bd],
      ]
  deck.profile(path, [
    ...edge,
    [2.05, 0, 0x777366],
    [2.064, 0, 0xe4a939],
    [2.18, 0, paving],
    [2.38, 0, 0xaea486],
    [2.64, 0, paving],
    [4.98, 0, 0x807a6d],
    [5, 0, 0xd3c6b0],
    [5.36, 0, 0xb6ad9e],
    [5.38, -0.02, 0x898377],
    [5.38, -0.23],
  ])
  if (spring) {
    for (const p of path.filter((_, i) => i % 6 === 0)) {
      const q = at(p, 2.055, -0.148)
      pieces.box(0xb7ac99, q.x, q.y, q.z, 0.21, 0.129, 0.345, 0, Math.atan2(-p.dz, p.dx))
    }
  } else
    for (const p of path.filter((_, i) => i % 2 === 1)) {
      const yaw = Math.atan2(-p.dz, p.dx)
      const q = at(p, 3.8, 0.001)
      pieces.box(0x797469, q.x, q.y, q.z, 0.014, 0.004, 3.15, 0, yaw)
    }
  // Continuous raised wayfinding ribs and a separate yellow edge warning.
  for (const off of [2.42, 2.51, 2.6])
    deck.profile(path, [
      [off - 0.016, 0.001, 0xe6c684],
      [off - 0.012, 0.009, 0xe6c684],
      [off + 0.012, 0.009, 0xcfad68],
      [off + 0.016, 0.001],
    ])
}

const front = 1.29,
  rear = 5.64
function vault(s, v) {
  const wave = (1 - Math.cos(s * Math.PI * 0.4)) * 0.28
  return 3.88 + wave + 0.24 * (1 - v) + 1.08 * v * (1 - v)
}

function canopy(sample, deck, lights) {
  const path = Array.from({ length: 121 }, (_, i) => sample((i - 60) * 0.25))
  const point = (p, v, h) => at(p, front + (rear - front) * v, vault(p.s, v) + h)
  deck.sheet(path, 8, (p, v) => point(p, v, 0), shell)
  deck.sheet(path, 8, (p, v) => point(p, 1 - v, -0.088), bone)
  for (const edge of [0, 1]) {
    // Rolled aluminium perimeter with a recessed copper reveal and a strip
    // light below. Each band shares the same smooth wave as the roof skin.
    for (const [h, k, c] of [
      [0.018, -0.087, shell],
      [-0.087, -0.116, bronze],
      [-0.116, -0.152, bone],
    ])
      deck.sheet(path, 1, (p, j) => point(p, edge, j ? k : h), c)
    const inside = edge ? 0.96 : 0.04
    deck.sheet(path, 1, (p, j) => point(p, j ? inside : edge, -0.152), 0xb4a895)
    deck.sheet(path, 1, (p, j) => point(p, inside, j ? -0.152 : -0.087), bronze)
    lights.sheet(path, 1, (p, j) => point(p, edge + (inside - edge) * (j ? 0.76 : 0.28), -0.156), amber)
  }
  for (const p of [path[0], path.at(-1)]) deck.sheet([0, -0.089], 8, (h, v) => point(p, v, h), shell)
  for (let i = 0; i < path.length; i += 5) {
    const p = path[i]
    const seam = [sample(p.s - 0.012), sample(p.s + 0.012)]
    deck.sheet(seam, 8, (p, v) => point(p, v, 0.007), 0xd4cab9)
    if (i % 20 === 0) deck.sheet(seam, 8, (p, v) => point(p, v, -0.107), 0xab8963)
  }
}

// Tapered branching cantilevers meet each rib without moving its column. The
// back arm is short enough to fit within the changing width on tight bends.
function bracket(stop, s, sample, pieces) {
  const { x, z } = platformPoint(stop, s, 4.36)
  const p = sample(s)
  pieces.drum(bone, x, 1.92, z, 0.222, 3.6, 0.222)
  for (const [y, r, h, color] of [
    [0.189, 0.41, 0.056, steel],
    [0.34, 0.274, 0.258, bronze],
    [0.48, 0.3, 0.026, bone],
    [3.3, 0.26, 0.085, bronze],
    [3.57, 0.254, 0.3, bone],
  ]) {
    pieces.drum(color, x, y, z, r, h, r)
  }
  for (const u of [-1, 1])
    for (const v of [-1, 1]) pieces.drum(steel, x + u * 0.112, 0.222, z + v * 0.112, 0.034, 0.042, 0.034)

  for (const head of [0, 1]) {
    const target = at(p, head ? rear - 0.12 : front + 0.12, vault(s, head) - 0.136)
    let previous = { x, y: 3.31, z }
    for (let i = 1; i <= 8; i++) {
      const t = i / 8,
        reach = t * t
      const next = {
        x: x + (target.x - x) * reach,
        y: 3.31 + (target.y - 3.31) * t * (2 - t),
        z: z + (target.z - z) * reach,
      }
      pieces.beam(bone, previous, next, 0.212 - 0.126 * t, 0.138)
      previous = next
    }
  }
  for (let i = 0; i < 8; i++) {
    const rib = (v) => at(p, front + 0.12 + (rear - front - 0.24) * v, vault(s, v) - 0.136)
    pieces.beam(0xe4d4b8, rib(i / 8), rib((i + 1) / 8), 0.1, 0.101)
  }
}

// The hill arcade provides the roof and name board. Keep the five posts
// shared with the simulation as slim independent lamps beside the track.
function arcadeLamps(stop, pieces) {
  for (const s of columnOffsets) {
    const { x, z } = platformPoint(stop, s, 4.36)
    pieces.drum(0x7c5c32, x, 1.804, z, 0.151, 3.248, 0.151)
    for (const [y, r, h, tint] of [
      [0.301, 0.225, 0.268, 0x3c3932],
      [0.47, 0.179, 0.077, bronze],
      [3.316, 0.199, 0.077, bronze],
      [3.633, 0.207, 0.046, bronze],
      [3.685, 0.102, 0.075, 0x79633a],
    ])
      pieces.drum(tint, x, y, z, r, h, r)
    pieces.piece('lantern', 0xffedc2, x, 3.483, z, 0.211, 0.315, 0.211)
  }
}

export function addStops(scene, lamps) {
  const panel = new T.PlaneGeometry(3.08, 0.77)
  for (const [i, station] of stations.entries()) {
    const stop = platformFrame(station)
    const side = stop.platformSide
    const sample = (s) => {
      const p = frameAt(trackPoint, stop.s + s * side, 3.8)
      return { ...p, dx: p.dx * side, dz: p.dz * side, s }
    }
    const pieces = new Kit('湖环线 · ' + stop.name)
    const deck = new Skin(),
      lights = new Skin()
    const spring = station.name === '春笋站'
    platform(sample, deck, pieces, spring)
    if (station.name === '孔桥站') {
      arcadeLamps(stop, pieces)
      const group = pieces.finish(scene, {
        lantern: { geometry: new T.SphereGeometry(0.5, 10, 7), material: lamps, castShadow: false },
      })
      deck.finish(group, '孔桥站 · 拱廊站台', fascia)
      continue
    }
    const sign = stationPanel(stop, i, spring)
    let faces
    if (spring) {
      springPlanting(scene)
      springShelter(stop, sample, pieces, deck, lights)
      faces = springSigns(sample, pieces, sign)
    } else {
      canopy(sample, deck, lights)
      for (const s of columnOffsets) bracket(stop, s, sample, pieces)
      faces = []
      for (const s of [-7.5, 7.5]) {
        const p = sample(s),
          angle = Math.atan2(-p.dz, p.dx)
        const center = at(p, 3.38, 3.045)
        pieces.box(dark, center.x, center.y, center.z, 3.17, 0.844, 0.14, 0, angle)
        for (const direction of [-1, 1]) {
          // Two outward-facing planes keep text upright from both approaches.
          const q = at(p, 3.38 + 0.071 * direction, center.y)
          const face = new T.Mesh(panel, sign)
          face.position.set(q.x, q.y, q.z)
          face.rotation.y = angle + (direction < 0 ? Math.PI : 0)
          faces.push(face)
          const u = s + direction * 1.13
          const upper = at(sample(u), 3.38, vault(u, 0.48) - 0.08)
          pieces.beam(steel, at(p, 3.38, 3.46, direction * 1.13), upper, 0.036, 0.036)
          pieces.box(bronze, center.x, center.y + direction * 0.414, center.z, 3.19, 0.03, 0.165, 0, angle)
        }
      }
    }
    const group = pieces.finish(scene, spring ? springMaterials() : {})
    group.add(...faces)
    deck.finish(group, '站台与白色波浪顶棚', spring ? springFinish(stop, fascia) : fascia)
    lights.finish(group, '檐下铜槽灯', lamps, false)
  }
}

import * as T from 'three'
import { stations, tramDistance } from './paths.js'
import { dusk } from './daylight.js'

// Locations in the leading coach. A single atlas covers the passenger
// displays, the header and four brass-inlaid window pilasters.
const boards = [
  { z: 0.709, w: 0.884, h: 0.62, rect: [6, 6, 344, 242] },
  { z: -0.46, w: 1.382, h: 0.62, rect: [360, 6, 538, 242] },
]
const header = [6, 267, 700, 103]
const badge = [918, 8, 86, 359]
const pillar = 1.8255
const face = Math.PI / 2
const ivory = '#f8f2d9',
  amber = '#ffc357',
  blue = '#0a3654',
  ink = '#112932'

function signsGeometry(inside, canvas) {
  const xyz = [],
    uv = [],
    index = []
  function panel(rect, x, y, z, width, height, angle) {
    const [u, v, w, h] = rect
    const start = xyz.length / 3
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const along = (a - 0.5) * width
      xyz.push(x + along * Math.cos(angle), y + (b - 0.5) * height, z - along * Math.sin(angle))
      uv.push((u + w * a) / canvas.width, 1 - (v + h * (1 - b)) / canvas.height)
    }
    index.push(start, start + 1, start + 2, start, start + 2, start + 3)
  }
  for (const { z, w, h, rect } of boards) {
    inside.box(0x0d202a, -5.472, 2.218, z, 0.056, h + 0.049, w + 0.03)
    inside.box(0x6b5a49, -5.444, 2.218, z, 0.012, h + 0.017, w + 0.014)
    panel(rect, -5.435, 2.218, z, w, h, face)
  }
  inside.box(0x855235, -5.479, 2.765, 0, 0.051, 0.187, 1.237)
  panel(header, -5.451, 2.765, 0, 1.208, 0.177, face)
  for (const side of [-1, 1]) {
    for (const x of [-pillar, pillar]) {
      inside.box(0x804328, x, 2.223, side * 1.245, 0.095, 0.387, 0.024)
      panel(badge, x, 2.223, side * 1.231, 0.087, 0.362, side === 1 ? Math.PI : 0)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

export function coachSigns(inside) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 384
  const c = canvas.getContext('2d')
  c.textBaseline = 'middle'
  c.textAlign = 'center'
  function box(color, ...r) {
    c.fillStyle = color
    c.fillRect(...r)
  }
  function text(s, x, y, size, color, width) {
    c.fillStyle = color
    c.font = '600 ' + size + 'px "PingFang SC","Heiti SC","Microsoft YaHei",sans-serif'
    c.fillText(s, x, y, width)
  }
  function dot(x, y, r, color) {
    c.fillStyle = color
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  box('#252421', 0, 0, canvas.width, canvas.height)
  // The plates are painted once, outside the two changing display tiles.
  for (const rect of [header, badge]) {
    const [x, y, w, h] = rect
    box('#401f18', ...rect)
    box('#c39861', x + 3, y + 3, w - 6, h - 6)
    box('#593122', x + 6, y + 6, w - 12, h - 12)
    for (const t of [-1, 1]) dot(x + w / 2, y + h / 2 + t * (h / 2 - 15), 3, '#dbb279')
  }
  text('练 秋 湖   ·   环 湖 线', 356, 319, 59, '#f0d3a4', 586)
  for (const [j, char] of [...'练秋湖'].entries()) text(char, 961, 96 + 91 * j, 58, '#f0d3a4', 64)

  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const mesh = new T.Mesh(signsGeometry(inside, canvas), new T.MeshBasicMaterial({ map }))
  mesh.name = 'route'
  let last = -1
  function update(time) {
    mesh.material.color.setScalar(1.06 + 0.24 * dusk.value)
    // The shared timetable returns the station chainage throughout a
    // dwell, then advances monotonically past the last stop up to the seam.
    const distance = tramDistance(time)
    // Floating-point integration can return a sub-nanometre difference
    // exactly at a stationTime boundary, on either side of the marker.
    const epsilon = 1e-8
    const from = stations.findLastIndex((s) => s.s <= distance + epsilon)
    const stopped = Math.abs(distance - stations[from].s) < epsilon
    const next = (from + 1) % stations.length
    const active = stopped ? from : next
    const phase = 2 * from + Number(stopped)
    if (phase === last) return
    last = phase
    box(blue, 3, 3, 350, 248)
    box('#164965', 357, 3, 544, 248)
    box('#11698a', 6, 6, 344, 54)
    text(stopped ? '本站  NOW AT' : '下一站  NEXT STOP', 178, 34, 42, ivory, 318)
    text(stations[active].name, 178, 127, 101, ivory, 317)
    box(amber, 6, 192, 344, 56)
    text(stopped ? '开往  ' + stations[next].name : '驶离  ' + stations[from].name, 178, 220, 41, ink, 313)
    // The lower row returns to the left in travel order, closing the loop.
    const x0 = 428,
      pitch = 134
    for (const y of [87, 166]) {
      box('#84b9cb', x0, y - 3, 3 * pitch, 6)
      for (let i = 0; i < 3; i++) text(y === 87 ? '›' : '‹', x0 + (i + 0.5) * pitch, y - 1, 45, ivory, 38)
    }
    for (const x of [x0, x0 + 3 * pitch]) box('#84b9cb', x - 3, 87, 6, 79)
    for (const [i, stop] of stations.entries()) {
      const x = x0 + (i < 4 ? i : 7 - i) * pitch,
        y = i < 4 ? 87 : 166
      const on = i === active
      dot(x, y, on ? 21 : 14, on ? amber : ivory)
      dot(x, y, on ? 9 : 7, on ? ink : blue)
      text(stop.name, x, i < 4 ? 41 : 213, on ? 41 : 37, on ? amber : ivory, 125)
    }
    text('环湖线', 629, 126, 30, '#a9d6e4', 206)
    map.needsUpdate = true
  }
  return { mesh, update }
}

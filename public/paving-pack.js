import { atlas, pavingTexture } from './paving.js'
import { buildings, obstacles } from './world.js'
import { streets, track } from './paths.js'
import { shores } from './lake.js'
import { apronWidth, moonAprons } from './viaduct.js'
import { squareCentre, squareHalf } from './forecourt.js'

// Four little-endian words followed by three raw RGBA8 planes. These are
// numerical maps, not colour images. Never premultiply alpha or flip rows.
const headerSize = 16
const planeSize = atlas.w * atlas.h * 4
const format = 0x3150514c // LQP1. Bump when the generator or layout changes.
export const pavingURL = '/generated/paving.bin'

function mapRevision() {
  // Ignore platform-dependent rounding below a millimetre.
  let tag = 1
  function add(value) {
    tag = Math.imul(tag ^ Math.round(value * 1000), 16777619)
  }
  function points(ring) {
    add(ring.length)
    for (const [x, z] of ring) {
      add(x)
      add(z)
    }
  }
  function text(value) {
    for (const c of value) add(c.codePointAt(0))
  }
  add(atlas.left)
  add(atlas.top)
  add(atlas.metresPerPixel)
  for (const path of [...streets, track]) {
    text(path.kind)
    add(path.width)
    points(path.points)
  }
  add(apronWidth)
  add(squareHalf)
  points(squareCentre)
  for (const ring of [...shores, ...moonAprons]) points(ring)
  for (const building of buildings) {
    text(building.style ?? '')
    add(building.h)
    points(building.ring)
  }
  for (const o of obstacles) {
    if (o.kind !== 'tree' && o.kind !== 'lamp') continue
    add(o.kind === 'tree' ? 1 : 2)
    add(o.x)
    add(o.z)
  }
  return tag >>> 0
}

export function pavingHeader() {
  const header = new DataView(new ArrayBuffer(headerSize))
  header.setUint32(0, format, true)
  header.setUint32(4, atlas.w, true)
  header.setUint32(8, atlas.h, true)
  header.setUint32(12, mapRevision(), true)
  return new Uint8Array(header.buffer)
}

export function decodePaving(buffer) {
  const bytes = new Uint8Array(buffer)
  if (bytes.length !== headerSize + 3 * planeSize || !pavingHeader().every((v, i) => bytes[i] === v)) {
    throw new Error('地表数据版本或长度不匹配')
  }
  const plane = (i) => pavingTexture(new Uint8Array(buffer, headerSize + i * planeSize, planeSize))
  return { routes: plane(0), lanes: plane(1), contact: plane(2) }
}

export async function loadPaving(signal) {
  const response = await fetch(pavingURL, { signal })
  if (!response.ok) throw new Error('地表数据加载失败 ' + response.status)
  return decodePaving(await response.arrayBuffer())
}

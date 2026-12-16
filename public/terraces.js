import * as T from 'three'
import { dusk } from './daylight.js'
import {
  align,
  belt,
  course,
  deck,
  fascia,
  outline,
  planter,
  roof,
  roofHeight,
  rounded,
  setback,
} from './rooflines.js'
import { shopUV, signUV } from './facades.js'

export { bayMaterial } from './bay-interiors.js'

export function trimLights() {
  const mat = new T.MeshBasicMaterial({ color: 0xffd69e, vertexColors: true })
  mat.onBeforeCompile = (s) => {
    s.uniforms.night = dusk
    s.fragmentShader =
      'uniform float night;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      outgoingLight*=mix(.34,3.1,night);
      #include <opaque_fragment>`,
      )
  }
  return mat
}

const ivory = 0xf1e5d2,
  limestone = 0xfffbf3,
  gold = 0xc49a63,
  amber = 0xffdfb8
const slate = 0x34424c,
  bronze = 0x685243
const shops = ['books', 'coffee', 'florist', 'tea']

// Each pair is the copper and warm-white contribution at the bottom or
// top of a face. Recesses catch a different wash from the outer faces.
const pierLight = {
  pale: { front: [0.26, 0.16, 0.085, 0.07], side: [0.48, 0.08, 0.14, 0.03] },
  clay: { front: [0.38, 0.09, 0.13, 0.045], side: [0.16, 0.06, 0.47, 0.11] },
  seam: { front: [0.51, 0.09, 0.39, 0.065], side: [0.29, 0.05, 0.57, 0.13] },
  lobby: { front: [0.055, 0.02, 0.29, 0.15], side: [0.079, 0.025, 0.4, 0.11] },
}

// Finish governs the wall build-up. Roof forms, crowns and district details
// still follow the lot's original style. The opening ratio excludes the piers.
const finishes = {
  brick: { frame: 0xe3caaa, wall: 0xffc3a7, fraction: 0.64, rhythm: 3 },
  limestone: { frame: 0xf5ebd6, wall: 0xfff9ec, fraction: 0.68, rhythm: 2 },
  ivory: { frame: 0xfff8ea, wall: 0xf9f3e9, fraction: 0.74, rhythm: 4 },
  terracotta: { frame: 0xc16b48, wall: 0xffc5a2, fraction: 0.77, rhythm: 2 },
  glass: { frame: 0xbac2c2, wall: 0xe4e6df, fraction: 0.91, rhythm: 4 },
  bronze: { frame: 0xae8860, wall: 0xe6d4ba, fraction: 0.86, rhythm: 3 },
}

function elevation(lot) {
  const { district, style } = lot
  const e = lot.elevation ?? {}
  const finish = finishes[e.finish]
  const court = style === 'towercourt',
    cascade = style === 'cascade'
  const forest = district === 'E' && !court
  const classical =
    style === 'arcstation' ||
    style === 'palazzo' ||
    style === 'dome' ||
    (style === 'cloister' && district === 'D')
  const stepped = (style === 'terrace' && district !== 'A') || style === 'vault'
  const urban = district === 'G' || district === 'F'
  const clay = e.finish === 'terracotta'
  const brick = finish
    ? e.finish === 'brick' || clay
    : ['brick', 'tilehouse', 'cloister'].includes(style) || court
  const modern = finish
    ? e.finish === 'glass' || e.finish === 'bronze'
    : stepped || ['modern', 'glass', 'silk', 'cupola', 'lantern'].includes(style)
  const stone =
    !brick && finish ? finish.wall : style === 'ochre' ? 0xffdda0 : district === 'A' ? 0xfcf2dd : limestone
  const frame =
    e.cornice ??
    finish?.frame ??
    (court ? 0xc2683e : forest ? 0xedefeb : brick && !classical ? 0xe1c9ae : ivory)
  const accent =
    court || clay ? 0xb45432 : style === 'blue' ? 0x436484 : style === 'vermilion' ? 0xae4536 : bronze
  const pitch = forest ? 4.1 : classical ? 4.45 : modern ? 3.18 : district === 'D' ? 3.68 : 3.88
  const fraction = modern ? 0.91 : forest ? 0.69 : classical ? 0.72 : brick ? 0.64 : 0.735
  return {
    district,
    style,
    court,
    cascade,
    forest,
    brick,
    classical,
    modern,
    stepped,
    urban,
    stone,
    terra: brick && finish ? finish.wall : court ? 0xffbe91 : 0xffcfb1,
    frame,
    accent: e.accent ?? accent,
    pitch: e.pitch ?? pitch,
    curtainPitch: e.pitch ?? 2.7,
    fraction: finish?.fraction ?? fraction,
    finish: e.finish,
    pierLight: clay || e.finish === 'bronze' || brick ? pierLight.clay : pierLight.pale,
    rhythm: e.rhythm ?? finish?.rhythm ?? 3,
    arches: e.arches ?? classical,
    cornice: e.cornice,
    streetArches: e.streetArches ?? e.arches ?? (style === 'tilehouse' || (classical && style !== 'palazzo')),
    stepback: e.stepback ?? (modern && (stepped || urban)),
    retail: e.retail ?? urban,
    storeys: e.storeys,
    platform: e.platform,
    radius:
      e.radius ??
      (style === 'silk'
        ? 8.1
        : style === 'cupola' || style === 'lantern' || (style === 'modern' && urban)
          ? 5.8
          : e.finish === 'bronze' && e.stepback
            ? 4.5
            : 0),
  }
}

// Snap the pitch once per face, so the ground-floor piers carry the upper
// floors. Leave space at each end for the return around a mitered corner.
function bays(length, s) {
  const span = length - 0.8
  const count = Math.max(1, Math.round(span / s.pitch))
  const pitch = span / count
  const width = Math.min(pitch * s.fraction, pitch - (s.modern ? 0.3 : 0.48))
  return { count, pitch, width }
}

function doorway(b, x, width, head, s, label, u) {
  const frame = s.modern ? s.accent : bronze
  const clear = Math.min(2.16, width - 0.16)
  const lintel = Math.min(2.43, head - 0.27)
  const canopy = Math.min(3.15, head - 0.12)
  // Continuous glass behind the two door leaves, sidelights and transom.
  b.panel(x, head / 2, 0.153, width, head, 0xe6f0ef, 'bays', [u, 0, u + 1, 1])
  b.trim(x, 0.055, 0.04, width + 0.22, 0.11, 0.39, 0xd7c9b5, 'stone')
  b.trim(x, lintel, 0.145, width, 0.092, 0.089, frame, 'metal')
  b.post(x, lintel / 2, 0.15, 0.061, lintel, 0.063, frame, 'metal')
  for (const sign of [-1, 1]) {
    const side = x + sign * (width / 2 + 0.043)
    b.post(side, head / 2, 0.01, 0.12, head, 0.34, frame, 'metal')
    if (clear < width - 0.22)
      b.post(x + (sign * clear) / 2, lintel / 2, 0.15, 0.069, lintel, 0.083, frame, 'metal')
    const bar = x + sign * 0.124
    for (const y of [0.84, 1.52]) b.trim(bar, y, 0.153, 0.032, 0.032, 0.106, gold, 'metal')
    b.box(bar, 1.18, 0.267, 0.032, 0.83, 0.038, 0xe3c89c, 'metal')
    // Each bracket returns into the outer jamb, below the folded drip edge.
    b.trim(side, canopy - 0.129, 0.208, 0.078, 0.12, 1.02, frame, 'metal')
  }
  b.trim(x, canopy, 0.018, width + 0.52, 0.157, 1.43, frame, 'metal')
  b.trim(x, canopy + 0.083, 0.018, width + 0.58, 0.036, 1.47, 0xc5bbab, 'metal')
  b.panel(x, canopy - 0.026, 1.455, width + 0.39, 0.031, amber, 'light')
  const signWidth = Math.min(width - 0.12, 2.78)
  const signHeight = Math.min(0.35, signWidth / 7, canopy - lintel - 0.16)
  if (signHeight > 0.13) {
    b.trim(x, (canopy + lintel) / 2, 0.15, signWidth + 0.09, signHeight + 0.07, 0.105, frame, 'metal')
    b.panel(x, (canopy + lintel) / 2, 0.262, signWidth, signHeight, 0xffffff, 'sign', signUV(label))
  }
}

function display(b, x, width, head, variant) {
  const w = width - 0.14
  const y = head - 0.55
  b.panel(x, (y + 0.33) / 2, 0.158, w, y - 0.33, 0xffffff, 'glass', shopUV(variant))
  for (const side of [-1, 1])
    b.post(x + side * (width / 2 - 0.036), head / 2, 0.02, 0.098, head, 0.27, bronze, 'metal')
  b.trim(x, 0.23, 0.04, width, 0.34, 0.27, 0x9b806a, 'stone')
  b.trim(x, 0.41, 0.08, width, 0.039, 0.25, 0xc4a27f, 'metal')
  if (width > 2.6) b.post(x, (y + 0.37) / 2, 0.158, 0.048, y - 0.37, 0.091, bronze, 'metal')
  b.trim(x, head - 0.28, 0.06, width + 0.08, 0.56, 0.25, slate)
  b.panel(x, head - 0.28, 0.318, width, 0.43, 0xffffff, 'sign', signUV(shops[variant]))
  const left = x - width * 0.51,
    right = x + width * 0.51
  const shade = [0x365861, 0x803a32, 0x355343, 0xa96936][variant]
  b.quad('metal', shade, [left, y - 0.39, 1.19], [right, y - 0.39, 1.19], [right, y, 0.18], [left, y, 0.18])
  b.panel(x, y - 0.46, 1.19, right - left, 0.14, shade)
  b.panel(x, y - 0.516, 1.196, right - left, 0.024, 0xf9d3a2)
  b.trim(x, y - 0.096, 0.19, width - 0.15, 0.036, 0.136, amber, 'light')
}

// Two folds of a window reveal meet along a bright edge. Their back is
// buried in the wall, so only the two exposed surfaces need geometry.
function reveals(b, x, width, low, high, depth, color) {
  for (const side of [-1, 1]) {
    const inner = x + side * (width / 2 - 0.062)
    const fold = inner + side * 0.034
    const outer = inner + side * 0.081
    const point = (u, z, y) => [u, y, z]
    b.quad(
      'metal',
      color,
      point(inner, 0.065, low),
      point(fold, depth, low),
      point(fold, depth, high),
      point(inner, 0.065, high),
    )
    b.quad(
      'metal',
      color,
      point(fold, depth, low),
      point(outer, 0.007, low),
      point(outer, 0.007, high),
      point(fold, depth, high),
    )
  }
}

function streetPier(b, x, width, ground, head, s, major) {
  const depth = s.modern ? 0.21 : s.forest ? 0.305 : major ? 0.39 : 0.32
  const material = s.modern || s.finish === 'terracotta' ? 'metal' : 'stone'
  b.post(
    x,
    ground / 2,
    0.004,
    width,
    ground,
    depth - 0.004,
    s.frame,
    material,
    major && !s.cascade ? pierLight.lobby : null,
  )
  if (s.classical || (major && material === 'stone')) {
    const base = s.classical ? 0.69 : 0.46
    b.trim(x, base / 2, 0.01, width + 0.135, base, depth + 0.052, 0xd6c3a9, 'stone')
    b.panel(x, base - 0.037, depth + 0.066, width + 0.13, 0.037, s.frame, 'stone')
    b.trim(x, head, 0.033, width + 0.18, 0.21, depth + 0.043, s.frame, 'stone')
  }
  if (major && !s.cascade) {
    b.panel(x, 2.43, depth + 0.006, 0.135, 0.59, s.accent, 'metal')
    b.panel(x, 2.43, depth + 0.013, 0.079, 0.47, amber, 'light')
  }
}

function street(b, plan, s, ground, entrance, arch) {
  const { modern, forest, court, classical, brick, frame, terra, stone, district, style } = s
  const baseBrick = brick && !classical && style !== 'tilehouse'
  course(
    b,
    plan,
    [0, 0],
    [0, ground],
    baseBrick ? terra : stone,
    baseBrick ? 'brick' : 'stone',
    baseBrick ? 1.27 : 2.82,
  )
  belt(b, plan, 0.155, 0.31, 0.117, 0x958b7f, 'stone')
  for (const [i, edge] of plan.edges.entries()) {
    const length = edge.length
    if (length < 2.18) continue
    align(b, edge)
    const { count, pitch, width } = bays(length, s)
    const entry = edge === plan.longest
    const retail = s.retail && count >= 4 && ground > 3.98 && (entry || length > plan.longest.length * 0.8)
    const middle = Math.floor(count / 2)
    const head = ground - (court ? 0.58 : 0.41)
    const pier = Math.min(pitch - width - 0.09, court ? 0.74 : classical ? 0.6 : forest ? 0.36 : 0.32)
    for (let j = 0; j <= count; j++) {
      const left = pitch * (j - count * 0.5)
      const major = j % s.rhythm === 0 || j === count
      streetPier(b, left, pier, ground, head, s, major)
      if (j === count) break
      const cx = left + pitch / 2
      const door = entry && j === middle
      const shop = retail && !door && j > 0 && j < count - 1 && j % s.rhythm === 1
      const variant = Math.floor(j / s.rhythm) % shops.length
      const u = i * 67 + j
      if (door) {
        if (style === 'arcstation') {
          entrance(b, cx, 0.078, Math.min(width, 3.65), 'square')
          if (head > 2.89) b.panel(cx, (head + 2.89) / 2, 0.078, width, head - 2.89, 0xedf7ff, 'bays')
        } else {
          const label = retail
            ? shops[variant]
            : modern
              ? 'glass'
              : brick
                ? 'brick'
                : forest
                  ? 'forest'
                  : district === 'D'
                    ? 'college'
                    : district === 'A'
                      ? 'hill'
                      : 'classic'
          doorway(b, cx, width, head, s, label, u)
        }
      } else if (shop) {
        display(b, cx, width, head, variant)
      } else {
        const rise = s.streetArches ? Math.min(width * 0.46, 1.28) : 0
        const foot = modern || s.urban ? 0.38 : forest ? 0.54 : 0.61
        const mid = (head - rise + foot) / 2
        const height = head - rise - foot
        const tint = forest ? 0xd8e6ec : 0xfafaf8
        // Start the virtual room at the same floor as the adjacent doors.
        const v = (head - rise) / head
        b.panel(cx, mid, 0.067, width, height, tint, 'bays', [u, foot / head, u + 1, v])
        if (rise) arch(b, cx, head - rise, 0.067, width, rise, frame, tint, 12, { u, v, rise: 1 - v })
        if (!modern) b.trim(cx, foot - 0.061, 0.02, width + 0.23, 0.122, 0.26, frame, 'stone')
        reveals(b, cx, width, foot, head - rise, major ? 0.205 : 0.154, s.accent)
      }
    }
  }
}

function gallery(b, plan, s, ground, top, rows, first, arch) {
  const { court, forest, classical, frame, brick, terra, stone, district, style } = s
  const step = (top - ground) / rows
  const fins =
    district === 'C' || district === 'H' || style === 'palazzo' || court || s.finish === 'terracotta'
  const vertical = fins || district === 'D'
  const last = first + rows - 1 === b.topStorey
  if (forest && (!s.finish || brick) && last) {
    // Forest Town has a brick middle storey framed by pale stone at both ends.
    const shoulder = top - step
    if (rows > 1) course(b, plan, [0, ground], [0, shoulder], terra, 'brick', 1.27)
    course(b, plan, [0, shoulder], [0, top], limestone, 'stone', 2.82)
  } else {
    course(
      b,
      plan,
      [0, ground],
      [0, top],
      brick ? terra : stone,
      brick ? 'brick' : 'stone',
      brick ? 1.27 : 2.82,
    )
  }
  for (const [i, edge] of plan.edges.entries()) {
    const length = edge.length
    if (length < 2.18) continue
    align(b, edge)
    const { count, pitch, width } = bays(length, s)
    const archTop = s.arches && last && length > 10
    const rise = archTop ? Math.min(width * 0.48, 1.58, step * 0.42) : 0
    const head = top - rise - (archTop ? 0.28 : 0.21)
    const foot = ground + (forest ? 0.4 : 0.24)
    const height = top - ground,
      mid = ground + height / 2
    for (let j = 0; j <= count; j++) {
      const x = pitch * (j - count * 0.5)
      const major = j % s.rhythm === 0 || j === count
      if (!forest) {
        const depth = court ? 0.77 : vertical ? (major ? 0.57 : 0.37) : major ? 0.35 : 0.23
        const column = Math.min(pitch - width - 0.11, court ? 0.7 : major ? 0.55 : 0.27)
        const material = s.finish === 'terracotta' || court ? 'metal' : 'stone'
        b.post(x, mid, 0.012, column, height, depth, frame, material, major ? s.pierLight : null)
        if (fins && major) {
          b.post(x, mid, depth + 0.012, 0.087, height, 0.13, s.accent, 'metal', pierLight.seam)
        } else if (classical || district === 'D') {
          b.trim(x, top - 0.32, depth, column + 0.18, 0.29, 0.1, 0xd6bd95, 'stone')
          b.panel(x, mid, depth + 0.023, column * 0.32, height - 0.97, s.accent, 'metal')
        }
        if (major && !fins) b.panel(x, mid, depth + 0.041, 0.054, height - 1.04, 0xeab67e, 'light')
      }
      if (j === count) break
      const cx = x + pitch / 2
      const u = i * 67 + j
      const tint = forest ? 0xdeeff7 : brick ? 0xf3e8e0 : 0xf9faf8
      // Crop the UV interval at the sill and arch spring line. Stretching
      // all rows into that opening would move the virtual ceilings off slab.
      const v = first + (head - ground) / step
      b.panel(cx, (foot + head) / 2, 0.067, width, head - foot, tint, 'bays', [
        u,
        first + (foot - ground) / step,
        u + 1,
        v,
      ])
      if (archTop) arch(b, cx, head, 0.067, width, rise, frame, tint, 12, { u, v, rise: rise / step })
      reveals(b, cx, width, foot, head, major ? 0.192 : 0.141, forest ? slate : s.accent)
      if (forest) b.trim(cx, foot - 0.055, 0.01, width + 0.18, 0.11, 0.21, frame, 'stone')
      if (fins && !archTop && s.finish !== 'limestone')
        b.post(cx, mid, 0.068, 0.073, height, major ? 0.26 : 0.149, s.accent, 'metal')
    }
  }
  for (let row = 1; row < rows; row++) {
    const y = ground + step * row
    if (forest) {
      belt(b, plan, y, 0.44, 0.26, ivory, 'stone', [0.18, 0.19, 0.04, 0.055])
      course(b, plan, [0.265, y - 0.16], [0.265, y - 0.09], s.accent, 'metal')
    } else if (court || !vertical || row === rows - 1) {
      const projection = court ? 1.05 : 0.38
      belt(
        b,
        plan,
        y,
        court ? 0.48 : 0.34,
        projection,
        frame,
        'trim',
        brick ? [0.24, 0.125, 0.07, 0.04] : [0.14, 0.25, 0.035, 0.06],
      )
      course(b, plan, [projection + 0.006, y - 0.163], [projection + 0.006, y - 0.082], s.accent, 'metal')
      if (court || district === 'A')
        course(b, plan, [projection + 0.009, y - 0.152], [projection + 0.009, y - 0.114], amber, 'light')
    } else {
      course(b, plan, [0.083, y - 0.19], [0.083, y + 0.19], brick ? 0x754a3e : 0x524e48, 'metal')
    }
  }
}

// The continuous glass guard uses the same miters as the slab. Short corner
// segments follow the arc, with the top rail meeting the next straight run.
function glassRail(b, plan, y, z) {
  course(b, plan, [z, y + 0.09], [z, y + 1.05], 0xbad6db, 'balustrade')
  course(b, plan, [z + 0.027, y], [z + 0.027, y + 0.115], 0x727f80, 'metal')
  course(b, plan, [z + 0.033, y + 1.025], [z + 0.033, y + 1.082], 0xcdd1ca, 'metal')
  course(b, plan, [z + 0.033, y + 1.082], [z - 0.033, y + 1.082], 0xababab, 'metal')
  for (const edge of plan.edges) {
    align(b, edge)
    const start = -edge.length / 2 + edge.left.cross(edge.normal) * z
    const end = edge.length / 2 + edge.right.cross(edge.normal) * z
    const n = Math.ceil((end - start) / 2.05)
    for (let j = 0; j < n; j++) {
      const x = start + ((end - start) * j) / n
      b.post(x, y + 0.53, z - 0.036, 0.043, 1.06, 0.072, slate, 'metal')
    }
  }
}

function balcony(b, plan, y, seed) {
  for (const edge of plan.edges) {
    if (edge.length < 14 || edge.length < plan.longest.length * 0.68) continue
    align(b, edge)
    const span = edge.length - 2.8
    const n = Math.max(1, Math.ceil(span / 8.6))
    const pitch = span / n
    for (let j = 0; j <= n; j++) {
      const x = j * pitch - span / 2
      b.post(x, y + 0.515, 1.05, 0.046, 1.03, 0.072, slate, 'metal')
      if (j === n) break
      if (j !== Math.floor(n / 2) || n === 1) planter(b, x + pitch / 2, y, 0.79, pitch * 0.9, j + seed)
    }
    b.box(0, y + 1.03, 1.09, span, 0.059, 0.08, bronze, 'metal')
  }
}

function curtain(b, plan, s, seed, bottom, top, rows, first) {
  const { stepped, style, frame, accent } = s
  const satin = style === 'silk' || style === 'cupola'
  const warm = s.finish === 'bronze'
  const tint = s.platform ? 0x9bc1dc : warm ? 0xe8dccb : satin ? 0xdaf1ff : stepped ? 0xf6eddf : 0xc7e1e6
  const trim = s.finish ? frame : satin ? 0xd9ddd9 : stepped ? 0xe0ceac : 0x79858b
  const step = (top - bottom) / rows
  let u = 0
  for (const edge of plan.edges) {
    align(b, edge)
    const count = Math.max(1, Math.round(edge.length / s.curtainPitch))
    const narrow = edge.length < s.curtainPitch * 0.78
    const repeats = narrow ? edge.length / s.curtainPitch : count
    if (!narrow) u = Math.ceil(u)
    b.panel(0, (top + bottom) / 2, 0, edge.length, top - bottom, tint, 'bays', [
      u,
      first,
      u + repeats,
      first + rows,
    ])
    const start = u
    u += repeats
    // Retain narrow panes at a corner without adding a full bay to every
    // short chord. Place a post where the continuous UV crosses a jamb.
    for (let j = Math.ceil(start); narrow ? j < u : j <= u; j++) {
      const x = ((j - start) / repeats - 0.5) * edge.length
      const major = !narrow && ((j - start) % s.rhythm === 0 || j === u)
      const fin = !s.cornice && !satin && major
      const depth = s.platform ? (major ? 0.61 : 0.35) : fin ? 0.48 : 0.155
      const color = s.platform ? 0xf0f1e9 : fin ? accent : trim
      b.post(
        x,
        (top + bottom) / 2,
        0,
        fin ? 0.17 : 0.078,
        top - bottom,
        depth,
        color,
        'metal',
        major ? (warm ? pierLight.seam : s.pierLight) : null,
      )
      if (fin && !s.platform)
        b.panel(x, (top + bottom) / 2, depth + 0.004, 0.046, top - bottom, trim, 'metal')
    }
  }
  for (let row = 1; row < rows; row++) {
    const y = bottom + step * row
    const planted = stepped && !s.platform && row === Math.ceil(rows / 2)
    const depth = planted ? 1.34 : satin ? 0.87 : stepped || s.platform ? 0.76 : 0.38
    // Horizontal bands distinguish the two stacked waterfront blocks.
    const height = s.cornice ? Math.min(step * 0.22, 1.12) : satin || stepped ? 0.49 : 0.29
    fascia(b, plan, y, height, depth, s.cornice ?? trim, accent, true)
    if (s.cornice) {
      course(
        b,
        plan,
        [depth + 0.015, y - height * 0.42],
        [depth + 0.015, y - height * 0.24],
        0x503c36,
        'metal',
      )
      course(
        b,
        plan,
        [depth + 0.017, y + height * 0.35],
        [depth + 0.017, y + height * 0.419],
        0xffe9bd,
        'light',
      )
    }
    if (satin || warm) course(b, plan, [depth + 0.006, y - 0.04], [depth + 0.006, y + 0.021], accent, 'metal')
    if (planted) balcony(b, plan, y + height / 2, seed + row)
  }
}

function upperFloors(b, plan, s, seed, ground, top, rows, arch) {
  const { modern } = s
  const curved = modern && !s.arches && s.radius > 0
  if (curved) {
    deck(b, plan, ground, ivory)
    plan = rounded(plan, s.radius)
  }
  const floors = (shape, bottom, end, count, first) => {
    if (modern && !s.arches) curtain(b, shape, s, seed, bottom, end, count, first)
    else gallery(b, shape, s, bottom, end, count, first, arch)
  }
  if (!s.stepback || rows < 2) {
    floors(plan, ground, top, rows, 1)
    return plan
  }
  const retreat = Math.min(plan.inset * 0.57, modern ? 2.12 : 2.85)
  let upper = outline(setback(plan, retreat))
  const shoulder = top - (top - ground) / rows
  floors(plan, ground, shoulder, rows - 1, 1)
  fascia(b, plan, shoulder - 0.14, 0.28, 0.76, s.frame, s.accent)
  deck(b, plan, shoulder, 0xaca99f)
  if (curved) glassRail(b, plan, shoulder, -0.14)
  else if (retreat > 1.29) balcony(b, upper, shoulder, seed)
  // At the A courtyard, the top floor stops three bays short of the tower.
  // Keep the terrace rail on the lower parapet and the original foundation.
  if (s.district === 'A' && s.style === 'palazzo') {
    const corners = setback(plan, retreat)
    const towerEnd = Math.max(...corners.map(([, z]) => z))
    for (const p of corners) if (p[1] === towerEnd) p[1] -= 3 * s.pitch
    upper = outline(corners)
  }
  floors(upper, shoulder, top, 1, rows)
  return upper
}

export function terraceBlock(b, lot, seed, entrance, arch) {
  const plan = outline(lot.ring),
    s = elevation(lot)
  const eave = roofHeight(lot)
  const top = eave - (s.court ? 0.94 : 0.59)
  const ground = s.storeys === 1 ? top : s.cascade ? 4.45 : Math.min(s.urban ? 4.6 : 4.35, top * 0.43)
  const rows =
    s.storeys == null ? Math.max(2, Math.round((top - ground) / (s.forest ? 4.05 : 3.92))) : s.storeys - 1
  b.topStorey = rows
  street(b, plan, s, ground, entrance, arch)
  let crown = plan
  if (rows) {
    const projection = s.platform ? 1.67 : s.court ? 1.28 : s.modern ? 1.04 : s.forest ? 0.34 : 0.58
    fascia(b, plan, ground - 0.15, 0.3, projection, s.frame, s.accent, true)
    if (s.platform) glassRail(b, plan, ground, projection - 0.17)
    crown = upperFloors(b, plan, s, seed, ground, top, rows, arch)
  }
  const lip = s.court ? 1.48 : s.forest ? 0.4 : s.modern ? 0.86 : 0.66
  const cap = s.court ? 0xc26338 : s.frame
  course(b, crown, [0, top], [lip * 0.74, top], s.accent, 'metal')
  course(b, crown, [lip * 0.74, top], [lip * 0.74, top + 0.18], s.accent, 'metal')
  course(b, crown, [lip * 0.74 + 0.01, top + 0.04], [lip * 0.74 + 0.01, top + 0.091], amber, 'light')
  // The recessed emitter below the cornice disappears from a high angle.
  // Carry its reflected gradient over the bevel and fade over the coping.
  const curved = s.modern && s.radius > 0
  const rim = curved ? [0.32, 0.15, 0.78, 0.39] : s.brick ? [0.18, 0.09, 0.55, 0.29] : [0.13, 0.14, 0.43, 0.5]
  const edge = curved ? [0.79, 0.43, 0.86, 0.48] : [0.46, 0.53, 0.59, 0.61]
  const returnLight = curved ? [0.74, 0.3, 0.025, 0] : [0.36, 0.31, 0.018, 0]
  course(b, crown, [lip * 0.74, top + 0.18], [lip, top + 0.23], cap, 'metal', 3, [0.42, 0.31, 0.17, 0.13])
  course(b, crown, [lip, top + 0.23], [lip, eave - 0.04], cap, s.modern ? 'metal' : 'trim', 3, rim)
  course(b, crown, [lip, eave - 0.04], [lip - 0.047, eave], 0xddd7c9, 'metal', 3, edge)
  course(b, crown, [lip - 0.047, eave], [0, eave], cap, 'metal', 3, returnLight)
  roof(b, lot, crown, seed)
}

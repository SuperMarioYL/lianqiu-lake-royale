import * as T from 'three'
import { Panels, sides } from './ferry-mesh.js'
import { footCeiling, free, groundY } from './world.js'

const { lerp } = T.MathUtils
const chalk = 0xf1f5ee,
  blue = 0x164768,
  dark = 0x092039,
  trim = 0x8faab6,
  gold = 0xffb935
const ice = 0x62efff,
  warm = 0xffcb58

// Keep the road guides, fascia, numerals and luminous edges in one draw.
// Only a handful of guide strips chase forwards. The other vertices stay put.
class Signals extends Panels {
  alpha = []
  bands = []
  vertex(x, y, z, a = 1) {
    super.vertex(x, y, z)
    this.alpha.push(a)
  }
  chase(phase, build) {
    const begin = this.alpha.length
    build()
    this.bands.push([begin, this.alpha.length, phase])
  }
  finish() {
    const g = this.geometry()
    const color = g.attributes.color
    const rgba = new T.Uint8BufferAttribute(new Uint8Array(4 * color.count), 4, true)
    for (let i = 0; i < color.count; i++) {
      rgba.setXYZW(i, color.getX(i), color.getY(i), color.getZ(i), this.alpha[i])
    }
    rgba.setUsage(T.DynamicDrawUsage)
    g.setAttribute('color', rgba)
    return g
  }
}

// Local +Z is the approach. Prefer the surface that owns the gate, including
// the lower road beneath a crossing. At a railing the ground can drop several
// metres in one step. Stop each guide on the last supported strip.
function deck({ x, y, z, yaw }, radius) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const feet = Math.abs(groundY(x, z) - y) < 0.24 ? Infinity : y
  const centre = groundY(x, z, feet)
  const sample = (u, v) => groundY(x + u * c - v * s, z + u * s + v * c, feet) - centre
  const supports = (u, v, pad = 0.035) => {
    const d = sample(u, v)
    return (
      Math.abs(d) < 0.32 * Math.hypot(u, v) + 0.075 &&
      free(x + u * c - v * s, z + u * s + v * c, pad, centre + d)
    )
  }
  // A diagonal viaduct can be narrower across the direction of travel than
  // its plan width. Move only the visual supports inboard at such an edge.
  let r = radius
  for (const side of sides) {
    while (
      r > 1.85 &&
      (!supports(side * (r + 0.223), 0, 0.405) ||
        !supports(side * (r + 0.516), -0.402) ||
        !supports(side * (r + 0.516), 0.402))
    )
      r -= 0.084
  }
  let approach = 1
  while (
    approach > 0.17 &&
    !sides.every((side) => supports(side * Math.min(1.3, r * 0.45), 6.968 * approach))
  )
    approach -= 0.08
  const reach = (side, sign, limit) => {
    for (let v = 0.25; v < limit + 0.25; v += 0.25)
      if (!supports(side * (r - 0.152), sign * (0.27 + Math.min(v, limit)), 0.135))
        return Math.max(0.08, v - 0.25)
    return limit
  }
  return { r, ground: sample, reach, approach }
}

function arch(shell, light, r, ground, accent, top) {
  const rise = Math.min(2.06, Math.max(0.68, top - 2.74))
  const spring = top - rise
  for (const side of sides) {
    const base = ground(side * r, 0)
    const arc = (u, d, z) => {
      const angle = u * Math.PI * 0.5
      return [side * (r + d) * Math.cos(angle), spring + (rise + d) * Math.sin(angle), z]
    }
    // A chamfered enamel extrusion wraps continuously over both uprights.
    const section = [
      [0, -0.122],
      [0, 0.122],
      [0.054, 0.19],
      [0.298, 0.19],
      [0.371, 0.112],
      [0.371, -0.112],
      [0.298, -0.19],
      [0.054, -0.19],
      [0, -0.122],
    ]
    const inks = [blue, trim, chalk, trim, blue, trim, chalk, trim]
    for (let i = 0; i < inks.length; i++) {
      const [a, b] = section[i],
        [e, f] = section[i + 1]
      shell.sheet(inks[i], 20, 1, (u, v) => arc(u, lerp(a, e, v), lerp(b, f, v)))
      shell.sheet(inks[i], 1, 1, (u, v) => [
        side * (r + lerp(a, e, v)),
        lerp(base + 0.36, spring, u),
        lerp(b, f, v),
      ])
    }
    const x = side * (r + 0.223)
    // Keep the coping horizontal while the bottom corners sit flush on
    // the slope. A level shoe would float on the downhill side.
    const begin = shell.positions.length
    shell.box(dark, x, base + 0.132, 0, 0.57, 0.35, 0.783)
    for (let j = begin; j < shell.positions.length; j += 3)
      if (shell.positions[j + 1] < base) {
        shell.positions[j + 1] = ground(shell.positions[j], shell.positions[j + 2]) - 0.024
      }
    shell.box(trim, x, base + 0.339, 0, 0.542, 0.064, 0.681)
    shell.box(blue, x, base + 0.604, 0, 0.469, 0.478, 0.573)
    shell.box(gold, x, base + 0.865, 0, 0.474, 0.046, 0.572)
    shell.box(dark, x, base + 0.947, 0, 0.434, 0.13, 0.448)
    for (const face of sides) {
      const lip = face * 0.205
      shell.sheet(blue, 20, 1, (u, v) => arc(u, 0.092 + 0.15 * v, face * 0.193))
      shell.sheet(gold, 20, 1, (u, v) => arc(u, 0.268 + 0.025 * v, face * 0.194))
      light.sheet(accent, 20, 1, (u, v) => arc(u, 0.122 + 0.087 * v, lip))
      shell.box(
        blue,
        side * (r + 0.167),
        (base + 0.985 + spring) / 2,
        face * 0.193,
        0.16,
        spring - base - 0.985,
        0.012,
      )
      light.box(
        accent,
        side * (r + 0.166),
        (base + 1.012 + spring) / 2,
        lip,
        0.096,
        spring - base - 1.012,
        0.011,
      )
      for (let i = 0; i < 3; i++) {
        const at = base + 0.426 + i * 0.127
        light.box(i === 0 ? accent : chalk, x, at, face * 0.296, 0.276, 0.047, 0.013)
      }
      for (let i = 0; i < 4; i++) {
        const a = 0.179 + i * 0.037
        light.sheet(i === 0 ? chalk : accent, 2, 1, (u, v) =>
          arc(a + 0.013 * u + 0.016 * v, 0.013 + 0.33 * v, face * 0.213),
        )
      }
      // A soft inner edge leaves the full driveable aperture transparent.
      light.sheet(accent, 1, 6, (u, v) => [
        side * (r - 0.59 * v),
        lerp(base + 0.096, spring, u),
        lip,
        0.28 * (1 - v) ** 3,
      ])
      light.sheet(accent, 20, 6, (u, v) => [...arc(u, -0.59 * v, lip), 0.28 * (1 - v) ** 3])
      light.sheet(chalk, 20, 1, (u, v) => arc(u, -0.019 + 0.053 * v, lip))
    }
    light.box(chalk, side * r, (base + 0.109 + spring) / 2, 0, 0.053, spring - base - 0.109, 0.283)
    for (let j = 0; j < 5; j++) {
      shell.sheet(blue, 1, 1, (u, v) => [
        side * (r + 0.372),
        base + 1.056 + j * 0.107 + 0.046 * u,
        -0.088 + 0.176 * v,
      ])
    }
  }
}

// Draw the start and finish inscriptions as strokes so they stay legible
// at any pixel ratio, without a font download or a separate texture.
function nameplate(light, at, finish) {
  const pen = (...path) => {
    for (let i = 2; i < path.length; i += 2) {
      const x = path[i - 2],
        y = path[i - 1],
        dx = path[i] - x,
        dy = path[i + 1] - y
      const k = 0.045 / Math.hypot(dx, dy)
      const p = (u, v) =>
        at(
          (x + dx * u + (dy * v + dx * (2 * u - 1)) * k - 1.12) * 0.574,
          (y + dy * u + (-dx * v + dy * (2 * u - 1)) * k - 0.5) * 0.555,
        )
      light.patch(chalk, p(0, -1), p(1, -1), p(1, 1), p(0, 1))
    }
  }
  if (finish) {
    // 终
    pen(0.238, 0.956, 0.065, 0.604, 0.265, 0.644, 0.074, 0.318, 0.318, 0.372)
    pen(0.062, 0.091, 0.32, 0.206)
    pen(0.583, 0.945, 0.418, 0.701)
    pen(0.531, 0.838, 0.895, 0.838, 0.732, 0.592, 0.409, 0.41)
    pen(0.517, 0.752, 0.709, 0.542, 0.986, 0.421)
    pen(0.616, 0.376, 0.799, 0.296)
    pen(0.504, 0.172, 0.872, 0.047)
  } else {
    // 起
    pen(0.106, 0.788, 0.482, 0.788)
    pen(0.293, 0.943, 0.293, 0.565)
    pen(0.058, 0.568, 0.517, 0.568)
    pen(0.32, 0.556, 0.32, 0.171)
    pen(0.332, 0.383, 0.478, 0.383)
    pen(0.16, 0.394, 0.119, 0.18, 0.061, 0.064)
    pen(0.164, 0.265, 0.359, 0.105, 0.548, 0.06, 0.972, 0.06)
    pen(0.598, 0.88, 0.911, 0.88, 0.911, 0.583, 0.606, 0.583, 0.606, 0.252, 0.907, 0.252, 0.953, 0.37)
  }
  // 点
  pen(1.65, 0.954, 1.65, 0.659)
  pen(1.667, 0.83, 2.058, 0.83)
  pen(1.329, 0.638, 2.017, 0.638, 2.017, 0.337, 1.329, 0.337, 1.329, 0.638)
  for (let i = 0; i < 4; i++) pen(1.331 + i * 0.225, 0.207, 1.239 + i * 0.282, 0.064)
}

function display(shell, light, course, index, accent, top) {
  const start = index === 0,
    finish = index === course.gates.length - 1
  const h = top + 0.136
  const width = start || finish ? 1.65 : 1.236
  for (const [fill, w, y, d] of [
    [trim, width + 0.031, 0.499, 0.154],
    [dark, width, 0.468, 0.216],
  ]) {
    const outline = [
      [-w + 0.21, -y],
      [w - 0.21, -y],
      [w, -y * 0.41],
      [w, y * 0.41],
      [w - 0.21, y],
      [-w + 0.21, y],
      [-w, y * 0.41],
      [-w, -y * 0.41],
    ]
    shell.loft(fill, [-d, d], 8, (z, a) => {
      const [u, v] = outline[Math.round((a * 4) / Math.PI)]
      return [u, h + v, z]
    })
  }
  for (const face of sides) {
    const at = (x, y) => [x * face, h + y, 0.235 * face]
    if (start || finish) {
      nameplate(light, at, finish)
      for (const side of sides) {
        for (let x = 0; x < 4; x++)
          for (let y = 0; y < 4; y++) {
            if ((x + y) % 2) continue
            const a = side * (0.877 + x * 0.129),
              b = -0.258 + y * 0.129
            light.patch(
              y % 2 ? accent : chalk,
              at(a, b),
              at(a + 0.129 * side, b),
              at(a + 0.129 * side, b + 0.129),
              at(a, b + 0.129),
            )
          }
      }
    } else {
      // Count the start as gate one, matching the race display.
      const strokes = [
        'abcdef',
        'bc',
        'abged',
        'abgcd',
        'fgbc',
        'afgcd',
        'afgecd',
        'abc',
        'abcdefg',
        'afgbcd',
      ]
      const bars = [
        [0, 0.26, 0.267, 0.064],
        [0.133, 0.131, 0.061, 0.244],
        [0.133, -0.131, 0.061, 0.244],
        [0, -0.26, 0.267, 0.064],
        [-0.133, -0.131, 0.061, 0.244],
        [-0.133, 0.131, 0.061, 0.244],
        [0, 0, 0.259, 0.06],
      ]
      const label = String(index + 1).padStart(2, '0')
      for (let i = 0; i < label.length; i++) {
        const x = (i - (label.length - 1) * 0.5) * 0.437
        for (const segment of strokes[Number(label[i])]) {
          const [u, v, w, t] = bars[segment.charCodeAt(0) - 97]
          light.box(chalk, ...at(x + u, v), w, t, 0.012)
        }
      }
      for (const side of sides) {
        for (const offset of [0.88, 1.05])
          for (const up of sides) {
            const a = offset * side,
              b = (offset - 0.167) * side
            light.patch(
              accent,
              at(a, 0.19 * up),
              at(a - 0.085 * side, 0.19 * up),
              at(b - 0.085 * side, 0),
              at(b, 0),
            )
          }
      }
    }
    light.box(accent, ...at(0, -0.396), width * 1.29, 0.026, 0.012)
  }
}

function markings(light, { r, ground, reach, approach }, accent, checkers) {
  const surface = (x, z, y = 0.056) => [x, ground(x, z) + y, z]
  for (const side of sides) {
    for (const sign of sides) {
      const d = reach(side, sign, sign === 1 ? 4.45 : 3.4)
      light.sheet(accent, 1, 10, (u, v) => [
        ...surface(side * (r - 0.097 - 0.111 * u), sign * (0.27 + v * d)),
        0.84 * (1 - v) ** 1.6,
      ])
    }
  }
  if (checkers) {
    const columns = Math.max(12, Math.round(r / 0.168))
    for (let i = 0; i < columns; i++)
      for (let j = 0; j < 2; j++) {
        light.sheet((i + j) % 2 ? dark : chalk, 1, 1, (u, v) =>
          surface((((i + u) / columns) * 2 - 1) * r, (j + v - 1) * 0.294),
        )
      }
  }
  for (const side of sides) {
    light.sheet(accent, 22, 1, (u, v) =>
      surface((2 * u - 1) * r, side * ((checkers ? 0.329 : 0.052) + 0.077 * v)),
    )
  }
  // Light travels from the nearest chevron towards the timing line.
  for (let i = 0; i < 3; i++) {
    for (const side of sides) {
      const stripe = (u, v) =>
        surface(
          side * u * Math.min(1.3, r * 0.45),
          (1.14 + 2.263 * i + 0.914 * u + 0.357 * v) * approach,
          0.069,
        )
      light.chase(i * 1.54, () => light.sheet(accent, 5, 2, stripe))
    }
  }
}

export function gateModel(course, index) {
  const shell = new Panels(),
    signals = new Signals()
  const gate = course.gates[index],
    road = deck(gate, course.radius)
  const { r, ground } = road
  const finish = index === course.gates.length - 1
  const accent = finish ? warm : ice
  // footCeiling is the highest standing foot position. Use the remaining
  // headroom for a lower crown on a road beneath a viaduct.
  const clearance = footCeiling(gate.x, gate.z, gate.y) - gate.y
  const top = Math.min(5.136 + Math.max(0, ground(r, 0), ground(-r, 0)), Math.max(2.9, clearance + 1.14))
  arch(shell, signals, r, ground, accent, top)
  display(shell, signals, course, index, accent, top)
  markings(signals, road, accent, index === 0 || finish)
  const lights = signals.finish()
  const { bands } = signals
  return {
    body: shell.geometry(),
    lights,
    radius: r,
    top,
    animate(time) {
      const colors = lights.attributes.color
      for (const [a, b, phase] of bands) {
        const opacity = 0.36 + 0.64 * (0.5 + 0.5 * Math.cos(time * 6.8 + phase)) ** 1.5
        for (let k = a; k < b; k++) colors.setW(k, opacity)
      }
      const first = bands[0][0]
      colors.clearUpdateRanges()
      colors.addUpdateRange(first * 4, (colors.count - first) * 4)
      colors.needsUpdate = true
    },
  }
}

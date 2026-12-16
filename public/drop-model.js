import { Color } from 'three'
import { supplySpec } from './supplies.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Panels, sides, sin, cos, PI, lerp } from './ferry-mesh.js'

const pearl = 0xf5f2e7,
  nickel = 0xa3b2ba,
  graphite = 0x202b3a,
  rubber = 0x101a25
// Enamel, inset trim and running lights share the map's tier colour.
function livery(tier) {
  const { rank, name, color, scale } = supplySpec(tier)
  const accent = new Color(color)
  const inset = new Color(rank === 1 ? 0x046897 : rank === 2 ? 0x6436af : 0xc65c0e)
  const paint = accent.clone().lerp(inset, 0.21)
  const rim = accent.clone().lerp(new Color(pearl), 0.27)
  return {
    tier,
    name,
    rank,
    scale,
    accent,
    inset,
    paint,
    rim,
    nightTint: accent.clone().multiplyScalar(0.028),
  }
}
export const hoistBase = -0.374
export const caseTop = 0.948
export const nacelles = []
export const anchors = []
for (const i of sides)
  for (const j of sides) {
    nacelles.push([i * 1.225, j * 0.845])
    anchors.push([i * 0.445, j * 0.304])
  }

// Fold each design onto the top, both doors and the underside of the hoist.
function insignia(panel, { rank, accent, rim }, at) {
  function strip(color, x, y, w, h) {
    panel.patch(
      color,
      at(x - w / 2, y - h / 2),
      at(x + w / 2, y - h / 2),
      at(x + w / 2, y + h / 2),
      at(x - w / 2, y + h / 2),
    )
  }
  if (rank === 1) {
    for (const side of sides) {
      strip(accent, side * 0.272, 0, 0.073, 0.84)
      strip(accent, 0, side * 0.449, 0.617, 0.061)
      for (const r of [0.56, 0.776])
        panel.sheet(rim, 6, 1, (u, v) => {
          const a = (u - 0.5) * 1.08,
            radius = r + v * 0.067
          return at(side * radius * cos(a), radius * sin(a))
        })
    }
    strip(rim, 0, 0.307, 0.116, 0.048)
    strip(rim, 0, -0.309, 0.208, 0.058)
  } else if (rank === 2) {
    for (const side of sides) {
      strip(accent, side * 0.424, 0, 0.079, 0.756)
      strip(accent, 0, side * 0.405, 0.927, 0.066)
      for (const y of [-0.238, 0, 0.238]) strip(rim, side * 0.586, y, 0.159, 0.065)
      panel.patch(rim, at(0, 0.275), at(side * 0.294, 0.04), at(side * 0.294, -0.095), at(0, 0.126))
    }
    strip(rim, 0, -0.041, 0.119, 0.406)
  } else {
    panel.patch(rim, at(0, 0.485), at(0.54, 0.34), at(0, 0.195), at(-0.54, 0.34))
    for (let k = 0; k < 3; k++) {
      const y = 0.125 - k * 0.214
      for (const side of sides) {
        panel.patch(
          accent,
          at(0, y + 0.019),
          at(side * 0.546, y + 0.156),
          at(side * 0.546, y + 0.016),
          at(0, y - 0.121),
        )
        strip(rim, side * 0.715, y + 0.053, 0.073, 0.073)
      }
    }
  }
}

function terminalEnd(body, glow, skin, s) {
  // A curved ceramic end cap wraps around a small touch panel.
  body.shape(pearl, new RoundedBoxGeometry(0.117, 0.538, 0.807, 2, 0.054), s * 0.608, 0.448, 0)
  body.shape(graphite, new RoundedBoxGeometry(0.033, 0.357, 0.584, 1, 0.016), s * 0.665, 0.447, 0)
  insignia(glow, skin, (u, v) => [s * 0.683, 0.447 + 0.25 * v, -s * 0.24 * u])
  for (const k of sides) body.box(skin.inset, s * 0.665, 0.446, k * 0.349, 0.012, 0.178, 0.022)
  glow.box(skin.accent, s * 0.657, 0.745, 0, 0.008, 0.025, 0.291)
}

function chipEnd(body, glow, { accent, inset }, s) {
  // The contacts return over the rim of a raised square processor.
  for (let i = -3; i <= 3; i++) {
    body.box(nickel, s * 0.395, 0.933, i * 0.061, 0.121, 0.016, 0.033)
    body.box(nickel, i * 0.076, 0.933, s * 0.313, 0.038, 0.016, 0.122)
    glow.box(accent, s * 0.44, 0.943, i * 0.061, 0.028, 0.004, 0.026)
    glow.box(accent, i * 0.076, 0.943, s * 0.352, 0.031, 0.004, 0.028)
  }
  body.box(inset, s * 0.622, 0.497, 0, 0.028, 0.258, 0.532)
  body.box(rubber, s * 0.638, 0.512, 0, 0.01, 0.18, 0.462)
  body.rod(nickel, [s * 0.648, 0.562, -0.227], [s * 0.648, 0.562, 0.227], 0.032)
  for (let k = 0; k < 3; k++)
    body.box(graphite, s * 0.629, 0.258 + 0.04 * k, 0, 0.011, 0.017, 0.35 - 0.053 * k)
  for (const side of sides) {
    body.box(nickel, s * 0.645, 0.562, side * 0.218, 0.071, 0.083, 0.038)
    body.rod(graphite, [s * 0.663, 0.562, side * 0.218], [s * 0.686, 0.562, side * 0.218], 0.013, 0.013, 6)
    body.box(inset, s * 0.629, 0.335, side * 0.245, 0.013, 0.173, 0.017)
    glow.box(accent, s * 0.657, 0.745, side * 0.081, 0.008, 0.025, 0.134)
    for (let k = 0; k < 2; k++)
      glow.box(accent, s * 0.641, 0.249 + 0.055 * k, side * 0.085, 0.007, 0.019, 0.182, side * 0.38)
  }
}

function arrayEnd(body, glow, { accent, inset, rim, paint }, s) {
  // Three stepped drawers extend past the central shell. Separate guards
  // wrap the front and rear corners and keep the data lights recessed.
  for (let k = 0; k < 3; k++) {
    const y = 0.254 + 0.187 * k
    body.box(graphite, s * 0.692, y, 0, 0.191, 0.165, 0.848)
    body.box(inset, s * 0.785, y, 0, 0.027, 0.122, 0.754)
    body.box(rubber, s * 0.799, y, 0, 0.021, 0.089, 0.7)
    glow.box(accent, s * 0.813, y, -0.188, 0.008, 0.019, 0.27)
    for (let j = 0; j < 6; j++) body.box(nickel, s * 0.813, y, -0.003 + j * 0.041, 0.012, 0.054, 0.016)
    for (const z of [0.264, 0.314]) glow.box(rim, s * 0.813, y, z, 0.009, 0.035, 0.025)
    for (const face of sides) {
      body.box(paint, s * 0.696, y, face * 0.413, 0.194, 0.132, 0.066)
      body.box(rubber, s * 0.699, y, face * 0.45, 0.124, 0.076, 0.016)
      glow.box(accent, s * 0.697, y, face * 0.46, 0.068, 0.021, 0.009)
    }
  }
  for (const y of [0.119, 0.78]) {
    body.shape(paint, new RoundedBoxGeometry(0.256, 0.106, 0.967, 1, 0.026), s * 0.675, y, 0)
    body.box(inset, s * 0.792, y, 0, 0.032, 0.047, 0.761)
  }
  for (const face of sides) {
    body.box(nickel, s * 0.689, 0.852, face * 0.405, 0.192, 0.083, 0.144)
    body.box(graphite, s * 0.682, 0.891, face * 0.41, 0.12, 0.032, 0.058)
    body.box(inset, s * 0.259, 0.479, face * 0.464, 0.059, 0.303, 0.013)
    for (let k = 0; k < 3; k++)
      glow.box(accent, s * 0.259, 0.397 + 0.082 * k, face * 0.472, 0.032, 0.041, 0.007)
    body.box(nickel, s * 0.276, 0.939, face * 0.107, 0.012, 0.008, 0.17)
  }
}

function parcel(detail, skin) {
  const { paint, inset, accent, rim, rank } = skin
  const body = new Panels(),
    glow = new Panels()
  const slab = (c, y, w, h, d, r) => {
    if (detail) body.shape(c, new RoundedBoxGeometry(w, h, d, 1, r), 0, y, 0)
    else body.box(c, 0, y, 0, w, h, d)
  }
  slab(graphite, 0.1, 1.296, 0.19, 0.92, 0.055)
  slab(paint, 0.456, 1.25, 0.637, 0.884, rank === 1 ? 0.092 : 0.063)
  slab(rubber, 0.75, 1.303, 0.096, 0.942, 0.036)
  slab(paint, 0.84, 1.324, 0.145, 0.953, 0.045)
  if (detail) {
    slab(inset, 0.913, 1.06, 0.028, 0.688, 0.013)
    body.box(graphite, 0, 0.924, 0, 0.67, 0.022, 0.507)
    insignia(glow, skin, (u, v) => [u * 0.254, 0.936, -v * 0.254])
    for (const s of sides) {
      if (rank === 1) terminalEnd(body, glow, skin, s)
      else if (rank === 2) chipEnd(body, glow, skin, s)
      else arrayEnd(body, glow, skin, s)
      body.box(inset, 0, 0.479, s * 0.443, 0.68, 0.387, 0.014)
      body.box(graphite, 0, 0.48, s * 0.454, 0.652, 0.353, 0.014)
      insignia(glow, skin, (u, v) => [s * u * 0.271, 0.48 + v * 0.293, s * 0.462])
      body.box(rubber, 0, 0.86, s * 0.475, 0.378, 0.082, 0.011)
      for (let j = 0; j < 5; j++) {
        glow.box(j === 4 ? rim : accent, 0.058 * (j - 2), 0.86, s * 0.483, 0.036, 0.028, 0.008)
      }
      for (const k of sides) {
        const x = k * 0.5,
          z = s * 0.44
        // Reinforced feet, tie-down band, recessed latch and two rivets.
        body.box(rubber, x, 0.036, s * 0.326, 0.213, 0.072, 0.218)
        body.box(graphite, k * 0.544, 0.452, z, 0.113, 0.579, 0.049)
        body.box(inset, k * 0.544, 0.423, s * 0.467, 0.064, 0.442, 0.012)
        for (let i = 0; i < rank; i++) {
          glow.box(
            accent,
            k * 0.544,
            0.395 + 0.046 * (i - (rank - 1) * 0.5),
            s * 0.476,
            0.051,
            0.019,
            0.006,
            0,
            0,
            -k * 0.41,
          )
        }
        body.box(pearl, k * 0.437, 0.679, s * 0.466, 0.113, 0.237, 0.036)
        body.box(graphite, k * 0.437, 0.683, s * 0.487, 0.078, 0.148, 0.013)
        body.box(nickel, k * 0.437, 0.657, s * 0.503, 0.105, 0.055, 0.031)
        for (const dy of [-0.094, 0.094])
          body.rod(
            rubber,
            [k * 0.437, 0.679 + dy, s * 0.483],
            [k * 0.437, 0.679 + dy, s * 0.49],
            0.011,
            0.011,
            6,
          )
        body.box(nickel, k * 0.444, 0.89, s * 0.397, 0.138, 0.053, 0.161)
        body.box(pearl, k * 0.444, 0.891, s * 0.474, 0.138, 0.052, 0.024)
        body.box(inset, k * 0.612, 0.448, s * 0.35, 0.033, 0.51, 0.064)
        body.box(k < 0 ? pearl : rim, k * 0.283, 0.752, s * 0.474, 0.092, 0.021, 0.007)
      }
    }
    for (const [x, z] of anchors) {
      body.rod(graphite, [x, 0.92, z], [x, 0.938, z], 0.068, 0.055)
      body.rod(nickel, [x, 0.938, z], [x, caseTop, z], 0.044, 0.044)
    }
    if (rank !== 2)
      for (let i = 0; i < 8; i++) {
        const w = i === 2 || i === 4 ? 0.013 : 0.007
        body.box(rubber, -0.362, 0.932, 0.132 + i * 0.017, 0.092, 0.009, w)
      }
  } else {
    body.box(graphite, 0, 0.486, 0, 0.616, 0.336, 0.896)
    body.box(inset, 0, 0.925, 0, 1.024, 2 * (caseTop - 0.925), 0.667)
    for (const s of sides) {
      if (rank === 3) body.box(inset, s * 0.698, 0.459, 0, 0.222, 0.762, 0.926)
      body.box(rim, s * 0.46, 0.54, 0, 0.105, 0.7, 0.931)
      for (let i = 0; i < rank; i++) {
        const y = 0.486 + 0.095 * (i - (rank - 1) * 0.5)
        body.patch(
          accent,
          [-0.19, y - 0.022, s * 0.45],
          [0.19, y - 0.022, s * 0.45],
          [0.19, y + 0.022, s * 0.45],
          [-0.19, y + 0.022, s * 0.45],
        )
      }
      body.box(rubber, s * 0.492, 0.036, 0, 0.209, 0.072, 0.829)
    }
  }
  return { body: body.geometry(), glow: detail ? glow.geometry() : null }
}

function duct(p, x, z, detail, skin) {
  const { body, glow } = p
  const { rank, paint, accent, rim } = skin
  const shell = (panel, c, section) =>
    panel.loft(c, section, detail ? 28 : 10, ([r, y], a) => [x + r * sin(a), y, z + r * cos(a)], false)
  if (!detail) {
    shell(body, paint, [
      [0.623, -0.109],
      [0.623, 0.087],
      [0.495, 0.087],
      [0.495, -0.109],
      [0.623, -0.109],
    ])
    body.rod(graphite, [x, -0.12, z], [x, 0.086, z], 0.142, 0.123, 6)
    return
  }
  shell(body, graphite, [
    [0.539, 0.085],
    [0.519, 0.039],
    [0.515, -0.057],
    [0.545, -0.112],
    [0.592, -0.116],
    [0.616, -0.088],
  ])
  shell(body, pearl, [
    [0.616, -0.088],
    [0.635, -0.024],
    [0.635, 0.046],
    [0.608, 0.093],
    [0.564, 0.103],
    [0.539, 0.085],
  ])
  shell(body, paint, [
    [0.613, -0.094],
    [0.63, -0.048],
    [0.635, -0.032],
  ])
  shell(body, graphite, [
    [0.635, 0.007],
    [0.636, 0.026],
  ])
  shell(glow, accent, [
    [0.565, -0.117],
    [0.596, -0.117],
  ])
  shell(glow, rim, [
    [0.598, 0.096],
    [0.58, 0.102],
  ])
  if (rank === 3)
    for (let j = 0; j < 3; j++) {
      glow.sheet(accent, 6, 1, (u, v) => {
        const a = (2 * PI * j) / 3 + 0.76 + u * 0.93
        return [x + 0.642 * sin(a), 0.008 + 0.016 * v, z + 0.642 * cos(a)]
      })
    }
  // The fixed spars are below the moving impeller.
  for (let i = 0; i < 3; i++) {
    const a = (i * PI * 2) / 3 + 0.22
    body.box(nickel, x + 0.322 * sin(a), -0.086, z + 0.322 * cos(a), 0.042, 0.035, 0.446, 0, a)
    body.sheet(graphite, 3, 1, (u, v) => {
      const phase = a + u * 0.37,
        r = 0.568 + 0.043 * v
      return [x + r * sin(phase), 0.105 - 0.01 * v, z + r * cos(phase)]
    })
  }
  body.rod(graphite, [x, -0.147, z], [x, 0.075, z], 0.143, 0.126, 16)
  body.rod(pearl, [x, 0.075, z], [x, 0.118, z], 0.13, 0.079, 16)
  body.rod(paint, [x, 0.118, z], [x, 0.128, z], 0.069, 0.063, 12)
  glow.rod(accent, [x, -0.159, z], [x, -0.149, z], 0.075, 0.075, 10)
}

function impeller({ rim }) {
  const blades = new Panels()
  for (let i = 0; i < 5; i++) {
    function blade(c, r0, r1) {
      blades.sheet(c, 3, 1, (u, v) => {
        const r = lerp(r0, r1, u)
        const a = i * ((2 * PI) / 5) + 0.73 * r + (v - 0.5) * (0.67 - 0.93 * r)
        return [r * sin(a), 0.008 + (v - 0.5) * (0.09 - 0.109 * r), r * cos(a)]
      })
    }
    blade(0x384c5c, 0.109, 0.453)
    blade(rim, 0.453, 0.492)
  }
  return blades.geometry()
}

function courier(detail, skin) {
  const { paint, accent, rim, rank } = skin
  const body = new Panels(),
    glow = new Panels()
  // Broad radiused section lets the top wrap around the dark waist.
  const profile = (layer, c, rings, cap = false) => {
    const curve = (t) => Math.sign(t) * Math.abs(t) ** 0.63
    layer.loft(
      c,
      rings,
      detail ? 28 : 10,
      ([y, r], a) => [0.676 * r * curve(sin(a)), y, 0.762 * r * curve(cos(a))],
      cap,
    )
  }
  if (detail) {
    profile(
      body,
      graphite,
      [
        [-0.327, 0.76],
        [-0.303, 0.894],
        [-0.184, 0.992],
        [-0.071, 1],
      ],
      true,
    )
    profile(body, 0x164052, [
      [-0.086, 1.007],
      [0.053, 1.014],
      [0.132, 0.976],
    ])
    profile(
      body,
      pearl,
      [
        [0.108, 0.99],
        [0.167, 0.972],
        [0.248, 0.884],
        [0.32, 0.694],
        [0.347, 0.462],
      ],
      true,
    )
    profile(body, paint, [
      [0.102, 0.995],
      [0.15, 0.984],
    ])
    profile(glow, accent, [
      [-0.168, 0.998],
      [-0.137, 1.01],
    ])
    profile(body, nickel, [
      [0.313, 0.723],
      [0.321, 0.705],
    ])
    profile(body, nickel, [
      [-0.292, 0.916],
      [-0.263, 0.942],
    ])
    body.box(nickel, 0, 0.349, 0, 0.435, 0.012, 0.473)
    body.box(0x1d3c4a, 0, 0.354, 0, 0.392, 0.021, 0.426)
    insignia(glow, skin, (u, v) => [u * 0.181, 0.366, -v * 0.213])
    for (const s of sides) {
      for (let k = 0; k < 5; k++)
        body.box(graphite, 0.517 * s, 0.294, -0.157 + 0.078 * k, 0.113, 0.016, 0.034, 0, 0, -s * 0.49)
      body.box(graphite, s * 0.679, 0.004, 0, 0.023, 0.129, 0.429)
      glow.box(rim, s * 0.694, 0.013, 0, 0.013, 0.021, 0.32)
      for (let k = 0; k < rank; k++)
        glow.box(accent, s * 0.695, -0.028, (k - (rank - 1) * 0.5) * 0.092, 0.012, 0.017, 0.057)
      body.box(nickel, 0, 0.328, s * 0.435, 0.381, 0.021, 0.103, s * 0.197)
      for (let k = 0; k < 7; k++)
        body.box(
          s < 0 ? graphite : paint,
          -0.145 + 0.048 * k,
          0.339,
          s * 0.431,
          0.021,
          0.008,
          0.062,
          s * 0.197,
        )
      body.box(rubber, 0, -0.013, s * 0.769, 0.438, 0.142, 0.032)
      insignia(glow, skin, (u, v) => [s * 0.114 * u, -0.006 + 0.113 * v, s * 0.789])
      for (const k of sides) {
        body.box(nickel, k * 0.296, -0.012, s * 0.756, 0.128, 0.096, 0.048)
        glow.box(s === 1 ? accent : rim, k * 0.296, -0.007, s * 0.784, 0.102, 0.049, 0.018)
      }
    }
    for (const s of sides) {
      body.box(nickel, 0.529 * s, -0.259, 0, 0.065, 0.045, 0.39, 0, 0, s * 0.334)
      glow.box(rim, 0.535 * s, -0.278, 0, 0.036, 0.017, 0.267)
      for (let i = 0; i < 3; i++) body.box(nickel, (i - 1) * 0.073, -0.324, s * 0.491, 0.041, 0.019, 0.112)
    }
    body.box(nickel, 0, -0.313, 0, 0.806, 0.042, 0.62)
    body.box(rubber, 0, -0.338, 0, 0.508, 0.027, 0.475)
    insignia(glow, skin, (u, v) => [u * 0.213, -0.353, v * 0.233])
  } else {
    profile(
      body,
      graphite,
      [
        [-0.308, 0.79],
        [-0.12, 1],
        [0.114, 1],
      ],
      true,
    )
    profile(body, paint, [
      [0.028, 1.006],
      [0.116, 1.006],
    ])
    profile(
      body,
      pearl,
      [
        [0.114, 1],
        [0.308, 0.73],
      ],
      true,
    )
  }
  for (const [x, z] of nacelles) {
    const sx = Math.sign(x),
      sz = Math.sign(z)
    // End each arm inside the duct wall, leaving the rotating disc clear.
    body.box(graphite, 0.549 * sx, -0.018, 0.451 * sz, 0.438, 0.148, 0.187, 0, -sx * sz * 0.514)
    if (detail) {
      body.box(pearl, 0.548 * sx, 0.067, 0.449 * sz, 0.428, 0.052, 0.149, 0, -sx * sz * 0.514)
      body.box(paint, 0.646 * sx, 0.098, 0.508 * sz, 0.04, 0.013, 0.154, 0, -sx * sz * 0.514)
      body.rod(nickel, [sx * 0.386, -0.184, sz * 0.527], [sx * 0.72, -0.076, sz * 0.549], 0.041, 0.03, 7)
    }
    duct({ body, glow }, x, z, detail, skin)
  }
  if (detail)
    for (const [x, z] of anchors) {
      body.rod(graphite, [x, hoistBase, z], [x, -0.211, z], 0.075, 0.107)
      glow.rod(rim, [x, hoistBase - 0.008, z], [x, hoistBase, z], 0.049, 0.049)
    }
  return { body: body.geometry(), glow: detail ? glow.geometry() : null }
}

// All three delivery slots borrow the same immutable buffers for a tier.
// Switching a slot must never recolour an in-flight neighbour.
const cache = new Map()
const cable = new Panels()
cable.rod(graphite, [0, -1, 0], [0, 0, 0], 0.011, 0.011, 5)
const wire = cable.geometry()
export function dropModels(tier = 'storage') {
  if (cache.has(tier)) return cache.get(tier)
  const skin = livery(tier)
  const models = {
    skin,
    caseNear: parcel(true, skin),
    caseFar: parcel(false, skin),
    craftNear: courier(true, skin),
    craftFar: courier(false, skin),
    rotor: impeller(skin),
    cables: wire,
  }
  cache.set(tier, models)
  return models
}

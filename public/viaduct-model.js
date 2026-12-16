import * as T from 'three'
import { deckBounds, tramSoffit, tramSpan } from './viaduct.js'

// Build in the same local frame as the main trusses. Steelwork.finish bends
// the complete section, so the barrel follows the curve at both openings.
export function approachSpans(parts, span, elevation) {
  const { from, to } = deckBounds(span)
  const { x, w, d } = span
  const top = (u) => elevation(u - x) - 0.393
  function section(a, b, depth, lower, upper, colour, arch = false) {
    const count = arch ? 112 : Math.ceil(b - a)
    const geometry = new T.BoxGeometry(1, 1, depth, count)
    const p = geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      const t = p.getX(i) + 0.5
      // Cluster samples at the near-vertical springings.
      const u = a + (b - a) * (arch ? (1 - Math.cos(t * Math.PI)) / 2 : t)
      p.setX(i, u - x)
      p.setY(i, p.getY(i) < 0 ? lower(u) : upper(u))
    }
    parts.add(geometry, colour, [0, 0, 0], null)
  }
  const ground = () => -0.53
  section(from, x - w / 2 + 5, d - 0.74, ground, top, 0xced2d3)
  section(tramSpan.to, to, d - 0.74, ground, top, 0xced2d3)
  // The continuous white vault and recessed fascia meet the end diaphragm.
  const a = tramSpan.from,
    b = tramSpan.to
  section(a, b, d - 0.5, tramSoffit, top, 0xf5f4ef, true)
  section(
    a,
    b,
    d - 0.12,
    (u) => tramSoffit(u) + 0.065,
    (u) => tramSoffit(u) + 0.28,
    0xf9f9f5,
    true,
  )
  for (const [u, sign] of [
    [a, -1],
    [b, 1],
  ]) {
    const height = top(u) + 0.32
    parts.box(0xf3f3f0, u + 0.27 * sign - x, height / 2 - 0.32, 0, 0.54, height, d - 0.17)
  }
}

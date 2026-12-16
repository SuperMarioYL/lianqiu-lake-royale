// The two blue bands in the B aerial have no verified function. The western
// one sits below the lawn, clear of the adjoining curved lane in this scene.
export const slopeBand = [
  [230.8, -1265],
  [261.5, -1246.2],
]

export const lawnBand = [
  [225, -1309],
  [261, -1281],
]
export const slopeWidth = 2.7
export const lawnWidth = 3.8

export function onSlopeBand(x, z, margin) {
  if (x < 225 || x > 267 || z < -1271 || z > -1240) return false
  const [[a, b], [c, d]] = slopeBand
  const dx = c - a,
    dz = d - b
  const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)))
  return (x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 < (slopeWidth / 2 + margin) ** 2
}

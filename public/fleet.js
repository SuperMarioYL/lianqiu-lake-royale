// Body dimensions in metres. Speed limits are metres per second. The
// collision footprint excludes cosmetic trim.
const models = [
  { name: '问界 M9', length: 5.285, width: 2.026, height: 1.845, wheelbase: 3.125 },
  { name: '智界 S7', length: 4.971, width: 1.963, height: 1.474, wheelbase: 2.95 },
  { name: '尊界 S800', length: 5.48, width: 2.0, height: 1.542, wheelbase: 3.37 },
  { name: '智界 V9', length: 5.359, width: 2.009, height: 1.879, wheelbase: 3.25 },
].map((model) => ({ ...model, kind: 'car', speedLimit: 21 }))

const motorcycle = {
  kind: 'bike',
  name: '澜影 R1',
  length: 2.15,
  width: 0.83,
  height: 1.28,
  wheelbase: 1.46,
  speedLimit: 25,
}

// Existing garage IDs and shared links keep their original car models.
export function isMotorcycle(id) {
  return Number.isInteger(id) && id >= 8 && id < 12
}

export function vehicleSpec(id = 0) {
  return isMotorcycle(id) ? motorcycle : models[id % models.length]
}

// The front fork and the server's steering arc use the same tangent.
// Keep the bike agile when parking, with a wider turning radius at speed.
export function motorcycleSteeringTangent(speed, steer) {
  const v = Math.abs(speed)
  return Math.max(-1, Math.min(1, steer)) / (1.7 + v * (0.08 + 0.005 * v))
}

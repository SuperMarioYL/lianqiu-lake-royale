import { motorcycleSteeringTangent } from './fleet.js'

// Chassis and rider share the same rigid steering-head transform. Coordinates
// are bike-local metres: +X right, +Y up, -Z forward, before body roll.
export const saddle = [0, 0.83, 0.09]
export const footrest = (side) => [side * 0.234, 0.355, 0.15]
export const frontHub = [0, 0.316, -0.73]
export const rearHub = [0, 0.33, 0.73]
export const rake = Math.atan2(0.261, 0.731)
export const steeringAngle = (speed, steer) =>
  -Math.atan(motorcycleSteeringTangent(speed, steer) / Math.cos(rake))

// Angle around the raked fork (right-handed). This is deliberately a
// rotation of the grips, not a lateral translation at full steering lock.
export function handleGrip(side, angle = 0) {
  const x = side * 0.335,
    z = 0.113
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const t = x * s + z * Math.cos(rake) * (1 - c)
  return [c * x + z * Math.cos(rake) * s, 1.047 + Math.sin(rake) * t, -0.356 - Math.cos(rake) * t]
}

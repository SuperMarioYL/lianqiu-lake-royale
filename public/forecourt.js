import { platformFrame, platformPoint, stations } from './paths.js'
import { terrainAt } from './terrain.js'

export const spring = platformFrame(stations.find((s) => s.name === '春笋站'))
const { dx, dz } = spring
export function plot(u, v) {
  const { x, z } = platformPoint(spring, u, v)
  return [x, z]
}
// The paved forecourt sits between the wooden canopy and the peaked hall.
// Coordinates are along the platform, then back from the rail.
export const squareCentre = [plot(-11.8, 11), plot(19, 11), plot(33, 11.25)]
export const squareHalf = 6.3
export function inSquare(x, z) {
  const a = x - spring.x,
    b = z - spring.z
  const u = dx * a + dz * b,
    v = dx * b - dz * a
  return u > -18.2 && u < 39.5 && v > 4.56 && v < 18.1
}
export const stepWidth = 8.5
const start = 6.16,
  depth = 0.58
export const stairTreads = Array.from({ length: 16 }, (_, i) => {
  const front = start + i * depth
  const back = front + depth
  let y = 0
  for (let u = -stepWidth / 2; u <= stepWidth / 2; u += 0.25) y = Math.max(y, terrainAt(...plot(u, back)))
  return { front, back, y: y + 0.018 }
})
export function squareLevel(x, z, ground) {
  if (Math.abs(x - spring.x) > 20 || Math.abs(z - spring.z) > 20) return ground
  const a = x - spring.x,
    b = z - spring.z
  if (Math.abs(dx * a + dz * b) > stepWidth / 2) return ground
  const v = dx * b - dz * a
  const tread = stairTreads[Math.floor((v - start) / depth)]
  return tread ? Math.max(ground, tread.y) : ground
}
export const borderBeds = [-10.2, 10.2].map((u) => {
  const length = 9.7,
    width = 1.46,
    v = 7.45
  const ring = [
    [-1, -1],
    [-1, 1],
    [1, 1],
    [1, -1],
  ].map(([a, b]) => plot(u + a * length * 0.5, v + b * width * 0.5))
  return { u, v, length, width, ring }
})

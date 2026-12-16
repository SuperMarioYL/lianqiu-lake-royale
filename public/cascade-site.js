// Local metres along each wing and out towards the pool. The rock shelves,
// spray, reflection and server-side footprints share these same two frames.
import { buildings } from './footprints.js'

const { ring } = buildings.find((b) => b.style === 'cascade')
function wing(edge, start, end, channels) {
  const [x, z] = ring[edge],
    [u, v] = ring[edge + 1]
  const length = Math.hypot(u - x, v - z)
  const dx = (u - x) / length,
    dz = (v - z) / length
  const point = (s, d) => [x + s * dx - d * dz, z + s * dz + d * dx]
  // Match the Forest Town ground-floor window centres in terraces.js.
  const count = Math.max(1, Math.floor((length - 0.8) / 4.1))
  const pitch = (length - 0.8) / count
  return { x, z, dx, dz, length, point, start, end, channels, count, pitch }
}
export const wings = [
  wing(6, 10.5, 26.8, [
    [11.5, 13.3],
    [14.1, 22.2],
    [23.4, 25.8],
  ]),
  wing(7, 13.2, 34.2, [
    [14.5, 17.7],
    [18.4, 23.5],
    [25.3, 29.1],
    [30.8, 32.6],
  ]),
]
const [left, right] = wings.map((w) => w.point)
const bank = [
  left(10.5, 4.15),
  left(26.8, 4.15),
  [115.9, 693.8],
  right(13.2, 4.15),
  right(34.2, 4.15),
  right(34.2, 8.85),
  right(13.2, 8.85),
  [106.7, 694.9],
  left(26.8, 8.85),
  left(10.5, 8.85),
]

// Round the banks without overshooting a neighbouring path. Keep a narrow
// strip of water under the bottom shelf so spray always lands in the pool.
function soften(control) {
  const points = []
  for (let i = 0; i < control.length; i++) {
    const [x, z] = control[i],
      [u, v] = control[(i + 1) % control.length]
    for (const t of [0.19, 0.81]) points.push([x + (u - x) * t, z + (v - z) * t])
  }
  return points
}
const pond = soften([
  [97.7, 682],
  left(11, 6.1),
  left(26.8, 6.3),
  [113.2, 694],
  right(13.2, 6.2),
  right(33.6, 6.3),
  [96.8, 714.8],
  [94, 715.2],
  [92.6, 718.9],
  [88.4, 719.3],
  [86.2, 716.3],
  [85.8, 711.6],
  [89.5, 706.4],
  [90.1, 704.1],
  [92.7, 698.7],
  [93, 695.3],
  [94.7, 689.4],
  [96.7, 686.8],
])
const upper = soften([
  [130, 653],
  [137, 652],
  [145, 656],
  [149, 655.7],
  [157, 650.2],
  [165, 649.6],
  [171, 652.8],
  [169.6, 658],
  [163, 659],
  [158, 662],
  [158.9, 666],
  [168, 667.2],
  [177.3, 673],
  [180.8, 679.8],
  [175, 680.6],
  [169, 675.6],
  [162.8, 675],
  [155.7, 676.6],
  [150.5, 673],
  [151.3, 664.7],
  [146, 661],
  [141.9, 661.7],
  [137.3, 659.7],
  [133.7, 657.3],
])
const brook = soften([
  [157.9, 729],
  [161, 725.2],
  [169.8, 721.8],
  [175, 724.1],
  [179.2, 723.6],
  [184, 717.1],
  [188, 714.5],
  [189.5, 706.4],
  [192.8, 703.2],
  [198, 704.8],
  [198.6, 710.6],
  [194.3, 714.8],
  [195.3, 718],
  [200.9, 720],
  [206.9, 720.5],
  [211, 726.6],
  [208, 732.8],
  [209, 739],
  [213.3, 742.5],
  [210.3, 748.7],
  [204.5, 749.4],
  [199.7, 745],
  [202.5, 739],
  [201.8, 731.2],
  [198.6, 726.2],
  [192.3, 725.7],
  [189.6, 723.1],
  [183.5, 728.3],
  [177.8, 731.1],
  [169, 729.1],
  [162.5, 730.8],
])
export const cascadeSites = [
  { ring: bank, h: 2.44 },
  ...[pond, upper, brook].map((ring) => ({ ring, h: 0.24 })),
]

// Pines rooted in the centre spur and the two flanks, plus the upper stream.
export const cascadeTrees = [
  [109.5, 694.5],
  [99.2, 682.7],
  [96.8, 712.2],
  [168.6, 664.4],
]

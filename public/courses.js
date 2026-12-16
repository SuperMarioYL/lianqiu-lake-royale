import { pointAt, streets } from './paths.js'
import { moonAprons, moonZ } from './viaduct.js'
import { groundY } from './world.js'

// Distances along the existing paving, in race order (some runs go backwards).
// Tighter bends get more gates so the direct line between markers stays usable.
function street(index, ...distances) {
  return distances.map((s) => pointAt(streets[index], s))
}

// The diagonal is narrower than a gate. Put one on each bend, nudged
// towards the inside, so the straight line between them clears both rails.
const moonGate = (x, offset = 0) => ({ x, z: moonZ(x) + offset })
const [finishX, finishZ] = moonAprons[1][1]
const moon = [
  moonGate(-82),
  moonGate(-54),
  moonGate(-5),
  moonGate(40, -0.25),
  moonGate(69, 0.25),
  { x: finishX, z: finishZ },
]

const routes = [
  ['月亮桥', moon],
  ['彩虹桥弯道', street(1, 138, 196, 260, 323, 386, 439)],
  ['山顶滑降', street(185, 267, 224, 160, 95, 41, 9)],
  ['水镇回廊', street(216, 12, 44, 81, 103, 139)],
  ['轴线长廊', street(76, 28, 73, 145, 212, 273, 307)],
  ['学院穿行', street(21, 574, 662, 724, 777, 815, 849)],
  ['森林速降', street(152, 17, 43, 73, 103, 132, 166)],
  ['广场折返', street(51, 25, 53, 103, 164, 189, 238)],
  ['街区穿梭', street(114, 88, 154, 184, 219)],
  ['轴线花园', street(11, 13, 52, 81, 99, 148, 198)],
  ['湖畔林道', street(46, 79, 121, 166, 205, 239)],
  ['柳岸入弯', street(46, 611, 568, 524, 457, 420, 363)],
  ['湖滨小弯', street(23, 574, 592, 620, 644, 662, 699)],
  ['春笋林径', street(160, 191, 135, 108, 87, 64, 24)],
  ['山麓回转', street(70, 218, 190, 153, 117, 90, 12)],
  ['水湾远眺', street(2, 119, 143, 168, 211, 244)],
  ['连拱桥畔', street(12, 87, 136, 188, 208, 227, 283)],
  ['长堤追风', street(8, 363, 292, 202, 170, 133, 53)],
]

export const courses = routes.map(([name, points], id) => {
  let length = 0
  const gates = points.map(({ x, z }, i) => {
    const before = points[Math.max(0, i - 1)]
    const after = points[Math.min(points.length - 1, i + 1)]
    length += Math.hypot(x - before.x, z - before.z)
    const yaw = Math.atan2(after.x - before.x, before.z - after.z)
    return { x, y: groundY(x, z), z, yaw }
  })
  return { id, name, gates, length: Math.round(length), radius: 4.6 }
})

export function nearestCourse(x, z) {
  let best = Infinity,
    nearest
  for (const course of courses) {
    const start = course.gates[0]
    const d = (start.x - x) ** 2 + (start.z - z) ** 2
    if (d < best) {
      nearest = course
      best = d
    }
  }
  return nearest
}

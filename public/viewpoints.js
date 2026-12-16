import { northArch } from './north-arch.js'
import { deckY } from './lake.js'
import { vehicleSpec } from './fleet.js'
import { stations, platformPoint, track, trackPoint, stationTime } from './paths.js'

// Shared, stable shot numbers for local links. Pose coordinates are
// [x, height above ground, z, target x, target height, target z, FOV].
const car = (id) => ({ name: vehicleSpec(id).name, car: id, pose: [0, 0, 0, 0, 0, 0, 39] })
export const shots = [
  { name: '练秋湖 · 滨水天际线', pose: [3, 13, 215, -14, 10, -60, 50] },
  { name: '月亮桥', pose: [-6, 3.4, 76, 0, -0.68, 2, 54] },
  { name: '彩虹桥', pose: [25, 4, -216, 48, 10, -318, 50] },
  { name: '湖景胶囊会议中心', pose: [-78, 4.5, 219, -121, 5.8, 158, 33] },
  { name: '滨水红楼', pose: [-25, 7, 279, 90, 12, 132, 28] },
  { name: '湖畔小火车', pose: [134, 2.2, 536, 155, 2.1, 524, 54], stop: '春笋站' },
  { name: '南岸会馆', pose: [167, 3, 81, 218, 13, 92, 54] },
  { name: '折翼玻璃厅', pose: [-128, 3, 438, -214, 6, 412, 52] },
  { name: '城市街区', pose: [-78, 2, 109, -91, 14, 27, 58] },
  car(0),
  { name: '滨湖全景', pose: [128, 159, 368, -17, 2, -18, 56] },
  car(1),
  car(2),
  car(3),
  { name: '连拱桥', pose: [100, 4, -620, 119, 4, -557.5, 55] },
  { name: '水镇 · 乌篷船', pose: [127, 2.2, -851, 144.8, 1, -858, 53] },
  { name: '水镇 · 岛上人家', pose: [24, 103, -812, 135, 0, -915, 55] },
  { name: '水镇 · 木桥', pose: [217.5, 2.25, -892, 188.2, 1.5, -892, 53] },
  { name: '山顶聚落 · 钟塔', pose: [0, 11, -726, -195, 29, -723, 37] },
  { name: '山顶聚落 · 临水长廊', pose: [-43, 4, -798, -127, 7, -807, 52] },
  { name: '月亮桥 · 倒影', pose: [1, 52, 161, 6, 2, -49, 53] },
  { name: 'A9 · 北京时间', pose: [-138, 57, -663, -197, 70, -723, 31] },
  { name: '水镇 · 檐廊', pose: [151.13, 4.2, -880.7, 163.63, 2.7, -869.71, 53] },
  { name: '全园 · 俯瞰', pose: [0, 1600, -342, 0, 0, -342, 50], plan: true },
  { name: '贝壳厅', pose: [-7, 9, -731, 18, 5.3, -653, 42] },
  { name: '森林小镇 · 春笋站', pose: [120, 9, 559, 201, 6, 498, 48], stop: '春笋站' },
  { name: '中央大道', pose: [3, 30, -229, 138, deckY(138, -282) + 1, -282, 55] },
  { name: '环湖列车 · 随行', pose: [0, 0, 0, 0, 0, 0, 58], follow: true },
  { name: '东湖水岸', pose: [33, 116, -1070, 10, 0, -684, 57] },
  { name: '湖畔穹顶', pose: [-101, 4, -599, -35, 12, -552, 43] },
  { name: '远眺月亮桥', pose: [-39, 34, 378, 2, 14, -5, 44] },
  { name: '森林小镇 · 俯瞰', pose: [44, 204, 862, 209, 0, 618, 53] },
  { name: '水镇 · 航拍', pose: [229, 245, -1081, 117, 0, -899, 48] },
  { name: '山顶聚落 · 俯瞰', pose: [6, 218, -636, -201, 0, -781, 50] },
  { name: '森林小镇 · 叠水', pose: [85, 1.67, 703, 108, 4.85, 694, 55] },
  { name: '森林小镇 · 流水庭院', pose: [24, 65, 730, 132, 4, 694, 49] },
  { name: '森林小镇 · 溪谷', pose: [166.2, 1.45, 666.25, 154, 1, 672.75, 56] },
  {
    name: '中央大道 · 弯道',
    pose: [160, deckY(160, -272) + 1.65, -272, 56, deckY(56, -307) + 1.6, -307, 65],
  },
  { name: '滨水环路', pose: [360, 1.67, -822, 368, 2, -760, 64] },
  { name: '城市街区 · 红豆站', pose: [-195, 1.85, -53, -188, 2.8, -95, 48], stop: '红豆站' },
  { name: '湖畔环路 · 低机位', pose: [-375.75, 0.91, -39, -365, 3.1, -105, 59] },
  { name: '城市街区 · 玻璃檐口', pose: [-116, 1.65, -34, -110, 5.6, -83, 59] },
  { name: '水镇 · 青石巷', pose: [21.4, 2, -961.9, 53.4, 2.5, -954.8, 58] },
  { name: '水镇 · 瓦脊', pose: [97.21, 21, -907.2, 94.88, 4, -944.01, 53] },
  { name: '湖心岛 · 鸟瞰', pose: [44, 56, 414, 70, 2, 382, 42] },
  { name: '湖心岛 · 石廊', pose: [58.5, 1.8, 400, 58.5, 3.45, 377, 60] },
  { name: '湖心岛 · 内庭', pose: [62.8, 1.6, 397, 81, 4.3, 379, 57] },
  { name: '湖心岛 · 七跨拱廊', pose: [73, 3, 383, 57, 3.8, 382, 56] },
]
// Give every station a repeatable stationary view before departure. Place
// the lens beside the rail and look along the bend, not across a city block.
for (const stop of stations) {
  if (shots.some((s) => s.stop === stop.name)) continue
  const direction = stop.name === '广场站' ? 1 : -1
  const from = platformPoint(trackPoint(stop.s + direction * 30), 0, 4.3)
  const to = platformPoint(trackPoint(stop.s + direction * 6), 0, 0.46)
  shots.push({
    name: '环湖列车 · ' + stop.name,
    stop: stop.name,
    pose: [from.x, 2.3, from.z, to.x, 1.8, to.z, 44],
  })
}
shots.push(
  { name: '弧顶玻璃厅', pose: [91, 24, 228, 164, 7.9, 191, 46] },
  { name: '森林小镇 · 峰塔', pose: [113, 29, 586, 274, 19, 509, 43] },
  { name: '春笋站 · 石阶', pose: [175.4, 3.7, 518.2, 156, 1.76, 532.2, 62], stop: '春笋站' },
)
// These numbers follow the existing 57 tour bookmarks. Interior camera
// positions are in the local coordinates of the leading coach.
const cab = {
  name: '环湖列车 · 前窗展望',
  inside: true,
  start: 359.07,
  pose: [5.15, 2.3506012077, -0.0065111558, 9.1371081058, 2.0298157864, 0.0015922989, 91.2993872016],
}
shots.push(
  {
    name: '环湖列车 · 窗边',
    inside: true,
    start: stationTime('春笋站') + 5,
    pose: [-1.49, 2.12, 0.13, -1.13, 2.1, 1.33, 64],
  },
  {
    name: '环湖列车 · 车厢',
    inside: true,
    start: stationTime('春笋站') + 5,
    pose: [3.5, 2.19, 0.13, -4.9, 1.85, -0.18, 68],
  },
  { name: '孔桥站 · 临水长廊', start: 13.17, pose: [-29.45, 1.64, -764.05, -99.55, 1.18, -764.05, 18.65] },
  {
    name: '春笋站 · 车头',
    start: 244.9224,
    pose: [147.798682, 1.894585, 548.228581, 149.641031, 1.864453, 539.316712, 27.212289],
  },
  { name: '桥面 · 白色拱肋', pose: [43, deckY(43, -318) + 1.4, -318, 105, 6.6, -292, 64] },
  { name: '外环 · 林间弯道', pose: [345.48, 0.78, -819.8, 358.4, 2.53, -887.6, 56] },
  {
    name: '湖滨 · 夜航',
    pose: [69.0495, 53.8178, -928.005, 50.9005, 25.267, -557.5, 17.2395],
    fog: [300, 1800],
  },
  cab,
  { ...cab, name: '孔桥站 · 进站', start: -8 },
  { ...cab, name: '贝壳站 · 跨线桥', start: 431 },
)
// Preserve all historic links, including the three forward cab views.
const bike = (id, finish) => ({ ...car(id), name: vehicleSpec(id).name + ' · ' + finish })
shots.push(
  { name: '云梭 07 · 巡航', show: 'ferry', pose: [16, 8, -27, 0, 1.4, -1, 47] },
  { name: '跳伞 · 离舱到着陆', show: 'jump', pose: [0, 2, 14.2, 0, 1.2, 7.5, 62] },
  bike(8, '珍珠白'),
  { name: '澜影 R1 · 环路骑行', show: 'ride', pose: [0, 0, 0, 0, 0, 0, 37] },
  { name: '飞行员 · 运动套装', show: 'pilot', pose: [0, 0, 0, 0, 0, 0, 41] },
  { name: '极光 · 湖面脉冲', show: 'pulse', pose: [0, 2.55, 109, 0, -0.75, 82, 55] },
  { name: '云梭 07 · 后舱', show: 'cabin', pose: [0, 2.4, 14.9, 0, 1.15, 7.5, 53] },
  { name: '翼伞 · 沿湖滑翔', show: 'canopy', pose: [0, 0, 0, 0, 0, 0, 46] },
  bike(9, '孔雀蓝'),
  bike(10, '珊瑚橙'),
  bike(11, '松石绿'),
  { name: '澜影 R1 · 骑手视角', show: 'ride', helmet: true, pose: [0, 0, 0, 0, 0, 0, 74] },
  { name: '云梭 07 · 驾驶舱外景', show: 'nose', pose: [6, 3, -17, 0, 1.7, -8.2, 30] },
  { name: '小队竞速 · 湖畔林道', show: 'race', pose: [0, 0, 0, 0, 0, 0, 49] },
  { name: '巡回补给 · 货机投送', show: 'supply', pose: [0, 0, 0, 0, 0, 0, 44] },
  { name: '补给图鉴 · 三档对比', show: 'supplyLineup', pose: [0, 0, 0, 0, 0, 0, 44] },
)
export const overview = shots.findIndex((s) => s.plan)

function passUnder(s, from, to, ramp) {
  const t = Math.min(1, Math.max(0, Math.min(s - from, to - s) / ramp))
  return t * t * (3 - 2 * t)
}

// The last leg continues beyond track.length before resetting at Kongqiao.
// Wrap the camera profile as well as the points to avoid a jump on arrival.
export function trainView(distance) {
  const s = ((distance % track.length) + track.length) % track.length
  const low = Math.max(
    passUnder(s, northArch.s - 48, northArch.s + 70, 30), // northern viaduct
    passUnder(s, 96, 282, 25), // Kongqiao gallery
    passUnder(s, 1305, 1410, 25), // rainbow bridge
    passUnder(s, 1594, 1721, 23), // moon bridge
  )
  const behind = s - 26 + 6 * low
  const p = trackPoint(behind),
    a = trackPoint(behind - 6),
    b = trackPoint(behind + 6)
  const q = trackPoint(s + 8)
  const scale = 4.25 / Math.hypot(b.x - a.x, b.z - a.z)
  return [p.x + (b.z - a.z) * scale, 10 - 7.2 * low, p.z - (b.x - a.x) * scale, q.x, 1.45, q.z]
}

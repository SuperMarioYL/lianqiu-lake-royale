import { frames } from './reference-frames.js'

const walk = 'BV1phU3YwEQF'
const tram = '7522387193743396153'
const east = '917539392_121123902'

function bilibili(id, time) {
  return {
    source: '哔哩哔哩',
    time,
    url: 'https://www.bilibili.com/video/' + id + '/?t=' + Math.floor(time),
    player:
      'https://player.bilibili.com/player.html?bvid=' +
      id +
      '&t=' +
      time +
      '&danmaku=0&muted=1&poster=0&autoplay=0',
  }
}

function douyin(time, id = tram) {
  return {
    source: '抖音',
    time,
    url: 'https://www.douyin.com/video/' + id,
    player: 'https://open.douyin.com/player/video?vid=' + id,
  }
}

function article(source, photo, slug = east) {
  return { source, photo, url: 'https://www.sohu.com/a/' + slug }
}

// Paths are sparse readings of visible contours, not simulated photographs.
// Document both the fitted shots and field views without enough landmarks.
export const sights = [
  {
    id: 'moonVideo',
    title: '双桥与玻璃厅',
    location: '西湖岸',
    tour: 2,
    lots: [39, 40, 35],
    fog: [310, 1680],
    ...bilibili(walk, 7.73),
    path: 'M363 225Q449 97 542 225 M309 215Q368 139 437 215 M0 163Q111 141 204 199 V222 L0 229',
    note: '前排月亮桥与远处彩虹桥错开。两座桥的拱脚参与定机位，另看彩虹桥顶与 G24 的屋面高度。后排楼体受前景遮挡，外框偏差更大。',
  },
  {
    id: 'shell',
    title: '贝壳厅的白色折檐',
    location: '东湖岸',
    tour: 25,
    lots: [63, 61, 70],
    ...douyin(850),
    path: 'M360 167Q380 195 416 195C500 195 604 136 680 135 M358 246H680 M17 84H228V246',
    note: '为同时比对两栋建筑，按车窗构图把虚拟机位移至湖面。对照上翘的右檐、下沉的弧线和白肋间距。钟楼顶部与车窗画面还有差距，不能单凭此帧降低整座塔。',
  },
  {
    id: 'evening',
    title: '连拱桥与夜间白壳',
    location: '东湖上空',
    tour: 64,
    lots: [63, 62],
    light: 'night',
    ...douyin(13.39, '7480038514810326310'),
    path: 'M390 178Q439 134 485 178 M0 305H395 M0 340H395 M441 329Q590 269 762 352',
    note: '从反方向看白色弧肋、金色桥洞和远处紫色拱圈。比对屋顶的宽度，检查桥面与水线之间的距离。桥头的横向位置仍有偏差。',
  },
  {
    id: 'springVideo',
    title: '湖心岛与春笋站',
    location: '森林小镇',
    tour: 26,
    lots: [87, 75],
    ...bilibili(walk, 27.49),
    path: 'M35 240V193L103 188L198 195V240Z M190 239V218Q251 188 313 218V239 M595 221H732',
    note: '按站棚左端、岛楼和弧顶厅的外框取景。模型里的岛楼和弧顶厅仍有偏移。画面远处的红色高楼还缺第二角度，暂未认定楼号。',
  },
  {
    id: 'moonPhoto',
    title: '月亮桥两岸',
    location: '湖心远景',
    tour: 31,
    lots: [6, 39, 35],
    light: 'blue',
    sun: { azimuth: 1.2, pitch: 0.125, gold: 0.44, night: 0.819 },
    fog: [410, 2100],
    ...article('上海院', 'https://q0.itc.cn/q_70/images03/20250725/74616e7a3d8149ff9c6b0f55148558d5.jpeg'),
    path: 'M507 415Q571 312 634 414 M102 428Q185 367 307 437 M102 475H307 M669 431V302',
    note: '根据双桥和胶囊会议中心反推镜头。检查右侧红楼与前方湖面。桥拱对得更近，两岸建筑的高度和边线仍有明显误差。',
  },
  {
    id: 'arcades',
    title: '十一孔临水长廊',
    location: '山顶聚落',
    tour: 20,
    lots: [64, 70],
    ...douyin(839),
    path: 'M246 232V183H594V232H246 M221 108V180',
    note: '用长廊首尾与湖面确定透视。白拱下缘和塔冠是两个不同高度的参照，画面左侧还有部分贝壳厅。',
  },
  {
    id: 'blackwall',
    title: '竖肋与深色幕墙',
    location: '城市街区',
    tour: 42,
    lots: [32, 33],
    ...douyin(115),
    path: 'M284 240V62L635 75V240 M284 240H635',
    note: '读出玻璃立面的高宽、米白竖肋节奏与转角挑台。岸线和树篱遮住部分底层，楼体归属及檐下高度仍是推定。',
  },
  {
    id: 'fold',
    title: '折翼厅与草坡',
    location: '西湖岸',
    tour: 8,
    lots: [45, 39],
    ...douyin(161),
    path: 'M0 238L0 203L143 195L262 206V239 M600 254L632 208Q683 168 733 168H802',
    note: '画面左侧的折翼厅与右侧玻璃厅夹出一段草坡。先核对两处檐高，左端的实际可见宽度受取景和遮挡影响。',
  },
  {
    id: 'vault',
    title: '列车穿过白拱',
    location: '中央大道',
    tour: 38,
    roads: [1],
    ...douyin(67),
    size: [802, 450],
    pose: [130.3, 2.5, -313.3, 126, 2.4, -281, 57],
    note: '车窗近景可辨白色拱底与下方平直轨道。按南侧弯道重建车行桥与轨道的上下关系。缺少可确定焦距的远处标志，仅比对结构。',
  },
  {
    id: 'quay',
    title: '木格窗与灰瓦屋面',
    location: '水镇',
    tour: 23,
    lots: [116, 115],
    ...douyin(772),
    size: [802, 450],
    pose: [97.4, 1.52, -991.8, 89.1, 2.71, -969.2, 37],
    note: '以木格窗、灰瓦短檐和三层石驳岸作为材质参照。镜头取自进站前的轨道弯道。木屋次序和单栋对应仍待核实。',
  },
  {
    id: 'station',
    sun: { azimuth: 2.08, pitch: 0.65, gold: 0.12, night: 0 },
    title: '春笋站的八跨雨棚',
    location: '森林小镇',
    tour: 57,
    lots: [75],
    ...bilibili(walk, 40.32),
    note: '近景对照八跨弧顶、深色木构、站台石阶和双头灯。对照九个拱脚、平台端点和远处红车。',
  },
  {
    id: 'crossing',
    title: '轨道平交处',
    location: '红豆站附近',
    tour: 40,
    ...bilibili('BV17ijPzAEtG', 25.81),
    size: [232, 412],
    pose: [-182.107, 2.6, -110.052, -190.75, 0.56, -103.757, 76],
    tramTime: 405.907,
    note: '近景参照视频中可见的黄网格、白色过街线与金色灯具。以红豆站附近的平交处呈现，具体路口未能从画面确认。',
  },
  {
    id: 'nightflight',
    title: '湖区灯火',
    location: '西侧夜航',
    tour: 11,
    lots: [45, 39, 70],
    light: 'night',
    fog: [780, 2850],
    far: 3050,
    ...bilibili('BV13C6HYsEJo', 48.04),
    note: '以两座拱桥、湖心小岛和广场确定夜航构图。远端天际线、楼群灯光和水面反射都参与游戏渲染。远处市区只作气氛处理。',
  },
  {
    id: 'A',
    title: '山顶聚落屋顶',
    location: 'A 区俯拍',
    tour: 34,
    lots: [66, 67, 68, 71, 64, 70],
    ...article('上海院', 'https://q2.itc.cn/q_70/images03/20250725/ad431f8f06534dde928abec53ddc618b.jpeg'),
    note: '蓝顶、红顶和长廊用于估计相机。浅色院楼的两个上角用于估算顶层跨度，其余角点用于复核。钟塔的顶面和裙房叠在一起，未把它当成屋顶角点。',
  },
  {
    id: 'B',
    path: 'M145 402L166 336L233 350L267 295L299 242L310 196L375 183L391 255L359 325L292 393L247 426L169 423Z M350 251L421 261 M190 400L179 475 M703 445L677 488 M759 446L718 499 M827 511L874 487L930 600L873 622Z',
    title: '水镇两岸屋顶',
    location: 'B 区俯拍',
    tour: 33,
    lots: [
      89, 90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111,
      112, 113, 114, 115, 116, 117, 119, 120,
    ],
    ...article('上海院', 'https://q1.itc.cn/q_70/images03/20250725/48119ed3600847098765cacd4339304b.jpeg'),
    note: '逐栋检查两岸屋顶。部分模型与参照取自同一张航拍，这些点只能检验画面对齐。木屋岛的投影和实拍粗描轮廓交并比由 35.9% 升至 73.5%，与导览图的吻合度下降。右下斜楼和两道蓝色窄带按画面估绘，楼号未确认。',
  },
  {
    id: 'E',
    title: '森林小镇屋顶',
    location: 'E 区俯拍',
    tour: 32,
    lots: [76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86],
    ...article(
      '盛裕集团',
      'https://q4.itc.cn/q_70/images03/20260418/077e0c0a8e1f4f718bf6ef7f9dddb182.png',
      '1011389854_121124642',
    ),
    note: '轮廓参照与旧模型同源，画面两侧存在不同方向的偏移。只调整透视相机，保留真实的投影误差。折顶楼另用地面镜头核对。',
  },
  {
    id: 'towerPortrait',
    title: '钟楼与拱廊 · 竖幅',
    location: '东湖岸',
    tour: 19,
    lots: [64, 70, 63],
    ...bilibili('BV17ijPzAEtG', 46.59),
    path: 'M117 213V201H201V213 M104 179V199',
    note: '第二位访客的竖屏画面。用远处钟塔、拱廊左右边与水线检查尺度。竖幅的像素误差和横幅不能直接横比。',
  },
  {
    id: 'cab',
    title: '小火车前窗展望',
    location: '红豆站途中',
    tour: 65,
    lots: [39],
    ...bilibili('BV1f3kAYnEBL', 23.74),
    path: 'M310 365V45 Q310 33 322 33H414Q426 33 426 45V365 M200 33V340 M538 33V340',
    note: '用三扇前窗和两侧雨刷的间距核对镜头。按右窗露出的白色胶囊外壳选择列车位置，实拍与游戏时刻分别计算。车头尺寸仍是估计值。',
  },
  {
    id: 'arcadeCab',
    title: '孔桥站 · 廊内',
    location: '列车前窗',
    tour: 66,
    lots: [64],
    ...bilibili('BV1f3kAYnEBL', 82.4),
    ...{
      pose: [
        -106.7493781275423, 2.4446012077, -763.304422416553, -106.71847308939466, 2.1238157864,
        -767.2914189793721, 91.2993872016,
      ],
      size: [732, 412],
      tramTime: 0.7,
      inside: true,
    },
    note: '前窗可见白色站台、连续拱顶和湖侧开口。列车驶入廊内，站台深度、柱距和顶高依游戏线路推定。',
  },
  {
    id: 'northCab',
    title: '弧形跨线桥',
    location: '列车前窗',
    tour: 67,
    roads: [1, 45],
    ...bilibili('BV1f3kAYnEBL', 56.53),
    ...{
      pose: [
        -107.62004841613496, 2.4446012077, -405.7149089755015, -104.89669507145393, 2.1238157864,
        -408.62702904056215, 91.2993872016,
      ],
      size: [732, 412],
      tramTime: 434.7,
      inside: true,
    },
    note: '根据黄网格、圆弧桥脚与下一处站棚的顺序，将北侧交叉口建为上跨桥。视频无法确认具体拱跨和坡长，属于相近视角。',
  },
].map((s) => ({ ...frames[s.id], ...s }))

export function timestamp(seconds) {
  return (
    Math.floor(seconds / 60)
      .toString()
      .padStart(2, '0') +
    ':' +
    (seconds % 60).toFixed(2).padStart(5, '0')
  )
}

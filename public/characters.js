// IDs are saved locally and sent over the wire. Dimensions are in metres.
// The head pivot is measured above the pelvis. Rise gathers the body for
// the saddle. Bounce limits the displacement relative to the chest.
export const characters = [
  {
    id: 'frog',
    name: '奶泡蛙',
    color: 0xfbc542,
    depth: 0.465,
    head: 0.618,
    stance: 0.414,
    hip: 0.233,
    shoulder: 0.318,
    bounce: 0.042,
    rise: 0.294,
  },
  {
    id: 'dragon',
    name: '蛋黄龙',
    color: 0xffbf24,
    depth: 0.396,
    head: 0.457,
    stance: 0.255,
    hip: 0.141,
    shoulder: 0.294,
    bounce: 0.026,
    rise: 0.442,
  },
  {
    id: 'mj',
    name: 'MJ',
    color: 0xf15032,
    base: 0x244ca2,
    trim: 0xffc94a,
    depth: 0.466,
    head: 0.752,
    stance: 0.219,
    hip: 0.151,
    shoulder: 0.255,
    bounce: 0.087,
    rise: 0.098,
  },
  {
    id: 'rdj',
    name: 'RDJ',
    color: 0x1c846d,
    base: 0x103e45,
    trim: 0xffb54e,
    depth: 0.59,
    head: 0.731,
    stance: 0.146,
    hip: 0.141,
    shoulder: 0.195,
    bounce: 0.079,
    rise: 0.205,
  },
  {
    id: 'rhino',
    name: '犀霸',
    color: 0x7961c6,
    base: 0x352454,
    trim: 0xffbd36,
    depth: 0.193,
    head: 0.764,
    stance: 0.2,
    hip: 0.12,
    shoulder: 0.247,
    bounce: 0,
  },
]

export function characterById(id) {
  return characters.find((character) => character.id === id)
}

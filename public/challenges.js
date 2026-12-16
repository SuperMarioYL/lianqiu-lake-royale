// All rewards are earned in the current shared half-hour. The world keeps
// running when the leaderboard turns over.
export const goals = [
  { key: 'pickups', title: '收集补给', target: 3, unit: '件', bonus: 30 },
  { key: 'ride', title: '驾乘探索', target: 300, unit: '米', bonus: 50 },
  { key: 'finishes', title: '完成计时赛', target: 1, unit: '次', bonus: 60 },
]
export const TRIAL_LIMIT = 180
export const SQUAD_LIMIT = 4
export const PING_LIFE = 30
export const SUPPORT_REACH = 8
export const sameSquad = (a, b) => !!a?.squad && a.squad === b?.squad
export function inviteCode(value) {
  return typeof value === 'string' ? value.toUpperCase().replace(/[\s-]/g, '') : ''
}
export function raceTime(ms) {
  const ticks = Math.floor(Math.max(0, ms) / 10)
  return (
    Math.floor(ticks / 6000) +
    ':' +
    String(Math.floor(ticks / 100) % 60).padStart(2, '0') +
    '.' +
    String(ticks % 100).padStart(2, '0')
  )
}
export function raceClass(player) {
  return player.car == null ? 'foot' : 'motor'
}
export function closestAlly(me, players) {
  if (!me.squad || !me.alive || me.air || me.car != null) return null
  let ally = null,
    distance = SUPPORT_REACH
  for (const p of players) {
    if (p.id === me.id || !sameSquad(me, p) || p.away || p.hp >= 100 || !p.alive || p.air || p.car != null)
      continue
    const d = Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z)
    if (d <= distance) {
      ally = p
      distance = d
    }
  }
  return ally
}

export const DROP_LAND = 12
export const DROP_PERIOD = 120
export const BOARD_WAIT = 90
export function nearestDrop(drops, me) {
  let nearest = null,
    min = Infinity
  for (const drop of drops ?? []) {
    if (drop.claimedAt != null) continue
    const d = Math.hypot(drop.x - me.x, drop.z - me.z)
    if (d < min) {
      min = d
      nearest = drop
    }
  }
  return nearest
}

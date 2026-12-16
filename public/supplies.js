// Ground boxes and timed deliveries use the same three tiers. Keep the numbers
// here so the guide, live navigator and server always describe the same reward.
export const SHIELD_LIMIT = 50
export const KIT_LIMIT = 3
export const BACKUP_SHIELD = 25
export const SHARE_DISTANCE = 25

const basic = { shield: 30, meds: 1, boost: 18 }
const reserve = { shield: SHIELD_LIMIT, meds: KIT_LIMIT, boost: 30, backup: true }
const specs = {
  terminal: {
    name: '终端补给',
    color: '#57e3ff',
    rank: 1,
    scale: 0.78,
    cooldown: [45, 70],
    ground: basic, // One of the three, indicated on the case.
    delivery: { shield: basic.shield, points: 40 },
    share: { shield: 10, points: 15 },
  },
  ascend: {
    name: '昇腾补给',
    color: '#bd91ff',
    rank: 2,
    scale: 1,
    cooldown: [75, 100],
    ground: basic,
    delivery: { ...basic, shield: SHIELD_LIMIT, points: 80 },
    share: { shield: 20, points: 30 },
  },
  storage: {
    name: '数存补给',
    color: '#ffc34b',
    rank: 3,
    scale: 1.36,
    cooldown: [120, 150],
    ground: reserve,
    delivery: { ...reserve, points: 160 },
    share: { shield: 30, points: 60 },
  },
}

export const supplyTiers = Object.keys(specs)
export function supplySpec(tier) {
  return Object.hasOwn(specs, tier) ? specs[tier] : specs.terminal
}

export function groundReward({ tier, kind }) {
  const spec = supplySpec(tier)
  if (spec.rank > 1) return spec.ground
  const key = kind === 'med' ? 'meds' : kind
  return { [key]: spec.ground[key] }
}

// A boost is a new duration, not seconds added to the timer. Only use up
// a ground case for a refresh alone when the last buff is running low or
// the player can upgrade from a standard duration to a storage duration.
export function supplyGains(player, reward) {
  const gains = {}
  if (reward.shield && player.shield < SHIELD_LIMIT)
    gains.shield = Math.min(reward.shield, SHIELD_LIMIT - player.shield)
  if (reward.meds && player.meds < KIT_LIMIT) gains.meds = Math.min(reward.meds, KIT_LIMIT - player.meds)
  if (reward.backup && !player.backup) gains.backup = true
  if (reward.boost > player.boost) {
    const upgrade = reward.boost > basic.boost && player.boost <= basic.boost
    if (reward.points || gains.shield || gains.meds || gains.backup || player.boost < 6 || upgrade)
      gains.boost = reward.boost
  }
  return gains
}

// A full inventory can still earn points from a delivery. For ground
// navigation, only recommend a site that would actually be collected.
export function nearestSupplies(items, player) {
  const targets = {}
  for (const item of items ?? []) {
    if (item.claimedAt != null) continue
    const tier = item.tier ?? 'terminal'
    const distance = Math.hypot(item.x - player.x, item.z - player.z)
    if (targets[tier]?.distance <= distance) continue
    if (item.kind && !Object.keys(supplyGains(player, groundReward(item))).length) continue
    targets[tier] = { item, distance }
  }
  return targets
}

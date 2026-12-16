import { groundY, isWater, free, overlaps, carPoints, spawnPoints, lootPoints } from '../public/world.js'
import { trackGap } from '../public/paths.js'
import { arcadeRoof } from '../public/arcade-site.js'
import { DROP_PERIOD, DROP_LAND, sameSquad } from '../public/challenges.js'
import { courses } from '../public/courses.js'
import { SHARE_DISTANCE, supplySpec, supplyTiers } from '../public/supplies.js'
import { grantSupply } from './supplies.js'

// Three parts of the open world are served on the same wall-clock cycle.
// Prepare clearings once. Avoid roofs, banks, other rewards and timing gates.
function clearings() {
  const buckets = [[], [], []]
  const reserved = [...carPoints, ...spawnPoints, ...lootPoints, ...courses.flatMap((c) => c.gates)]
  for (const spot of lootPoints) {
    for (let i = 0; i < 10; i++) {
      const angle = (i * Math.PI) / 5
      const x = Math.round(spot.x + 7 * Math.cos(angle)),
        z = Math.round(spot.z + 7 * Math.sin(angle))
      const area = buckets[z < -590 ? 0 : z > 110 ? 2 : 1]
      if (!free(x, z, 3.15) || isWater(x, z) || overlaps(arcadeRoof, x, z, 3.15) || trackGap(x, z) < 6)
        continue
      if (
        reserved.some((q) => Math.hypot(q.x - x, q.z - z) < 6.7) ||
        area.some((q) => Math.hypot(q.x - x, q.z - z) < 45)
      )
        continue
      const y = groundY(x, z)
      if (
        [
          [3, 0],
          [0, 3],
          [-3, 0],
          [0, -3],
        ].some(([dx, dz]) => Math.abs(groundY(x + dx, z + dz) - y) > 0.14)
      )
        continue
      area.push({ x, y: +y.toFixed(3), z })
      break
    }
  }
  return buckets
}
const locations = clearings()

export class Deliveries {
  drops = []
  step(game, clock) {
    const epoch = Math.floor(clock / (DROP_PERIOD * 1000))
    this.phase = (clock - epoch * DROP_PERIOD * 1000) / 1000
    if (epoch !== this.epoch) {
      this.epoch = epoch
      this.drops = locations.map((list, id) => {
        const offset = (epoch + id * 11) % list.length
        const tier = supplyTiers[(epoch + id) % supplyTiers.length]
        return { id, tier, ...list[offset], claimedAt: null }
      })
    }
    if (this.phase < DROP_LAND) return
    for (const drop of this.drops) {
      if (drop.claimedAt != null) continue
      let recipient,
        best = 2.45
      for (const p of game.players) {
        if (p.bot || p.away || !p.alive || p.air || p.flight || p.car != null) continue
        const d = Math.hypot(p.x - drop.x, p.z - drop.z, p.y - drop.y)
        if (d < best) {
          best = d
          recipient = p
        }
      }
      if (!recipient) continue
      drop.claimedAt = this.phase
      const spec = supplySpec(drop.tier)
      for (const member of game.players) {
        const owner = member === recipient
        if (
          !owner &&
          (!sameSquad(recipient, member) ||
            !member.alive ||
            member.away ||
            member.flight ||
            Math.hypot(member.x - drop.x, member.y - drop.y, member.z - drop.z) > SHARE_DISTANCE)
        )
          continue
        const reward = owner ? spec.delivery : spec.share
        const award = grantSupply(member, reward)
        member.score += reward.points
        game.emit({
          type: 'delivery',
          id: member.id,
          owner: recipient.id,
          drop: drop.id,
          tier: drop.tier,
          points: reward.points,
          award,
        })
      }
    }
  }
}

import { lootPoints, places, spawnPoints } from '../public/world.js'
import { supplyGains } from '../public/supplies.js'

function distanceSquared(a, b) {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2
}

// The first sites are starter pickups beside respawns. Give each campus
// district a storage site, then fill gaps in coverage, rarest tier first.
// Compute once without consuming the simulation's random sequence.
function placeSupplies() {
  const items = lootPoints.map(({ x, z }, id) => ({
    id,
    x,
    z,
    kind: ['shield', 'med', 'boost'][id % 3],
    tier: 'terminal',
  }))
  const sites = items.slice(spawnPoints.length).map((item) => ({ item, nearest: Infinity }))
  function choose(site, tier) {
    site.item.tier = tier
    for (const other of sites) {
      other.nearest = Math.min(other.nearest, distanceSquared(site.item, other.item))
    }
  }
  const districts = places.slice(0, 8)
  for (const [x, z] of districts) {
    const centre = { x, z }
    choose(
      sites
        .filter((s) => s.nearest > 0)
        .reduce((a, b) => (distanceSquared(a.item, centre) <= distanceSquared(b.item, centre) ? a : b)),
      'storage',
    )
  }
  const storage = Math.round(items.length * 0.05)
  const ascend = Math.round(items.length * 0.25)
  for (let i = districts.length; i < storage + ascend; i++) {
    choose(
      sites.reduce((a, b) => (a.nearest >= b.nearest ? a : b)),
      i < storage ? 'storage' : 'ascend',
    )
  }
  return items
}

const placements = placeSupplies()
export function createSupplies() {
  return placements.map((item) => ({ ...item }))
}

export function grantSupply(player, reward) {
  const award = supplyGains(player, reward)
  if (award.shield) player.shield += award.shield
  if (award.meds) player.meds += award.meds
  if (award.backup) player.backup = true
  if (award.boost) player.boost = award.boost
  return award
}

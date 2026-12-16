import { Vector3 } from 'three'
import { groundY } from './world.js'
import { sameSquad } from './challenges.js'

// Only team members and their deliberate, short-lived markers get labels.
// Rank and private squad codes are not part of the 3D layer.
export function crewTags(container) {
  const pos = new Vector3()
  const labels = []
  function add(camera, me, at, y, label, mark, used) {
    const distance = Math.hypot(me.x - at.x, me.z - at.z)
    if (distance < 2 || distance > 430) return used
    pos.set(at.x, y, at.z).project(camera)
    if (pos.z < 0 || pos.z >= 1 || Math.abs(pos.x) > 0.91 || Math.abs(pos.y) > 0.79) return used
    let el = labels[used]
    if (!el) {
      el = document.createElement('span')
      container.append(el)
      labels.push(el)
    }
    const value = label + '  ' + Math.round(distance) + ' m'
    if (el.textContent !== value) el.textContent = value
    el.classList.toggle('mark', mark)
    el.style.left = 50 + 50 * pos.x + '%'
    el.style.top = 50 - 50 * pos.y + '%'
    el.hidden = false
    return used + 1
  }
  return (camera, me, state) => {
    let used = 0
    if (me.squad && me.alive && !me.focus && me.flight !== 'plane') {
      for (const p of state.players) {
        if (
          p.id === me.id ||
          !sameSquad(me, p) ||
          !p.alive ||
          p.flight === 'plane' ||
          (me.car != null && p.car === me.car)
        )
          continue
        if (p.car != null && state.cars[p.car].driver !== p.id) continue
        used = add(
          camera,
          me,
          p,
          p.y + (p.flight === 'glide' ? 5.7 : 2.35),
          p.name + (p.away ? ' · 重连' : ''),
          false,
          used,
        )
      }
      for (const mark of state.pings || []) {
        if (mark.id === me.id) continue
        const owner = state.players.find((p) => p.id === mark.id)
        if (!owner || !sameSquad(me, owner)) continue
        if (Math.hypot(mark.x - owner.x, mark.z - owner.z) < 3) continue
        used = add(camera, me, mark, groundY(mark.x, mark.z) + 1.65, owner.name + ' · 集合', true, used)
      }
    }
    for (let i = used; i < labels.length; i++) labels[i].hidden = true
  }
}

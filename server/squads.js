import { randomInt } from 'node:crypto'
import { BOARD_WAIT, SQUAD_LIMIT, PING_LIFE, inviteCode, closestAlly } from '../public/challenges.js'
import { inside, trace, groundY } from '../public/world.js'
import { BOARD_TIME, SEATS, exitTime, landingClear } from '../public/airborne.js'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const makeCode = () => Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')

// The public team ID is for rendering colours only. The code and markers
// travel exclusively on the corresponding members' connections.
export class Squads {
  constructor(game) {
    this.game = game
    this.groups = new Map()
    this.serial = 0
  }
  remove(p) {
    const squad = this.groups.get(p.squad)
    if (!squad) return
    squad.members.delete(p.id)
    squad.marks.delete(p.id)
    if (!squad.members.size) this.groups.delete(p.squad)
    p.squad = null
    this.release(p)
  }
  change(p, command, rawCode) {
    if (p.car != null) return '请先下车再更换小队'
    if (command === 'leave') {
      this.remove(p)
      return
    }
    let squad
    if (command === 'create') {
      if (p.squad) return '你已经在小队中'
      let code
      do {
        code = makeCode()
      } while (this.byCode(code))
      squad = { id: 's' + ++this.serial, code, members: new Set(), marks: new Map() }
      this.groups.set(squad.id, squad)
    } else if (command === 'join') {
      const code = inviteCode(rawCode)
      squad = code.length === 6 && this.byCode(code)
      if (!squad) return '小队码无效或小队已解散'
      if (squad.id === p.squad) return
      if (p.squad) return '请先退出当前小队'
      if (squad.members.size >= SQUAD_LIMIT) return '这支小队已满'
    } else return '请选择小队操作'
    p.squad = squad.id
    squad.members.add(p.id)
  }
  byCode(code) {
    for (const squad of this.groups.values()) if (squad.code === code) return squad
  }
  // The first connected passenger is the jump lead. Waiting and following
  // are voluntary; each passenger's own exit input always takes precedence.
  lead(squad) {
    for (const id of squad.members) {
      const p = this.game.byId.get(id)
      if (!p.away && p.flight === 'plane') return p
    }
  }
  release(p) {
    if (p.flight === 'plane') p.drop = Math.min(BOARD_TIME, p.drop)
    p.followJump = null
    p.waiting = false
  }
  boarding(p) {
    const squad = this.groups.get(p.squad)
    if (!squad || p.flight !== 'plane' || p.drop < 0.55) return '只能在机上设置跟跳'
    if (p.followJump || p.waiting) return this.release(p)
    const lead = this.lead(squad)
    if (lead !== p) {
      if (!lead || lead.drop < 0.55) return '领跳队友已离舱'
      p.followJump = lead.id
    } else {
      const remaining = BOARD_WAIT - p.stageTime - (exitTime(SEATS - 1) - exitTime(p.index))
      if (remaining <= p.drop + 0.1) return '已接近最长等候时间'
      p.drop = remaining
      p.waiting = true
    }
  }
  syncFlight() {
    for (const p of this.game.players) {
      if (!p.followJump && !p.waiting) continue
      if (p.flight !== 'plane') {
        this.release(p)
        continue
      }
      const command = this.game.getInput(p.id)
      if (command.jump || command.interact) {
        this.release(p)
        continue
      }
      if (!p.followJump) continue
      const lead = this.game.byId.get(p.followJump)
      if (!lead || lead.away || lead.flight !== 'plane' || lead.squad !== p.squad) {
        this.release(p)
        continue
      }
      const launch = this.game.getInput(lead.id)
      if (launch.jump || launch.interact) {
        command.jump = true
        this.release(p)
      } else {
        p.drop = Math.max(0.001, lead.drop + exitTime(p.index) - exitTime(lead.index))
      }
    }
  }
  // Rejoin a squad on foot after the normal respawn delay. Return null when
  // no dry, unoccupied patch on the teammate's level is reachable.
  rally(p) {
    const squad = this.groups.get(p.squad)
    if (!squad) return null
    for (const id of squad.members) {
      const ally = this.game.byId.get(id)
      if (ally === p || !ally.alive || ally.away || ally.air || ally.car != null) continue
      for (let i = 0; i < 24; i++) {
        const a = ((i + p.index) * Math.PI) / 6,
          r = i < 12 ? 5 : 8
        const x = ally.x + Math.cos(a) * r,
          z = ally.z + Math.sin(a) * r
        const y = groundY(x, z)
        if (Math.abs(ally.y - y) > 1.2 || !landingClear(x, z, this.game.cars)) continue
        if (this.game.players.some((q) => q !== p && q.alive && Math.hypot(x - q.x, z - q.z) < 2.3)) continue
        if (trace(ally.x, ally.y + 1, ally.z, Math.cos(a), 0, Math.sin(a), r) < r - 0.01) continue
        return { x, z }
      }
    }
    return null
  }
  ping(p, x, z) {
    const squad = this.groups.get(p.squad)
    if (!squad) return '先创建或加入小队，就可以共享标点'
    if (x === null && z === null) {
      squad.marks.delete(p.id)
      return
    }
    if (!Number.isFinite(x) || !Number.isFinite(z) || !inside(x, z, 0)) return '请选择园区内的位置'
    const mark = {
      id: p.id,
      x: Math.round(x * 10) / 10,
      z: Math.round(z * 10) / 10,
      until: Math.round((this.game.time + PING_LIFE) * 10) / 10,
    }
    squad.marks.set(p.id, mark)
    this.game.emit({ type: 'pingMark', squad: squad.id, ...mark })
  }
  support(p) {
    if (!p.squad) return '先加入小队，就可以帮助队友'
    if (p.car != null || p.air || !p.alive) return '落地步行时可以帮助队友'
    if (!p.meds) return '需要一个医疗包'
    const control = this.game.controls.get(p.id)
    if (control.nextHeal > this.game.time) return '医疗包使用中'
    const q = closestAlly(p, this.game.players)
    if (!q) return '靠近受伤的队友再使用'
    const dx = q.x - p.x,
      dy = q.y - p.y,
      dz = q.z - p.z,
      d = Math.hypot(dx, dy, dz)
    if (d > 0 && trace(p.x, p.y + 1, p.z, dx / d, dy / d, dz / d, d) < d - 0.01) return '队友在障碍物另一侧'
    p.meds--
    const amount = Math.min(45, 100 - q.hp)
    q.hp += amount
    control.nextHeal = this.game.time + 2
    const points = Math.min(20, amount)
    p.score += points
    this.game.emit({ type: 'support', id: p.id, ally: q.id, amount, points, squad: p.squad })
  }
  view(player) {
    const squad = this.groups.get(player.squad)
    if (!squad) return { squadCode: null, pings: [] }
    for (const [owner, mark] of squad.marks) if (mark.until <= this.game.time) squad.marks.delete(owner)
    return {
      squadCode: squad.code,
      pings: [...squad.marks.values()],
      pilotLead: this.lead(squad)?.id ?? null,
    }
  }
}

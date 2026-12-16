import { DROP_LAND, DROP_PERIOD } from './challenges.js'
import { icon } from './icons.js'
import {
  BACKUP_SHIELD,
  KIT_LIMIT,
  SHIELD_LIMIT,
  SHARE_DISTANCE,
  nearestSupplies,
  supplySpec,
  supplyTiers,
} from './supplies.js'

const $ = (id) => document.getElementById(id)
const kinds = { med: '医疗包', shield: '护盾', boost: '疾行' }
function setText(el, text) {
  if (el.textContent !== text) el.textContent = text
}

function contents(spec, air) {
  const r = air ? spec.delivery : spec.ground
  const shield = r.shield === SHIELD_LIMIT ? '满盾 ' + SHIELD_LIMIT : '护盾 +' + r.shield
  const meds = r.meds === KIT_LIMIT ? '医疗包补满 ' + KIT_LIMIT + ' 个' : '医疗包 +' + r.meds
  const parts = [shield]
  if (r.meds) parts.push(meds)
  if (r.boost) parts.push('疾行 ' + r.boost + ' 秒')
  return parts.map((value) => {
    const label = document.createElement('span')
    label.textContent = value
    return label
  })
}

export function supplyGuide({ markSupply, showPanel }) {
  let air, state, me
  const rows = [...supplyTiers].reverse().map((tier) => {
    const spec = supplySpec(tier)
    document.querySelector('[data-icon-label="' + tier + '"]').style.setProperty('--tier', spec.color)
    const row = document.createElement('article')
    row.style.setProperty('--tier', spec.color)
    row.style.setProperty('--size', spec.scale)
    row.innerHTML = `
      <figure><img alt=""></figure>
      <div class="supplyDetails">
        <h3>${spec.name}<small></small></h3>
        <div class="supplyContents"></div>
        <div class="supplyExtra"></div>
      </div>
      <button class="supplyPin">${icon('pin')}<b></b><span></span></button>`
    const pin = row.querySelector('button')
    const result = {
      tier,
      spec,
      pin,
      image: row.querySelector('img'),
      title: row.querySelector('small'),
      range: pin.querySelector('b'),
      label: pin.querySelector('span'),
      contents: row.querySelector('.supplyContents'),
      extra: row.querySelector('.supplyExtra'),
    }
    pin.onclick = () => {
      if (!result.target) return
      markSupply(result.target)
      showPanel(null)
    }
    $('supplyRows').append(row)
    return result
  })
  function refresh() {
    if ($('supplies').hidden || !me) return
    const targets = nearestSupplies(air ? state.drops : state.items, me)
    if (air) {
      const landing = state.dropPhase < DROP_LAND
      const seconds = Math.max(0, Math.ceil((landing ? DROP_LAND : DROP_PERIOD) - state.dropPhase))
      setText($('supplyClock'), seconds + ' 秒后' + (landing ? '落地' : '轮换'))
    }
    for (const row of rows) {
      const target = targets[row.tier]
      row.target = target?.item
      row.pin.disabled = !target
      let label = air ? '已领取' : '暂无可拾取'
      if (target) {
        label = air ? '定位空投' : '定位地面'
        if (!air && row.tier === 'terminal') label = kinds[row.target.kind]
      }
      const range = target ? Math.round(target.distance) + ' m' : '—'
      setText(row.range, range)
      setText(row.label, label)
      const hint = target
        ? '定位' + row.spec.name + (air ? '空投' : '地面物资') + ' ' + range
        : row.spec.name + ' · ' + label
      if (row.pin.ariaLabel !== hint) row.pin.ariaLabel = hint
    }
  }
  function select(delivery) {
    air = delivery
    $('supplyGround').setAttribute('aria-pressed', !air)
    $('supplyAir').setAttribute('aria-pressed', air)
    $('supplyClock').textContent = air
      ? '每 ' + DROP_PERIOD / 60 + ' 分钟一轮'
      : me
        ? '最近可拾取'
        : '步行自动拾取'
    $('supplyHelp').textContent = air
      ? '每轮各一箱，落地后步行靠近领取。' + SHARE_DISTANCE + ' 米内已落地的在线队友可共享积分和护盾。'
      : '终端按图案提供一种物资，昇腾、数存一次获得整套。物资已满时保留给其他人。'
    $('supplyPreview').hidden = !!me
    for (const { tier, spec, image, pin, title, contents: detail, extra } of rows) {
      image.style.aspectRatio = air ? '1' : '4 / 3'
      image.src = 'supplies/' + (air ? '' : 'ground-') + tier + '.webp'
      pin.hidden = !me
      const { share, cooldown } = spec
      title.textContent = air ? '+' + spec.delivery.points + ' 分' : ['小型', '中型', '大型'][spec.rank - 1]
      // The ground icons have different amounts of transparent space
      // around the stacked trays. Compensate to maintain their world sizes.
      image.style.width = spec.scale * (air ? 74 : [62, 69, 86][spec.rank - 1]) + '%'
      detail.classList.toggle('singleSupply', !air && tier === 'terminal')
      detail.replaceChildren(...contents(spec, air))
      const secondary = document.createElement('span')
      secondary.textContent = air
        ? '队友 +' + share.points + ' 分 · 护盾 +' + share.shield
        : cooldown.join('–') + ' 秒刷新'
      extra.replaceChildren(secondary)
      if (spec.ground.backup) {
        const b = document.createElement('strong')
        b.textContent = '护盾备份 ×1'
        extra.prepend(b)
      }
    }
    refresh()
  }
  $('supplyRule').textContent = '破盾后若仍存活，自动恢复 ' + BACKUP_SHIELD + ' 点护盾。最多储存一次。'
  $('supplyGround').onclick = () => select(false)
  $('supplyAir').onclick = () => select(true)
  return {
    open: (snapshot, player) => {
      state = snapshot
      me = player
      select(!!me)
    },
    update(snapshot, player) {
      if ($('supplies').hidden) return
      state = snapshot
      me = player
      refresh()
    },
  }
}

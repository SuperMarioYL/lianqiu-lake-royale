// Loaded only for a multiplayer entry. A tour needs neither prediction nor the map.
import { Sound } from './audio.js'
import * as hud from './hud.js'
import { raceHUD } from './race-hud.js'
import { LocalPrediction } from './prediction.js'
import { carrierAt } from './airborne.js'

export function prepareGame({ send, showPanel, onWaypoint }) {
  const races = raceHUD({ send, showPanel, markDrop: hud.markSupply })
  hud.setupMap({ onCourse: races.follow, onWaypoint })
  return { races, hud, carrierAt, sound: new Sound(), prediction: new LocalPrediction() }
}

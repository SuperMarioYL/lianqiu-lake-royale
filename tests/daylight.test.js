import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DirectionalLight, Fog, HemisphereLight, PerspectiveCamera, Scene, Vector3 } from 'three'
import { amber, daylight, dusk, skyShift, sunDirection } from '../public/daylight.js'
import { lighting } from '../public/light.js'
import { weather, wetness } from '../public/rainlight.js'

function setup() {
  const sun = new DirectionalLight()
  const scene = new Scene().add(sun, new HemisphereLight())
  const view = new Scene().add(new DirectionalLight())
  scene.fog = new Fog(0xffffff)
  weather(0, 'clear')
  return { sun, scene, update: daylight(scene, view, sun) }
}

test('the blue preset reproduces the Beijing dawn independently of the device clock', () => {
  const { update, scene, sun } = setup()
  update(0, 'blue')
  const direction = sunDirection.value.clone()
  const fog = scene.fog.color.clone()
  const intensity = sun.intensity
  assert.ok(dusk.value > 0 && dusk.value < 1)
  assert.equal(update(12 * 3600000, 'blue'), false)
  update(0, 'night')
  assert.ok(sun.intensity < intensity)
  // The two-minute lighting interval beginning at 05:54 Beijing time.
  update(Date.UTC(2026, 11, 14, 21, 55))
  assert.ok(direction.equals(sunDirection.value))
  assert.ok(fog.equals(scene.fog.color))
  assert.equal(sun.intensity, intensity)
})

test('a camera match uses radians and detects edits to the same lighting object', () => {
  const { update } = setup()
  const match = { azimuth: Math.PI / 2, pitch: Math.PI / 6, gold: 0.5, night: 0.25 }
  update(0, match)
  assert.ok(sunDirection.value.distanceTo(new Vector3(0, 0.5, Math.sqrt(0.75))) < 1e-8)
  assert.equal(skyShift.value, -0.25)
  assert.equal(amber.value, 0.375)
  assert.equal(dusk.value, 0.25)
  assert.equal(update(1, { ...match }), false)
  match.azimuth = 0
  assert.equal(update(1, match), true)
  assert.ok(sunDirection.value.distanceTo(new Vector3(Math.sqrt(0.75), 0.5, 0)) < 1e-8)
})

test('sunlight recovers when a shower stops while the road remains wet', () => {
  const { update, sun } = setup()
  weather(36 * 60000, 'auto')
  update(0, 'day')
  const rainy = sun.intensity
  assert.equal(wetness.value, 1)
  weather(38 * 60000, 'auto')
  assert.equal(wetness.value, 1)
  update(0, 'day')
  assert.ok(sun.intensity > rainy)
})

test('switching post-processing quality keeps a single campus submission per frame', () => {
  const { scene, sun, update } = setup()
  const camera = new PerspectiveCamera(59, 1601 / 901, 0.12, 1540)
  let campusDraws = 0
  const renderer = {
    extensions: { has: () => true },
    getDrawingBufferSize: (size) => size.set(1601, 901),
    clear() {},
    setRenderTarget() {},
    render(object) {
      if (object === scene) campusDraws++
    },
  }
  const pipeline = lighting(renderer, sun)
  update(0, 'golden')
  for (const quality of ['high', 'medium', 'low', 'high']) {
    pipeline.resize(quality)
    campusDraws = 0
    pipeline.draw(scene, camera)
    pipeline.draw(scene, camera)
    assert.equal(campusDraws, 2, quality)
  }
})

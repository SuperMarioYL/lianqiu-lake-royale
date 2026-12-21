import { buildBudget, SceneResources } from './startup.js'
import { stats, gpuTimer } from './performance.js'
import { alignCamera } from './match-camera.js'
import { buildDrizzle } from './drizzle.js'
import { buildRoadside } from './roadside.js'
import { rain, weather, roadReflections } from './rainlight.js'
import { buildCourt, court } from './motor-court.js'
import { movingShadow } from './motion-shadow.js'
import { terrainAt } from './terrain.js'
import { placeCoaches } from './tram-motion.js'
import { trainView } from './viewpoints.js'
import { viewScale } from './aerial.js'
import { finishes, loadSurfaces } from './surfaces.js'
import { tramDistance, stationTime } from './paths.js'
import { campusEdge } from './districts.js'
import { daylight, sunDirection } from './daylight.js'
import * as T from 'three'
import { lighting, captureCampus } from './light.js'
import { buildCascade } from './cascade.js'
import { buildGarden } from './garden.js'
import { buildSummitGarden } from './summit-garden.js'
import { buildArchitecture } from './architecture.js'
import { loadPaving } from './paving-pack.js'
import { buildShore } from './shore.js'
import { buildings, obstacles, trace, groundY, isWater } from './world.js'
import { createViewModel } from './avatars.js'
import { SEATS } from './airborne.js'
import { courses } from './courses.js'
import { createSupplyDrops } from './supply-drop.js'
import { createCarCrew } from './car-crew.js'
import { eventTour } from './event-tour.js'
import { createRaceGates } from './race-gates.js'
import { crewTags } from './crew-tags.js'
import { skyFerry, flightCamera } from './air-view.js'
import { createActor, renderPlayers } from './players.js'
import { createExhibits, rideId } from './exhibits.js'
import { createMotorcycle } from './motorcycle.js'
import { riderCamera, withRiderView } from './rider-view.js'
import { createBikeLight } from './bike-light.js'
import { isMotorcycle } from './fleet.js'
import { createLuxeed } from './luxeed.js'
import { createMaextro } from './maextro.js'
import { createV9 } from './v9.js'
import { buildPlateau } from './plateau.js'
import { buildIslet } from './islet.js'
import { buildIsland } from './island.js'
import { buildWaterTown } from './watertown.js'
import { createCar } from './cars.js'
import { createEffects } from './effects.js'
import { carPose, createCars } from './driving.js'
import { buildForecourt } from './forecourt-model.js'
import { buildPromenade } from './promenade.js'
import { buildLandmarks } from './landmarks.js'
import { buildHalls } from './halls.js'
import { buildBridges } from './bridges.js'
import { CAPACITY, EYE, RELOAD, dashWeight } from './motion.js'

const ease = (a, b, t) => a + (b - a) * t
const damp = (rate, dt) => 1 - Math.exp(-dt * rate)

function addLights(scene, view = false) {
  const sun = new T.DirectionalLight(0xffebcb, view ? 1.8 : 3.55)
  sun.position.set(-214, 158, 123)
  scene.add(sun, new T.HemisphereLight(0xbfdcff, 0xffce9e, view ? 1.8 : 1.12))
  if (!view) {
    sun.castShadow = true
    Object.assign(sun.shadow.camera, { left: -218, right: 218, top: 211, bottom: -211, near: 6, far: 660 })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.mapSize.set(4096, 4096)
    sun.shadow.bias = -0.00018
    sun.shadow.normalBias = 0.046
    sun.shadow.radius = 2
  }
  return sun
}

function border(scene) {
  // Soft grid visible only at the perimeter, so a closed edge never looks like an open road.
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader:
      'varying vec3 wp;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}',
    fragmentShader: `varying vec3 wp;void main(){
      float fade=(1.-smoothstep(6.,28.,distance(cameraPosition.xz,wp.xz)))*(1.-smoothstep(1.,5.,wp.y));
      vec2 cell=fract(vec2(wp.x+wp.z,wp.y)*1.7);
      float grid=smoothstep(.96,1.,max(cell.x,cell.y));
      gl_FragColor=vec4(.38,.94,1.,fade*(.15+.5*grid));}`,
  })
  const mask = []
  for (let i = 0, j = campusEdge.length - 1; i < campusEdge.length; j = i++) {
    const [x, z] = campusEdge[i],
      [a, b] = campusEdge[j]
    mask.push(x, 0, z, a, 0, b, a, 5, b, x, 0, z, a, 5, b, x, 5, z)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(mask, 3))
  scene.add(new T.Mesh(geometry, material))
}

// Keep over-the-shoulder crosshairs on the same world point as server pulses.
function cameraRig(cam, me, car, third, focus, bridgeLimit) {
  const yaw = car ? car.yaw : me.yaw
  const bike = isMotorcycle(me.car)
  const pitch = car ? (bike ? -0.205 : -0.29) : me.pitch
  const cx = Math.cos(yaw),
    sx = Math.sin(yaw),
    cp = Math.cos(pitch)
  const dir = new T.Vector3(sx * cp, Math.sin(pitch), -cx * cp)
  const eye = new T.Vector3(me.x, me.y + EYE, me.z)
  cam.position.copy(eye)
  cam.rotation.set(pitch, -yaw, 0, 'YXZ')
  if (!car && !third && me.alive) return true
  const start = eye.clone()
  const dist = car ? (bike ? 5.2 : 8.6) : me.alive ? 3.65 : 5
  const offset = dir.clone().multiplyScalar(-dist)
  if (!car) {
    const side = 0.68 * (1 - focus)
    offset.x += side * cx
    offset.z += side * sx
    offset.y += me.alive ? 0.52 : 2.6
  } else offset.y += bike ? 0.55 : 1.25
  const length = offset.length()
  offset.normalize()
  // A straight facade can be flush with its bounding box. Allow for
  // roundoff between the two intersections when placing the trailing lens.
  const limit = trace(start.x, start.y, start.z, offset.x, offset.y, offset.z, length, 1e-9)
  const arm = Math.max(0, bridgeLimit(start, offset, limit) - 0.22)
  if (arm < 0.98 && !car) return true
  cam.position.addScaledVector(offset, arm)
  cam.position.y = Math.max(cam.position.y, me.y < 0 ? 1.65 : terrainAt(cam.position.x, cam.position.z) + 0.4)
  if (!car) {
    const target = Math.max(1.5, trace(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, 65))
    cam.lookAt(eye.addScaledVector(dir, target))
  } else cam.lookAt(start.addScaledVector(dir, car ? 7 : 3.5))
  return false
}

// Position soft contact patches against the same floor as the server. Dynamic
// meshes stay out of the cached directional map, which covers static streets.
function runnerShadows(scene, capacity) {
  const geometry = new T.PlaneGeometry(1.35, 1.05).rotateX(-Math.PI / 2)
  const material = new T.ShaderMaterial({
    vertexShader: `varying vec2 p;
      void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 p;
      void main(){gl_FragColor=vec4(.015,.025,.04,.62*pow(max(0.,1.-dot(p,p)),2.));}`,
    transparent: true,
    depthWrite: false,
  })
  const mesh = new T.InstancedMesh(geometry, material, capacity)
  mesh.frustumCulled = false
  mesh.count = 0
  scene.add(mesh)
  const dummy = new T.Object3D()
  return (list, dais = false) => {
    mesh.count = 0
    for (const a of list) {
      if (!a.root.visible) continue
      if (a.mode === 'plane') {
        dummy.position.copy(a.root.position)
        dummy.position.y += 0.018
        dummy.rotation.copy(a.root.rotation)
        dummy.scale.setScalar(0.89)
        dummy.updateMatrix()
        mesh.setMatrixAt(mesh.count++, dummy.matrix)
        continue
      }
      if (a.mode !== 'ground') continue
      const { x, y, z } = a.root.position
      const floor = dais ? court.y : groundY(x, z, y)
      if (isWater(x, z) || y > floor + 1.6) continue
      dummy.position.set(x, floor + 0.044, z)
      dummy.rotation.z = Math.atan2(groundY(x + 0.15, z, y) - groundY(x - 0.15, z, y), 0.3)
      dummy.rotation.x = -Math.atan2(groundY(x, z + 0.15, y) - groundY(x, z - 0.15, y), 0.3)
      dummy.scale.setScalar(Math.max(0.48, 1 - (y - floor) * 0.28))
      dummy.updateMatrix()
      mesh.setMatrixAt(mesh.count++, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }
}

export async function createScene(canvas, quality, progress, options = {}) {
  const resources = new SceneResources()
  try {
    const scene = await buildScene(canvas, quality, progress, options, resources.own)
    scene.dispose = resources.dispose
    return scene
  } catch (error) {
    resources.dispose()
    throw error
  }
}

async function buildScene(
  canvas,
  quality,
  progress,
  { still = false, signal = new AbortController().signal },
  own,
) {
  const checkpoint = buildBudget(signal)
  const start = performance.now()
  function step(n, label) {
    if (stats) console.info('Campus build', label, Math.round(performance.now() - start), 'ms')
    stats?.mark('stage' + n)
    progress(n, label)
  }
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  own(renderer)
  const gl = renderer.getContext()
  if (gl.isContextLost()) throw new Error('WebGL context lost')
  const timer = stats && gpuTimer(gl)
  if (timer) own(timer)
  renderer.autoClear = false
  renderer.info.autoReset = false
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene(),
    view = new T.Scene()
  const camera = new T.PerspectiveCamera(67, 1, 0.12, 1060)
  const hands = new T.PerspectiveCamera(54, 1, 0.01, 6)
  view.add(hands)
  const model = still ? null : createViewModel()
  if (model) hands.add(model.root)
  scene.fog = new T.Fog(0xc1daea, 102, 645)
  const sun = addLights(scene)
  const light = own(lighting(renderer, sun))
  own(sun.shadow)
  scene.add(sun.target)
  const handLight = addLights(view, true)
  const viewRotation = new T.Quaternion()

  step(10, '载入材质和地表数据')
  const [loaded, paving] = await Promise.all([loadSurfaces(own, signal), loadPaving(signal)])
  signal.throwIfAborted()
  Object.assign(finishes, loaded)
  own({
    dispose() {
      for (const key of Object.keys(loaded)) if (finishes[key] === loaded[key]) delete finishes[key]
    },
  })
  for (const texture of Object.values(paving)) own(texture)
  // Submit the large texture transfers before the first environment pass.
  // The GPU can process them while the CPU builds the geometry.
  step(14, '上传地表与材质贴图')
  await checkpoint(true)
  for (const texture of Object.values(paving)) {
    renderer.initTexture(texture)
    await checkpoint(true)
  }
  for (const surface of Object.values(loaded)) {
    for (const texture of surface.isTexture ? [surface] : Object.values(surface)) {
      if (texture) renderer.initTexture(texture)
      await checkpoint()
    }
  }
  const sky = finishes.sky
  scene.background = sky
  scene.environment = view.environment = sky
  scene.environmentIntensity = 0.42
  view.environmentIntensity = 0.52
  step(18, '铺设湖岸与跨湖桥')
  await checkpoint(true)
  const shore = await buildShore(scene, { quality, buildings, paving, checkpoint, own })
  step(32, '构建园区建筑')
  await checkpoint(true)
  await buildArchitecture(scene, buildings, checkpoint)
  await checkpoint()
  buildLandmarks(scene, buildings)
  await checkpoint()
  buildHalls(scene, buildings)
  await checkpoint()
  const bridgeLimit = buildBridges(scene)
  await checkpoint()
  buildPromenade(scene)
  await checkpoint()
  buildForecourt(scene)
  await checkpoint()
  buildIsland(scene, buildings)
  await checkpoint()
  buildIslet(scene)
  await checkpoint()
  buildWaterTown(scene, buildings)
  await checkpoint()
  const plateau = buildPlateau(scene, buildings)
  step(47, '种植街树与花木')
  await checkpoint(true)
  buildSummitGarden(scene)
  await checkpoint()
  const garden = await buildGarden(scene, obstacles, checkpoint)
  await checkpoint()
  const edges = buildRoadside(scene)
  await checkpoint()
  const drops = buildDrizzle(scene)
  await checkpoint()
  const cascade = buildCascade(scene, buildings)
  border(scene)
  step(61, '生成园区环境倒影')
  await checkpoint(true)
  renderer.shadowMap.enabled = quality !== 'low'
  renderer.shadowMap.autoUpdate = false
  if (light.available && quality !== 'low') {
    await captureCampus(renderer, scene, shore, quality, checkpoint, own)
  }
  step(71, '准备角色与车辆')
  await checkpoint(true)
  scene.environmentIntensity = 0.63
  view.environment = scene.environment
  const setLight = daylight(scene, view, sun, sky)
  const parked = createCars()
  const factories = [createCar, createLuxeed, createMaextro, createV9]
  const cars = []
  for (const { id } of parked) {
    await checkpoint()
    cars.push(isMotorcycle(id) ? createMotorcycle(id) : factories[id % factories.length](id))
  }
  cars.forEach((c) => scene.add(c.root))
  const bikeLights = still
    ? []
    : parked.filter((p) => isMotorcycle(p.id)).map(({ id }) => ({ id, draw: createBikeLight(scene) }))
  shore.excludeRain(drops.root)
  const reflectRoad = roadReflections(renderer, scene, shore.land, shore.lake, own)
  const ferry = still ? null : skyFerry(scene)
  const supplies = still ? null : createSupplyDrops(scene)
  const gates = still ? null : createRaceGates(scene, courses)
  const showCrew = still ? null : crewTags(document.getElementById('crewTags'))
  const actors = []
  if (!still) {
    for (let i = 0; i < SEATS; i++) {
      await checkpoint()
      actors.push(createActor(i, scene))
    }
  }
  const crew = still ? null : createCarCrew(cars, actors)
  const platform = buildCourt(scene, [...cars, ...actors.slice(0, 1)])
  // Moving objects have contact shadows and must never bake into the sun map.
  for (const a of [...cars, ...actors]) a.root.traverse((o) => (o.castShadow = false))
  const contact = runnerShadows(scene, actors.length)
  const shadow = still ? null : movingShadow(scene, renderer, own)
  const remotePoint = new T.Vector3()
  const fx = createEffects(scene, (id) => {
    const actor = actors.find((a) => a.id === id && a.root.visible && a.mode === 'ground')
    return actor?.emitter.getWorldPosition(remotePoint)
  })
  let shadowCar
  function castShowroomShadow(id) {
    if (id === shadowCar) return
    if (shadowCar != null) cars[shadowCar].root.traverse((o) => (o.castShadow = false))
    if (id != null) cars[id].root.traverse((o) => (o.castShadow = o.isMesh && !o.material.transparent))
    renderer.shadowMap.needsUpdate = true
    shadowCar = id
  }
  let focus = 0,
    scale = 1,
    ms = 0,
    count = 0
  let mySpeed = 0,
    lastX,
    lastZ
  let lastWidth, lastHeight, lastRatio, lastQuality
  function resize() {
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight)
    camera.aspect = hands.aspect = w / h
    camera.updateProjectionMatrix()
    hands.updateProjectionMatrix()
    const pixels = { low: 800000, medium: 1650000, high: 3300000 }[quality]
    // Inspection views draw on demand. Spend their spare frame budget on
    // subpixel railings, mullions and roof edges at normal desktop density.
    const ratio = still ? Math.max(1.65, devicePixelRatio) : devicePixelRatio
    const pixelRatio = Math.min(ratio, Math.sqrt(pixels / (w * h))) * scale
    const changed = w !== lastWidth || h !== lastHeight || pixelRatio !== lastRatio
    if (!changed && quality === lastQuality) return
    if (changed) renderer.setDrawingBufferSize(w, h, pixelRatio)
    lastWidth = w
    lastHeight = h
    lastRatio = pixelRatio
    lastQuality = quality
    light.resize(quality)
    renderer.shadowMap.needsUpdate = true
  }
  function setQuality(q) {
    if (lastQuality === q && scale === 1) return resize()
    quality = q
    scale = 1
    ms = count = 0
    renderer.shadowMap.enabled = q !== 'low'
    shore.setQuality(q)
    resize()
  }
  setQuality(quality)
  step(78, '准备光影与水面')
  await checkpoint(true)
  camera.position.set(1, 7, 79)
  camera.lookAt(2, 6, -45)
  const programs = []
  if (!still) programs.push(renderer.compileAsync(view, hands))
  programs.push(light.prepare(scene, camera))
  await Promise.all(programs)
  step(87, '绘制湖岸与环境倒影')
  await checkpoint(true)
  setLight(Date.now())
  for (const car of cars) car.root.visible = false
  for (const actor of actors) actor.root.visible = false
  shore.update(0, camera, [])
  edges.update(camera)
  light.draw(scene, camera)
  signal.throwIfAborted()
  if (gl.isContextLost()) throw new Error('WebGL context lost')
  resize()
  window.addEventListener('resize', resize)
  own({ dispose: () => window.removeEventListener('resize', resize) })
  step(95, '进入练秋湖')

  // Centre the sun map on the visible district. The inset keeps the shadow
  // texels stable for small head movements and covers the far lakeside.
  const shadowCenter = new T.Vector3()
  const shadowDir = new T.Vector3()
  let shadowRange = 0
  function drawWorld(seconds, inside = false) {
    edges.update(camera)
    drops.update(seconds, camera, platform.visible || inside ? 0 : rain.value, quality)
    const distance = camera.position.y > 520 ? 1350 : camera.position.y > 96 ? 435 : 218
    if (
      distance !== shadowRange ||
      !shadowDir.equals(sunDirection.value) ||
      Math.abs(camera.position.z - shadowCenter.z) > 65 ||
      Math.abs(camera.position.x - shadowCenter.x) > 65
    ) {
      shadowCenter.set(Math.round(camera.position.x / 80) * 80, 0, Math.round(camera.position.z / 80) * 80)
      shadowDir.copy(sunDirection.value)
      if (distance !== shadowRange) {
        shadowRange = distance
        const range = sun.shadow.camera
        Object.assign(range, {
          left: -distance,
          right: distance,
          top: distance,
          bottom: -distance,
          far: distance * 3.1,
        })
        sun.shadow.normalBias = (0.046 * distance) / 218
        range.updateProjectionMatrix()
      }
      sun.position
        .copy(shadowDir)
        .multiplyScalar(distance * 1.46)
        .add(shadowCenter)
      sun.target.position.copy(shadowCenter)
      renderer.shadowMap.needsUpdate = true
    }
    // All transforms are final, including the rider's current parent. Only
    // the camera, culling and render target change during reflection passes.
    const begin = stats && performance.now()
    scene.updateMatrixWorld()
    const updated = stats && performance.now()
    scene.matrixWorldAutoUpdate = false
    const query = timer?.start()
    try {
      reflectRoad(camera, quality, platform.visible, drops.root)
      if (stats) {
        stats.sample('transforms', updated - begin)
        stats.sample('road', performance.now() - updated)
      }
      light.draw(scene, camera)
    } finally {
      scene.matrixWorldAutoUpdate = true
      if (query) timer.stop()
    }
    if (stats) {
      Object.assign(stats.resources, renderer.info.memory, {
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
        scale,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      })
    }
  }

  function event(e, me) {
    if (e.type === 'gate' && e.id === me.id) gates.pass(e.course, e.gate, e.finish)
    if (e.type === 'shot') {
      const a = actors.find((a) => a.id === e.id)
      if (a) a.flash = 1
    }
    fx.event(e, me)
  }
  const glowPoint = new T.Vector3()
  function viewOrigin() {
    // The hands and world are drawn with different lenses. Project the
    // energy core through both so the first pixel always meets the model.
    const local = model.getOrigin(glowPoint)
    const depth = -local.z
    local.applyMatrix4(hands.projectionMatrix)
    const projection = camera.projectionMatrix.elements
    camera.updateMatrixWorld()
    return local
      .set((local.x * depth) / projection[0], (local.y * depth) / projection[5], -depth)
      .applyMatrix4(camera.matrixWorld)
  }
  function drawView() {
    // Match highlights in the separate near-field pass to the real sky
    // direction and the campus probe as the player turns.
    viewRotation.copy(camera.quaternion).invert()
    handLight.position.copy(sunDirection.value).applyQuaternion(viewRotation)
    view.environmentRotation.setFromQuaternion(viewRotation)
    renderer.clearDepth()
    renderer.render(view, hands)
  }
  const demonstrations = still ? null : eventTour({ camera, cars, crew, gates, supplies })
  const exhibits = still
    ? null
    : createExhibits({ scene, camera, actors, cars, model, ferry, fx, viewOrigin, bridgeLimit })
  function reset() {
    exhibits?.reset()
    demonstrations?.reset()
    fx.clear()
    gates?.clear()
    supplies?.clear()
    crew?.clear()
    focus = mySpeed = 0
    lastX = lastZ = undefined
    for (const a of actors) {
      a.id = null
      a.mode = null
      a.flash = 0
      a.root.visible = false
      if (a.root.parent !== scene) scene.add(a.root)
    }
    if (ferry) ferry.root.visible = false
    castShowroomShadow(null)
  }
  function frame(dt, state, me, third, mode, time, close, helmet, passive) {
    platform.visible = false
    camera.up.set(0, 1, 0)
    camera.near = 0.12
    const height = Math.max(0, me.y - 18)
    camera.far = 1300 + 2 * height
    scene.fog.near = 161 + height * 1.14
    scene.fog.far = 914 + height * 2.8
    const blend = damp(17, dt)
    const plane = ferry.position(time, me.flight === 'plane' ? me.drop : 0)
    if (me.flight || me.car != null || !me.alive) mySpeed = 0
    else if (lastX !== undefined)
      mySpeed = ease(
        mySpeed,
        Math.min(9, Math.hypot(me.x - lastX, me.z - lastZ) / Math.max(0.002, dt)),
        blend,
      )
    lastX = me.x
    lastZ = me.z
    const car = me.car != null ? cars[me.car].root : null
    for (const p of state.cars) {
      const c = cars[p.id],
        r = c.root
      // sampleWorld already reconciles the local driver and interpolates
      // remote motion. A second smoothing pass would separate the rider.
      const pose = carPose(p)
      r.position.set(p.x, pose.y, p.z)
      r.rotation.set(pose.pitch, -p.yaw, pose.roll, 'YXZ')
      r.visible = Math.hypot(me.x - p.x, me.z - p.z) < 174
      if (r.visible) c.update(dt, p.speed, p.steer, p.driver != null, camera)
    }
    focus = ease(focus, me.focus && !car ? 1 : 0, blend)
    const driver = car ? { ...me, x: car.position.x, y: car.position.y, z: car.position.z } : me
    let onboard = helmet && me.alive && isMotorcycle(me.car)
    let first = false
    if (me.flight) {
      flightCamera(camera, me, plane, close, bridgeLimit)
    } else if (onboard) {
      riderCamera(camera, cars[me.car], state.cars[me.car].speed)
    } else {
      first = cameraRig(
        camera,
        driver,
        car ? { yaw: -car.rotation.y } : null,
        third && !me.focus,
        focus,
        bridgeLimit,
      )
      const riding = isMotorcycle(me.car)
      const fov = riding
        ? 62 + Math.abs(state.cars[me.car].speed) * 0.32
        : car
          ? 69
          : 66 + (me.sprint ? 4 : 0) - focus * 24
      const dash = dashWeight(me)
      camera.fov = ease(camera.fov, fov + dash * 7, blend)
      if (first && dash) camera.position.y -= 0.18 * dash
      // A very short chase arm backs the lens into the helmet.
      if (riding && me.alive && camera.position.distanceToSquared(car.position) < 5.8) {
        riderCamera(camera, cars[me.car], state.cars[me.car].speed)
        onboard = true
      }
    }
    camera.updateProjectionMatrix()
    renderPlayers(actors, scene, camera, dt, time, state, me, 1, plane, first, cars, mySpeed)
    contact(actors)
    const local = actors[me.index]
    castShowroomShadow(null)
    weather(state.clock, mode)
    setLight(state.clock)
    gates.update(time, camera, me)
    crew.update(state, camera, time)
    supplies.update(state.dropPhase + (time - state.time), camera, state.drops)
    for (const { id, draw } of bikeLights) {
      const p = state.cars[id],
        bike = cars[id]
      const active = p.driver != null && camera.position.distanceToSquared(bike.root.position) < 100 ** 2
      draw(active ? bike : null, p.steer, bike.braking)
    }
    plateau.update(state.clock)
    shore.update(time, camera, state.players)
    cascade.update(time, camera)
    garden.update(time, camera)
    const foreground = first && me.alive && !car && !me.flight
    let origin = null
    if (foreground) {
      model.update(
        dt,
        mySpeed,
        local.flash,
        focus,
        me.reload ? 1 - me.reload / RELOAD : 0,
        time,
        me.ammo / CAPACITY,
      )
      origin = viewOrigin()
    } else if (local.root.visible && local.mode === 'ground') {
      origin = local.emitter.getWorldPosition(glowPoint)
    }
    fx.update(dt, time, state.items, camera, origin)
    renderer.info.reset()
    const caster = isMotorcycle(me.car) ? car : local.mode === 'ground' ? local.root : null
    shadow(quality === 'low' ? null : caster, false)
    withRiderView(onboard ? local : null, () => drawWorld(time, me.flight === 'plane'))
    if (foreground) drawView()
    showCrew(camera, me, state)
    if (!document.hidden && !passive && !stats?.fixed) {
      ms += dt * 1000
      count++
      if (count >= 65) {
        const avg = ms / count
        const adjusted =
          avg > 28 ? Math.max(0.65, scale - 0.12) : avg < 16 ? Math.min(1, scale + 0.05) : scale
        ms = count = 0
        if (scale !== adjusted) {
          scale = adjusted
          resize()
        }
      }
    }
  }
  let save
  function requestPhoto(callback) {
    save = callback
  }
  const rearSeat = new T.Object3D(),
    frontSeat = new T.Object3D(),
    cabinTarget = new T.Vector3()
  let prevShot, prevStart, prevFrame
  function preview(shot, seconds, orbit) {
    const changed = prevShot !== shot || prevStart !== orbit.started
    if (changed) reset()
    const dt = changed ? 1 / 60 : Math.max(0.001, Math.min(0.12, seconds - prevFrame))
    prevFrame = seconds
    prevShot = shot
    prevStart = orbit.started
    const selected = shot.car
    const [x, y, z, tx, ty, tz, fov] = shot.pose
    platform.visible = selected != null || shot.show === 'pilot'
    const plan = orbit.plan?.active
    const elapsed = Math.max(0, seconds - orbit.started)
    if (shot.start != null) seconds = shot.start + elapsed
    if (shot.stop) seconds = stationTime(shot.stop) + elapsed - 2.5
    if (shot.size) {
      alignCamera(camera, shot)
      scene.fog.near = shot.fog?.[0] ?? (shot.up ? y + 70 : 204)
      scene.fog.far = shot.fog?.[1] ?? (shot.up ? y + 560 : 1230)
      if (shot.tramTime != null) seconds = shot.tramTime
    } else if (plan) {
      const { x, z, zoom } = orbit.plan
      const halfHeight = 0.5 * innerHeight * viewScale(innerWidth, innerHeight, zoom)
      const altitude = Math.max(123, Math.min(2700, halfHeight * 2.25))
      camera.up.set(-1, 0, 0)
      camera.position.set(x, altitude, z)
      camera.lookAt(x, 0, z)
      camera.near = altitude - 102
      camera.far = altitude + 120
      scene.fog.near = altitude + 30
      scene.fog.far = altitude + 140
      camera.fov = T.MathUtils.radToDeg(2 * Math.atan(halfHeight / altitude))
    } else {
      camera.up.set(0, 1, 0)
      camera.position.set(x, y + terrainAt(x, z), z)
      camera.lookAt(tx, ty + terrainAt(tx, tz), tz)
      if (shot.inside) {
        placeCoaches(rearSeat, frontSeat, seconds)
        frontSeat.localToWorld(camera.position.set(x, y, z))
        camera.lookAt(frontSeat.localToWorld(cabinTarget.set(tx, ty, tz)))
      }
      if (shot.follow) {
        const [a, b, c, d, e, f] = trainView(tramDistance(seconds))
        camera.position.set(a, b, c)
        camera.lookAt(d, e, f)
      }
      camera.near = shot.inside ? 0.055 : 0.12
      camera.far = Math.max(1540, shot.fog?.[1] || 0)
      scene.fog.near = shot.fog?.[0] ?? 185 + Math.max(0, y - 42) * 1.03
      scene.fog.far = shot.fog?.[1] ?? 1015 + Math.max(0, y - 50) * 1.7
      if (selected != null) {
        const bike = isMotorcycle(selected)
        const radius = orbit.zoom * (bike ? 3.65 : 7.65 * Math.max(1, Math.min(1.5, 0.65 / camera.aspect)))
        camera.position.set(
          court.x + Math.cos(orbit.angle) * radius,
          orbit.height + court.y,
          court.z + Math.sin(orbit.angle) * radius,
        )
        camera.lookAt(court.x, court.y + (bike ? 0.64 : 0.77), court.z)
      }
      if (selected == null) {
        camera.rotation.reorder('YXZ')
        camera.rotation.y += orbit.yaw
        camera.rotation.x = T.MathUtils.clamp(camera.rotation.x + orbit.pitch, -1.565, 1.565)
      }
      const portraitFov =
        2 *
        T.MathUtils.radToDeg(Math.atan(Math.tan(T.MathUtils.degToRad(fov / 2)) / Math.min(1, camera.aspect)))
      camera.fov = Math.min(102, orbit.optical * Math.min(96, portraitFov))
    }
    camera.updateProjectionMatrix()
    for (const a of actors) a.root.visible = false
    for (const p of parked) {
      if ((shot.show === 'ride' && p.id === rideId) || (shot.show === 'race' && p.id === 0)) continue
      const { root } = cars[p.id]
      root.visible = selected == null || p.id === selected
      if (selected == null) {
        const pose = carPose(p)
        root.position.set(p.x, pose.y, p.z)
        root.rotation.set(pose.pitch, -p.yaw, pose.roll, 'YXZ')
      } else {
        root.position.set(court.x, court.y, court.z)
        root.rotation.set(0, -Math.PI / 2, 0, 'YXZ')
      }
      if (root.visible)
        cars[p.id].update(changed && isMotorcycle(p.id) ? 1 : dt, 0, 0, selected != null, camera)
    }
    let origin = null,
      samples = []
    if (shot.show === 'race') demonstrations?.race(dt, elapsed, orbit)
    else if (shot.show === 'supply') demonstrations?.supply(elapsed, orbit)
    else if (shot.show === 'supplyLineup') samples = demonstrations?.supplyLineup(elapsed, orbit) ?? []
    else if (shot.show) origin = exhibits?.draw(shot, orbit, dt, elapsed)
    if (shot.show) camera.updateProjectionMatrix()
    contact(actors, platform.visible)
    castShowroomShadow(isMotorcycle(selected) ? null : selected)
    weather(Date.now(), orbit.weather)
    setLight(Date.now(), orbit.light)
    for (const { id, draw } of bikeLights) {
      if (shot.show === 'ride' && id === rideId) draw(cars[id], null, cars[id].braking)
      else draw()
    }
    plateau.update(Date.now())
    shore.update(seconds, camera, [])
    cascade.update(seconds, camera)
    garden.update(seconds, camera)
    fx.update(shot.show === 'pulse' ? dt * 0.24 : dt, seconds, samples, camera, origin)
    renderer.info.reset()
    const caster = isMotorcycle(selected)
      ? cars[selected].root
      : shot.show === 'ride'
        ? cars[rideId].root
        : actors[0]?.mode === 'ground'
          ? actors[0].root
          : null
    shadow?.(quality === 'low' ? null : caster, platform.visible)
    withRiderView(shot.helmet ? actors[0] : null, () =>
      drawWorld(seconds, shot.inside || shot.show === 'cabin' || shot.show === 'ferry'),
    )
    if (origin) drawView()
    if (save) {
      canvas.toBlob(save, 'image/jpeg', 0.96)
      save = null
    }
  }
  return {
    frame,
    reset,
    event,
    setQuality,
    preview,
    resize,
    requestPhoto,
    get lost() {
      return gl.isContextLost()
    },
    get triangles() {
      return renderer.info.render.triangles
    },
    get calls() {
      return renderer.info.render.calls
    },
  }
}

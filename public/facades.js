import { finishes } from './surfaces.js'
import { dusk } from './daylight.js'
import * as THREE from 'three'

function texture(w, h, paint) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  paint(canvas.getContext('2d'))
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.anisotropy = 4
  return map
}

// Tinted in the mesh so a single tile can serve several different buildings.
function masonry(cols, rows, joint, offset, grain) {
  return texture(512, 512, (ctx) => {
    let seed = 2857
    const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    ctx.fillStyle = '#9d9b97'
    ctx.fillRect(0, 0, 512, 512)
    const w = 512 / cols,
      h = 512 / rows
    for (let r = 0; r < rows; r++) {
      for (let col = -1; col < cols; col++) {
        const x = (col + offset * (r % 2)) * w,
          y = r * h
        const level = 250 - Math.round(rand() * grain)
        ctx.fillStyle = `rgb(${level} ${level} ${level})`
        ctx.fillRect(x, y, w - joint, h - joint)
        ctx.fillStyle = 'rgba(34,23,15,.23)'
        ctx.fillRect(x, y + h - joint - 2, w - joint, 2)
        ctx.fillStyle = 'rgba(255,255,235,.45)'
        ctx.fillRect(x, y, w - joint, 2)
      }
    }
    const data = ctx.getImageData(0, 0, 512, 512)
    for (let i = 0; i < data.data.length; i += 4) {
      const n = (rand() - 0.5) * grain * 0.8
      for (let k = 0; k < 3; k++) data.data[i + k] += n
    }
    ctx.putImageData(data, 0, 0)
  })
}

// The upper half holds four shop interiors. The lower half serves arched
// fanlights and the few doors on buildings with their own geometry.
export function shopUV(index) {
  return [(index + 0.012) / 4, 0.508, (index + 0.988) / 4, 0.992]
}

function shopInterior(ctx, index) {
  ctx.save()
  ctx.translate(index * 256, 0)
  ctx.beginPath()
  ctx.rect(0, 0, 256, 512)
  ctx.clip()
  const tint = ctx.createLinearGradient(0, 0, 0, 512)
  tint.addColorStop(0, '#2d2926')
  tint.addColorStop(0.35, '#825739')
  tint.addColorStop(0.82, '#37271f')
  tint.addColorStop(1, '#796557')
  ctx.fillStyle = tint
  ctx.fillRect(0, 0, 256, 512)
  const rect = (color, x, y, w, h) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  const oval = (color, x, y, w, h, angle = 0) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(x, y, w, h, angle, 0, Math.PI * 2)
    ctx.fill()
  }
  // The counter is a separate, nearer plane in the glazing shader.
  rect('#412d20', 18, 98, 220, 277)
  rect('#d7a067', 23, 99, 210, 3)
  if (index === 0) {
    const books = ['#74362a', '#c79255', '#426065', '#ddceb4', '#799075', '#895030']
    for (let i = 0; i < 4; i++) {
      const y = 178 + i * 53
      rect('#241a19', 21, y, 214, 8)
      rect('#e1ba83', 22, y + 1, 212, 2)
      for (let j = 0; j < 24; j++) {
        if ((j + 2 * i) % 13 === 8) continue
        const h = 25 + ((j * 7 + i * 5) % 18)
        rect(books[(i + j * 5) % 6], 26 + j * 8.5, y - h, 7.6, h)
      }
    }
  } else if (index === 1) {
    rect('#242522', 42, 136, 172, 101)
    for (const x of [51, 132]) {
      rect('#d4c49b', x, 149, 27, 4)
      for (let i = 0; i < 5; i++) rect('#8f8672', x, 163 + i * 13, 38 + ((i * 7) % 18), 2)
    }
    rect('#22201f', 43, 260, 94, 58)
    rect('#9d9280', 40, 263, 100, 26)
    rect('#d6c4a1', 43, 314, 94, 4)
    for (const x of [66, 110]) rect('#ded6c3', x, 300, 15, 13)
  } else if (index === 2) {
    rect('#676647', 24, 113, 208, 249)
    for (const x of [69, 122, 183]) {
      const y = 274 + 42 * Math.sin(x * 0.63)
      for (let i = 0; i < 46; i++) {
        const u = x + 27 * Math.sin(2.18 * i)
        const v = y - ((i * 19) % 78)
        oval(['#344631', '#818e57', '#485f37', '#d6aa77'][i % 4], u, v, 9, 5, i * 0.6)
      }
      rect('#aa7956', x - 17, y, 34, 62)
    }
  } else {
    for (const y of [201, 289]) {
      rect('#b98256', 23, y, 210, 8)
      for (const x of [52, 105, 156, 201]) {
        const h = 28 + ((x + y) % 20)
        oval(x > 120 ? '#869a8d' : '#bb9269', x, y - h / 2, 14, h / 2)
        rect('#734732', x - 8, y - h - 1, 16, 5)
        rect('#e4cda8', x - 5, y - h / 2 - 7, 10, 16)
      }
    }
  }
  for (const x of [48, 199]) {
    const y = 121 + ((x + index * 4) % 33)
    rect('#1e1715', x, 0, 2, y)
    oval('#af7440', x, y + 5, 17, 12)
    oval('#ffe8b4', x, y + 11, 18, 4)
  }
  ctx.restore()
}

function foliage() {
  return texture(512, 128, (ctx) => {
    let seed = 32
    const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
    ctx.fillStyle = '#354321'
    ctx.fillRect(0, 31, 512, 97)
    for (let i = 0; i < 4600; i++) {
      const x = random() * 512,
        y = random() * 131 + 9 + 5 * Math.sin(x * 0.091)
      const n = (1.31 - y * 0.0046) * (0.46 + 0.74 * random())
      ctx.fillStyle = 'rgb(' + Math.round(95 * n) + ' ' + Math.round(136 * n) + ' ' + Math.round(63 * n) + ')'
      ctx.beginPath()
      ctx.ellipse(x, y, 2.4 + random() * 5, 2 + random() * 2, random() * Math.PI, 0, Math.PI * 2)
      ctx.fill()
    }
  })
}

function windowAtlas() {
  return texture(1024, 1024, (ctx) => {
    for (let i = 0; i < 4; i++) shopInterior(ctx, i)
    for (let index = 0; index < 8; index++) {
      ctx.save()
      ctx.translate((index % 4) * 256, 512 + Math.floor(index / 4) * 256)
      ctx.beginPath()
      ctx.rect(0, 0, 256, 256)
      ctx.clip()
      const warm = index === 6
      const gradient = ctx.createLinearGradient(0, 0, 28, 256)
      gradient.addColorStop(0, warm ? '#6f4f38' : '#122735')
      gradient.addColorStop(0.18, warm ? '#bb8758' : '#3f626c')
      gradient.addColorStop(0.6, warm ? '#704d34' : '#1d4253')
      gradient.addColorStop(1, warm ? '#372d31' : '#142936')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, 256, 256)
      // Simple panes stay clear behind the real arch mouldings. Only the
      // occasional roller shade interrupts the reflection.
      if (index === 1 || index === 4 || index === 7) {
        const length = index === 1 ? 66 : index === 4 ? 102 : 152
        ctx.fillStyle = 'rgba(201,199,185,.34)'
        ctx.fillRect(8, 0, 240, length)
        ctx.fillStyle = '#2c3639'
        ctx.fillRect(8, length, 240, 3)
      }
      const edge = ctx.createLinearGradient(0, 0, 0, 256)
      edge.addColorStop(0, 'rgba(12,19,26,.95)')
      edge.addColorStop(0.18, 'rgba(12,19,26,0)')
      edge.addColorStop(0.95, 'rgba(12,19,26,0)')
      edge.addColorStop(1, 'rgba(12,19,26,.9)')
      ctx.fillStyle = edge
      ctx.fillRect(0, 0, 256, 256)
      ctx.strokeStyle = '#0e1a21'
      ctx.lineWidth = 11
      ctx.strokeRect(0, 0, 256, 256)
      ctx.strokeStyle = '#657479'
      ctx.lineWidth = 1
      ctx.strokeRect(6, 6, 244, 244)
      if (index !== 0) {
        ctx.fillStyle = '#202d30'
        ctx.fillRect(126, 0, 4, 256)
        ctx.fillStyle = '#677277'
        ctx.fillRect(130, 0, 1, 256)
      }
      ctx.restore()
    }
  })
}

// Shop merchandise sits beyond the counter. Project both depths through
// the same aperture and mask the shop edge before sampling a neighbor.
function glazing() {
  const material = new THREE.MeshStandardMaterial({
    map: windowAtlas(),
    vertexColors: true,
    roughness: 0.18,
    metalness: 0.24,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.night = dusk
    shader.fragmentShader =
      'uniform float night;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      {
        vec3 eye=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
        vec3 wn=inverseTransformDirection(normal,viewMatrix);
        float facing=clamp(dot(eye,wn),.05,1.);
        vec3 sky=vec3(.12,.19,.23);
        #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
          sky=textureCubeUV(envMap,envMapRotation*reflect(-eye,wn),.107).rgb;
        #endif
        vec3 room=diffuseColor.rgb;
        float blend=.28+.47*pow(1.-facing,4.);
        if (vMapUv.y>.5) {
          vec3 axis=normalize(vec3(wn.z+.0001,0.,-wn.x));
          vec2 slope=-vec2(dot(axis,eye),eye.y)/max(.18,facing);
          float tile=floor(vMapUv.x*4.);
          vec2 local=vMapUv*vec2(4.,2.)-vec2(tile,1.);
          vec2 rear=.5+.73*(local-.5)+slope*vec2(.38,.32);
          vec2 uv=(clamp(rear,.018,.982)+vec2(tile,1.))*vec2(.25,.5);
          vec3 wall=texture2D(map,uv).rgb;
          vec2 side=abs(rear-.5);
          float jamb=smoothstep(.464,.493,max(side.x,side.y));
          wall=mix(wall,vec3(.073,.045,.028),jamb);
          vec2 front=local+slope*vec2(.136,.12);
          float d=max(abs(front.x-.5)-.43,front.y-.281);
          float rim=smoothstep(.26,.27,front.y);
          vec3 oak=mix(vec3(.096,.048,.027),vec3(.52,.345,.186),rim);
          room=mix(wall,oak,1.-smoothstep(-.003,.003,d));
          room*=mix(vec3(.83,.87,.92),vec3(1.63,1.35,1.12),night);
          blend*=.65;
        } else {
          float interior=smoothstep(.024,.11,room.g);
          vec3 amber=vec3(.74,.431,.201)*interior;
          room=mix(room*.84,amber+room*.29,night);
        }
        vec3 reflected=sky*vec3(.53,.675,.755)*(1.-.9*night);
        outgoingLight=mix(room,reflected,blend)+totalSpecular*.23;
      }
      #include <opaque_fragment>`,
      )
  }
  return material
}

const signText = {
  tower: '练 秋 湖    /    A 9',
  brick: '研 发 中 心',
  classic: '学 术 会 堂',
  glass: '科 创 中 心',
  lodge: '水 镇',
  hill: '山 顶 聚 落',
  forest: '森 林 小 镇',
  college: '大 学 院 落',
  books: '湖 畔 书 店',
  coffee: '晨 光 咖 啡',
  florist: '花 屿 花 房',
  tea: '秋 水 茶 室',
  square: '广 场 站',
}

export function signUV(style) {
  const row = Object.keys(signText).indexOf(style)
  return [0, 1 - (row + 0.94) / 16, 1, 1 - (row + 0.06) / 16]
}

function signs() {
  return texture(1024, 2048, (ctx) => {
    ctx.fillStyle = '#192b34'
    ctx.fillRect(0, 0, 1024, 2048)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    Object.values(signText).forEach((line, i) => {
      ctx.fillStyle = ['#243d46', '#58382a', '#234236', '#754824'][i - 8] ?? '#192b34'
      ctx.fillRect(0, i * 128, 1024, 128)
      ctx.fillStyle = '#f7ddae'
      ctx.font = '600 67px "PingFang SC", "Microsoft YaHei", sans-serif'
      ctx.fillText(line, 512, i * 128 + 66)
      ctx.fillRect(60, i * 128 + 64, 110, 4)
      ctx.fillRect(854, i * 128 + 64, 110, 4)
    })
  })
}

// Light the actual surface of the pier or cornice. Interpolate across its
// bevels instead of layering a transparent halo over the glass. The warm
// channels are baked per vertex and share the campus twilight transition.
export function wallLighting(material) {
  const compile = material.onBeforeCompile
  const cacheKey = material.customProgramCacheKey()
  material.userData.wallLighting = true
  material.customProgramCacheKey = () => cacheKey + '/wall-lighting'
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer)
    shader.uniforms.night = dusk
    shader.vertexShader =
      'uniform float night; attribute vec2 wash; varying vec2 vWash;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvWash=wash*night;')
    shader.fragmentShader =
      'uniform float night; varying vec2 vWash;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        if(night>0.){
          vec2 flux=vWash*vWash;
          vec3 bounce=vec3(1.53,.689,.194)*flux.x+vec3(1.41,1.13,.735)*flux.y;
          outgoingLight+=bounce*(.72+.28*diffuseColor.rgb);
        }
        #include <opaque_fragment>`,
      )
  }
}

function roofTiles() {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: masonry(13, 10, 3, 0.5, 32),
    roughness: 0.66,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.night = dusk
    shader.fragmentShader =
      'uniform float night;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        'outgoingLight*=1.-.64*night;\n#include <opaque_fragment>',
      )
  }
  return material
}

export function facadeMaterials() {
  function scanned(set, boost) {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: set.albedo,
      normalMap: set.normal,
      roughnessMap: set.arm ?? null,
      roughness: 0.91,
    })
    const brick = set === finishes.brick
    mat.normalScale.setScalar(brick ? 0.41 : set.arm ? 0.57 : 0.49)
    mat.color.setScalar(boost)
    if (set.arm) {
      // The brick scan includes aged patches and the granite is dark. Keep
      // the scan relief and mortar, pull the broad tones toward new masonry.
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.stoneTint = {
          value: brick
            ? new THREE.Vector4(0.113, 0.051, 0.032, 0.58)
            : new THREE.Vector4(0.163, 0.16, 0.15, 0.41),
        }
        shader.fragmentShader =
          'uniform vec4 stoneTint;\n' +
          shader.fragmentShader
            .replace(
              '#include <map_fragment>',
              `
              vec3 mineral=texture2D(map,vMapUv).rgb;
              diffuseColor.rgb*=mix(stoneTint.rgb,min(mineral,stoneTint.rgb*2.3),stoneTint.w);`,
            )
            .replace(
              '#include <roughnessmap_fragment>',
              `#include <roughnessmap_fragment>
              diffuseColor.rgb*=mix(.66,1.,texelRoughness.r);`,
            )
      }
    }
    return mat
  }
  return {
    trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66 }),
    brick: scanned(finishes.brick, 4.12),
    stone: scanned(finishes.stone, 4.45),
    lawn: scanned(finishes.grass, 2.12),
    hedge: new THREE.MeshLambertMaterial({ map: foliage(), vertexColors: true, alphaTest: 0.47 }),
    tiles: roofTiles(),
    glass: glazing(),
    balustrade: new THREE.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.31,
      depthWrite: false,
      roughness: 0.16,
      metalness: 0.42,
      side: THREE.DoubleSide,
    }),
    sign: new THREE.MeshBasicMaterial({ map: signs() }),
  }
}

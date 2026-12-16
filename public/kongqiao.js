import * as T from 'three'
import { dusk } from './daylight.js'
import { arcade, arcadeRoof, vaultHeight } from './arcade-site.js'
import { branchDetail } from './garden-branches.js'

const { PI, sin, cos } = Math
const brass = 0xac7e48,
  oak = 0x98512a,
  bone = 0xede1c7,
  ash = 0x394043
const drop = 2.34,
  lampDepth = 3.12

// The structural pitch also sets the spacing of the pendants. Sample their
// falloff on the real vaults, benches and paving without eleven point lights.
// The upper gallery has its own cool cove with warm pin spots along the glass.
function stationFinish(b, face, deck, pitch) {
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.71, side: T.DoubleSide })
  const origin = new T.Vector4(b.x + face, b.offsetY + deck, b.z, pitch)
  const directDisplay = { value: false }
  mat.onBeforeRender = (renderer) => {
    directDisplay.value = renderer.getRenderTarget() === null
  }
  mat.onBeforeCompile = (s) => {
    s.uniforms.station = { value: origin }
    s.uniforms.directDisplay = directDisplay
    s.uniforms.platform = {
      value: new T.Vector4(
        arcade.midpoint - origin.x,
        arcade.centerZ - origin.z,
        arcade.pitch,
        arcade.face - origin.x,
      ),
    }
    s.uniforms.night = dusk
    s.vertexShader =
      'varying vec3 vStation; uniform vec4 station;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vStation=vec3(station.z-position.z,position.y-station.y,station.x-position.x);`,
      )
    s.fragmentShader =
      'varying vec3 vStation; uniform vec4 station, platform; uniform float night; uniform bool directDisplay;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      {
        float bay=station.w;
        vec3 p=vStation;
        if (p.z<.0) {
          p.x+=platform.y;
          bay=platform.z;
        }
        p.x=mod(p.x+.5*bay,bay)-.5*bay;
        vec3 bounce;
        if(p.y<.0 && p.z<.0) {
          // Two rows of opal bars wash the ceiling along the track.
          float dx=max(.0,abs(p.x)-1.79);
          float across=abs(p.z+platform.x)-${arcade.lampOffset};
          float dh=p.y+${(arcade.deck - arcade.lampY).toFixed(4)};
          float distance2=dx*dx+across*across+dh*dh;
          float source=.57*exp(-.078*distance2)+1.46*exp(-.61*distance2);
          float rim=smoothstep(.04,.98,p.z+platform.w);
          // Daylight enters through the full arcade and scatters from pale
          // plaster. Its fill is strongest at the vault, not at the floor.
          float upper=smoothstep(-5.4,-1.54,p.y);
          float arch=1.-smoothstep(-5.2,2.9,p.z+platform.x);
          vec3 day=vec3(1.,1.018,1.052)*(.78+.86*upper+.47*source+.17*arch);
          vec3 lamps=vec3(1.18,.78,.439)*(.19+source)*(.22+.78*rim);
          bounce=mix(day,lamps,night);
        } else if(p.y < .0) {
          vec3 delta=p-vec3(.0,-${drop},${lampDepth});
          float reach=dot(delta,delta);
          // Reflected light extends beyond the central pool. The outer
          // stone remains dark, even at the crown of the opening.
          float cove=.185+1.12*exp(-.064*reach)+1.22*exp(-.36*reach);
          float lip=smoothstep(-.08,1.14,p.z);
          float lower=.69+.31*smoothstep(-6.95,-5.52,p.y);
          float grain=.982+.018*cos(12.*p.y+2.7*p.x);
          vec3 day=vec3(1.,1.007,1.027)*(.96+.43*cove+.22*(1.-lip));
          vec3 lamps=vec3(2.73,.944,.467)*cove*lip;
          bounce=mix(day,lamps,night)*lower*grain;
        } else {
          p.z+=platform.w;
          float centre=exp(-.085*p.x*p.x-.31*(p.y-3.42)*(p.y-3.42));
          float spot=mod(p.x+bay*.125,bay*.25)-bay*.125;
          float pool=exp(-1.13*spot*spot-.44*(p.z-1.23)*(p.z-1.23));
          bounce=(vec3(.4,.554,.611)*(.38+centre*1.16)
            +vec3(1.,.65,.34)*pool*(.36+.64*smoothstep(2.,4.68,p.y)))*mix(.17,.86,night);
          // The concealed slots wash the rear wall, behind the plants.
          float rear=smoothstep(4.12,4.8,p.z)*exp(-.173*p.x*p.x-.721*(p.y-2.97)*(p.y-2.97));
          outgoingLight+=vec3(.357,.339,.273)*rear*mix(.127,1.,night);
        }
        outgoingLight+=diffuseColor.rgb*bounce;
        // Low quality bypasses the campus HDR pass. Preserve the contrast
        // between plaster and ribs before writing to the display buffer.
        if(directDisplay) {
          float peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
          float excess=max(.0,peak-.52);
          if(excess>.0) outgoingLight*=(.52+excess/(1.+2.37*excess))/peak;
        }
      }
      #include <opaque_fragment>`,
      )
  }
  mat.customProgramCacheKey = () => 'kongqiao-vault'
  return mat
}

// An opal diffuser remains white through the tinted train windows. Keep
// its HDR output independent of the warmer architectural trim at night.
function stripLight() {
  const mat = new T.MeshBasicMaterial()
  mat.onBeforeCompile = (s) => {
    s.uniforms.night = dusk
    s.fragmentShader =
      'uniform float night;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        outgoingLight=mix(vec3(6.3,6.5,6.6),vec3(2.85,2.21,1.57),night);
        #include <opaque_fragment>`,
      )
  }
  mat.customProgramCacheKey = () => 'kongqiao-opal'
  return mat
}

// One sheet covers the modelled room. Reduce its reflection head-on to
// keep the potted trees and the rear colonnade visible from the water.
function galleryGlass() {
  const glass = new T.MeshStandardMaterial({
    color: 0x779da2,
    roughness: 0.17,
    metalness: 0.25,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  })
  glass.onBeforeCompile = (s) => {
    s.uniforms.night = dusk
    s.fragmentShader =
      'uniform float night;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      float grazing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
      diffuseColor.a=mix(.235,.105,night)+.49*grazing*grazing;
      #include <opaque_fragment>`,
      )
  }
  glass.customProgramCacheKey = () => 'kongqiao-glass'
  return glass
}

// Paint once when the board is first displayed. Constructing the geometry
// remains independent of a DOM, including in the map and camera checks.
function nameplate() {
  const map = new T.Texture()
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  const mat = new T.MeshBasicMaterial({ map })
  mat.onBeforeRender = () => {
    if (map.image) return
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 352
    const c = canvas.getContext('2d')
    c.fillStyle = '#253532'
    c.fillRect(0, 0, 1024, 352)
    c.strokeStyle = '#bb995e'
    c.lineWidth = 4
    c.strokeRect(14, 14, 996, 324)
    c.textAlign = 'center'
    c.fillStyle = '#ffeec6'
    c.font = '600 164px "PingFang SC","Microsoft YaHei",sans-serif'
    c.fillText('孔 桥 站', 512, 202)
    c.font = '600 62px Arial,sans-serif'
    c.fillText('KONGQIAO', 512, 292)
    c.fillRect(114, 266, 177, 4)
    c.fillRect(733, 266, 177, 4)
    map.image = canvas
    map.needsUpdate = true
  }
  return mat
}

// Use the garden's fine leaf and twig levels up close. At lake distance
// a clipped but irregular outline survives downsampling through the glass.
function foliage() {
  const size = 128
  const data = new Uint8Array(size * size * 4)
  let seed = 1829
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < 748; i++) {
    const a = i * 2.4,
      reach = Math.sqrt(rand()) * (49 + 4 * sin(5 * a) + 2 * cos(8 * a))
    const x = 64 + reach * cos(a),
      y = 64 + reach * sin(a)
    const w = 2.5 + rand() * 4.5,
      h = w * (0.45 + 0.38 * rand())
    const tone = 86 + y * 0.8 + 68 * rand()
    for (let v = Math.floor(y - h); v <= y + h; v++)
      for (let u = Math.floor(x - w); u <= x + w; u++) {
        if (((u - x) / w) ** 2 + ((v - y) / h) ** 2 > 1) continue
        const k = 4 * (v * size + u)
        data[k] = tone * 0.87
        data[k + 1] = tone
        data[k + 2] = tone * 0.77
        data[k + 3] = 255
      }
  }
  const map = new T.DataTexture(data, size, size)
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  branchDetail(map, 'bough')
  const mat = new T.MeshLambertMaterial({
    map,
    vertexColors: true,
    side: T.DoubleSide,
    alphaTest: 0.34,
    alphaToCoverage: true,
  })
  mat.onBeforeCompile = (s) => {
    s.uniforms.night = dusk
    s.fragmentShader =
      'uniform float night;\n' +
      s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      outgoingLight+=diffuseColor.rgb*mix(vec3(.79,.92,.7),vec3(.49,.67,.47),night);
      #include <opaque_fragment>`,
      )
  }
  mat.customProgramCacheKey = () => 'kongqiao-foliage'
  return mat
}

export function stationMaterials(b, face, deck, pitch) {
  return {
    hall: stationFinish(b, face, deck, pitch),
    galleryGlass: galleryGlass(),
    sign: nameplate(),
    opal: stripLight(),
    topiary: foliage(),
  }
}

function lathe(b, x, y, z, profile, steps = 12) {
  const point = (r, h, j) => [x + r * cos((j * 2 * PI) / steps), y + h, z + r * sin((j * 2 * PI) / steps)]
  for (let i = 1; i < profile.length; i++) {
    const [a, h] = profile[i - 1],
      [r, k, color, material = 'hall'] = profile[i]
    for (let j = 0; j < steps; j++) {
      const p = point(r, k, j + 1)
      b.quad(material, color, point(a, h, j), point(r, k, j), p, point(a, h, j + 1))
    }
  }
}

function pendant(b, x, deck, z, crown) {
  const y = deck - drop,
    rod = crown - y
  b.box(x, y + (rod + 0.16) / 2, z, 0.058, rod - 0.09, 0.058, brass, 'hall')
  lathe(b, x, y, z, [
    [0.37, -0.156],
    [0.48, -0.139, brass],
    [0.49, -0.109, 0xe1b77c],
    [0.538, 0.103, 0xffeac7, 'light'],
    [0.56, 0.122, brass],
    [0.56, 0.181, 0xd2a467],
    [0.102, 0.23, brass],
  ])
  b.box(x, y - 0.119, z, 0.67, 0.038, 0.67, 0xffe4b4, 'light')
  for (let i = 0; i < 8; i++) {
    const a = (PI * i) / 4
    b.box(x + 0.499 * cos(a), y - 0.025, z + 0.499 * sin(a), 0.026, 0.217, 0.026, brass, 'hall')
  }
  b.panel(x, y, z + 0.59, 2.64, 1.86, 0xfcc08a, 'spill', [-1, -1, 1, 1])
}

function stationSign(b, x, z) {
  b.box(x, 3.51, z, 4.65, 1.612, 0.156, brass, 'hall')
  b.panel(x, 3.51, z + 0.09, 4.57, 1.55, 0xffffff, 'sign')
  for (const sign of [-1, 1]) {
    b.box(x + sign * 2.116, 1.46, z, 0.083, 2.7, 0.096, brass, 'hall')
    b.box(x + sign * 2.116, 0.234, z, 0.23, 0.23, 0.24, ash, 'hall')
  }
}

function bench(b, x, z) {
  for (const sign of [-1, 1]) {
    b.box(x + sign * 1.84, 0.392, z, 0.116, 0.55, 0.51, ash, 'hall')
    b.box(x + sign * 1.84, 0.932, z - 0.262, 0.116, 0.674, 0.088, brass, 'hall')
  }
  for (let j = 0; j < 4; j++) {
    b.box(x, 0.697, z - 0.232 + j * 0.154, 4.78, 0.087, 0.131, oak, 'hall')
    b.box(x, 0.828 + j * 0.164, z - 0.209, 4.78, 0.14, 0.084, j % 2 ? oak : 0xbb6631, 'hall')
  }
}

// Fanlight ribs meet at the transom, with clear dark panels beneath.
function fanlight(b, x, z) {
  const y = 2.42,
    radius = 2.38
  const point = (a, r, offset) => [x + cos(a) * r, y + sin(a) * r, z + offset]
  for (let i = 0; i < 16; i++) {
    const a = (i * PI) / 16,
      c = ((i + 1) * PI) / 16
    for (const r of [radius * 0.534, radius]) {
      b.quad(
        'hall',
        brass,
        point(a, r, 0.061),
        point(a, r + 0.079, 0.061),
        point(c, r + 0.079, 0.061),
        point(c, r, 0.061),
      )
    }
    if (i % 2 === 1 || !i) continue
    b.quad(
      'hall',
      brass,
      point(a, 0.074, 0.099),
      point(a - 0.012, radius, 0.099),
      point(a + 0.012, radius, 0.099),
      point(a + 0.027, 0.074, 0.099),
    )
  }
  b.panel(x, (y + 0.14) / 2, z, radius * 2, y - 0.14, 0x1e3136, 'hall')
  for (let j = -2; j <= 2; j++)
    b.post(x + (j * radius) / 2, (y + 0.14) / 2, z + 0.012, 0.074, y - 0.14, 0.13, brass, 'hall')
  b.trim(x, y, z, 2 * radius + 0.17, 0.108, 0.161, brass, 'hall')
}

export function waitingBay(b, x, slot, face, deck, back, pitch, crown) {
  const wall = back + 0.067
  b.panel(x, (deck - 0.15) / 2, wall, pitch, deck - 0.15, 0xfff5e8, 'hall')
  b.trim(x, 0.291, wall, pitch, 0.334, 0.099, 0x967b5e, 'hall')
  b.trim(x, 1.957, wall, pitch, 0.116, 0.094, bone, 'hall')
  for (const s of [-1, 1])
    b.post(x + s * pitch * 0.355, 2.863, wall + 0.013, 0.047, 4.943, 0.039, brass, 'hall')
  pendant(b, x, deck, face - lampDepth, crown)
  if (slot === 0 || slot === -4) stationSign(b, x, wall + 0.74)
  else if (slot === -1 || slot === 3 || slot === -5) bench(b, x, wall + 0.51)
  else fanlight(b, x, wall + 0.114)
}

// Tapered forks and overlapping leaf sprays form distinct clipped pads.
// All leaves share one cutout material and one static mesh for the station.
function twig(b, start, end, radius) {
  const tangent = new T.Vector3(...end).sub(new T.Vector3(...start)).normalize()
  const normal = new T.Vector3(1, 0, 0).cross(tangent).normalize()
  const across = tangent.clone().cross(normal)
  const point = (p, r, i) => {
    const a = (i * PI) / 2
    return new T.Vector3(...p)
      .addScaledVector(normal, r * cos(a))
      .addScaledVector(across, r * sin(a))
      .toArray()
  }
  for (let i = 0; i < 4; i++) {
    b.quad(
      'hall',
      i % 2 ? 0x61492c : 0x4b3527,
      point(start, radius, i),
      point(start, radius, i + 1),
      point(end, radius * 0.66, i + 1),
      point(end, radius * 0.66, i),
    )
  }
}

function leafPad(b, [x, y, z], width, height, phase) {
  const greens = [0x82a249, 0x668b38, 0x62853e, 0x779943]
  // Tilt the sprays independently to keep the silhouette full from
  // below the gallery and through the side windows.
  for (let i = 0; i < 4; i++) {
    const a = phase + (i * PI) / 4,
      c = cos(a),
      s = sin(a)
    const reach = width * (0.96 + 0.084 * sin(a * 3))
    const tilt = i === 3 ? 0.37 : 0.25 * sin(phase + i * 1.62)
    const point = (u, v) => [
      x + u * reach * c - v * tilt * s,
      y + v * height * (i === 3 ? 0.44 : 1) + u * 0.097 * sin(a * 1.3),
      z + u * reach * s + v * tilt * c,
    ]
    const tint = i === 0 ? 0x425e2e : greens[(phase + i) % 4]
    b.quad('topiary', tint, point(-1, -1), point(1, -1), point(1, 1), point(-1, 1))
  }
}

function topiary(b, x, y, z, seed) {
  b.box(x, y + 0.265, z, 3.09, 0.53, 0.997, 0xc6a776, 'hall')
  b.box(x, y + 0.546, z, 3.18, 0.113, 1.073, bone, 'hall')
  b.box(x, y + 0.612, z, 2.972, 0.047, 0.874, 0x4b3f31, 'hall')
  const trees = [2, 1, 2, 3, 2][seed % 5]
  for (let j = 0; j < trees; j++) {
    const k = 3 * seed + j + 1
    const u = x + (j - (trees - 1) / 2) * (trees === 2 ? 1.37 : 0.935)
    const tall = trees === 1 || j === seed % trees
    const h = (tall ? 2.06 : 1.42) + 0.29 * sin(2.473 * k)
    const spread = trees === 1 ? 1.15 : trees === 2 ? 0.8 : 0.625
    const lean = spread * 0.45 * cos(1.94 * k)
    const spine = (t) => [
      u + lean * t + 0.117 * sin(t * 5.82 + k),
      y + 0.589 + h * t,
      z + 0.147 * cos(4.15 * t + k),
    ]
    for (let i = 0; i < 4; i++) twig(b, spine(i / 4), spine((i + 1) / 4), 0.085 - 0.012 * i)
    for (let i = 0; i < 6; i++) {
      const angle = k * 1.51 + i * 2.4,
        t = 0.24 + i * 0.107
      const base = spine(t)
      const length = spread * (0.527 + 0.094 * cos(k + i * 2.038))
      const end = [
        base[0] + length * cos(angle),
        base[1] + 0.23 + 0.071 * sin(k + i),
        base[2] + length * 0.69 * sin(angle),
      ]
      twig(b, base, end, 0.038)
      leafPad(b, end, spread * (0.594 + 0.108 * cos(angle)), 0.291 + 0.071 * sin(angle), 7 * k + i)
    }
    leafPad(b, spine(1), spread * 0.759, 0.438 + 0.061 * sin(k), 7 * k + 6)
  }
}

// The train runs along local X, below a shallow longitudinal barrel.
// Rib stations line up with the transverse arches opening onto the lake.
export function railVault(b) {
  const { inside, core, pitch, deck, bays, midpoint, lampOffset, lampY, segments } = arcade
  const half = arcadeRoof.d / 2 - 0.264
  const profile = Array.from({ length: segments + 1 }, (_, i) => {
    const x = core + ((inside - core) * i) / segments
    return [vaultHeight(x), x - b.x]
  })
  for (let i = 0; i < segments; i++) {
    const [a, u] = profile[i],
      [c, v] = profile[i + 1]
    b.quad('hall', 0xfffbf3, [-half, a, u], [half, a, u], [half, c, v], [-half, c, v])
    for (const sign of [-1, 1]) {
      const x = sign * half
      b.quad('stone', bone, [x, a, u], [x, c, v], [x, deck - 0.13, v], [x, deck - 0.13, u])
    }
    for (let j = 0; j <= bays; j++) {
      const x = (j - bays / 2) * pitch,
        edge = 0.144
      b.quad(
        'hall',
        0xf4ebdb,
        [x - edge, a - 0.154, u],
        [x + edge, a - 0.154, u],
        [x + edge, c - 0.154, v],
        [x - edge, c - 0.154, v],
      )
      for (const sign of [-1, 1]) {
        const h = x + sign * edge
        b.quad('hall', 0xe2d8c7, [h, a, u], [h, c, v], [h, c - 0.154, v], [h, a - 0.154, u])
      }
    }
  }
  for (const sign of [-1, 1]) {
    const line = midpoint + sign * lampOffset,
      v = line - b.x
    const upper = vaultHeight(line)
    for (let i = 0; i < bays; i++) {
      const x = (i + 0.5 - bays / 2) * pitch
      for (const s of [-1, 1]) {
        b.box(
          x + 1.37 * s,
          (upper + lampY + 0.11) / 2,
          v,
          0.042,
          upper - lampY - 0.083,
          0.053,
          0x77766c,
          'hall',
        )
      }
      b.box(x, lampY + 0.116, v, 3.71, 0.112, 0.282, 0x7d7f7b, 'hall')
      b.box(x, lampY + 0.041, v, 3.63, 0.082, 0.21, 0xffffff, 'opal')
      b.box(x, lampY + 0.023, v, 3.59, 0.036, 0.217, 0xffffff, 'opal')
      b.quad(
        'spill',
        0xb38455,
        [x - 3.59, 0.023, v - 2.86],
        [x + 3.59, 0.023, v - 2.86],
        [x + 3.59, 0.023, v + 2.86],
        [x - 3.59, 0.023, v + 2.86],
        [-1, -1, 1, 1],
      )
    }
  }
}

export const galleryDepth = 4.68

export function glazedGallery(b, span, z, low, high, pitch) {
  const rear = z - galleryDepth,
    middle = (low + high) / 2,
    rise = high - low,
    inside = span - 0.12
  b.panel(0, middle, z, span, rise, 0xffffff, 'galleryGlass')
  b.panel(0, middle, rear, span, rise, 0x589499, 'hall')
  b.box(0, low + 0.041, z - galleryDepth / 2, inside, 0.115, galleryDepth, 0x978268, 'hall')
  b.box(0, high - 0.099, z - galleryDepth / 2, inside, 0.207, galleryDepth, bone, 'hall')
  b.trim(0, high - 0.49, rear + 0.057, inside, 0.078, 0.318, 0xfbe7bb, 'light')
  b.trim(0, high - 0.356, rear + 0.067, inside, 0.2, 0.468, bone, 'hall')
  const bays = 2 * Math.floor((span / pitch - 1) / 2) + 1
  for (let i = 0; i < bays; i++) {
    const x = (i - (bays - 1) / 2) * pitch
    for (const sign of [-1, 1])
      b.post(x + (sign * pitch) / 6, middle, rear + 0.029, 0.076, rise - 0.134, 0.073, brass, 'hall')
    for (let j = 0; j < 4; j++)
      b.box(x + pitch * ((j + 0.5) / 4 - 0.5), high - 0.265, z - 1.37, 0.141, 0.135, 0.16, 0xfff3d8, 'light')
    topiary(b, x + 1.12 * sin(i * 1.717), low + 0.094, z - 2.88, i)
  }
  for (let i = 0; i <= bays; i++) {
    const x = (i - bays / 2) * pitch
    b.post(x, middle, rear + 0.025, 0.476, rise - 0.127, 0.427, bone, 'hall')
    lathe(
      b,
      x,
      low,
      z - 1.59,
      [
        [0.549, 0.07],
        [0.549, 0.274, bone],
        [0.402, 0.402, 0xc4b291],
        [0.402, rise - 0.845, bone],
        [0.866, rise - 0.328, bone],
        [0.866, rise - 0.186, 0xc4b291],
      ],
      10,
    )
  }
  for (let i = 0; i <= bays * 3; i++) {
    const x = (i / 3 - bays / 2) * pitch
    b.post(x, middle, z + 0.006, 0.062, rise, 0.076, ash)
  }
}

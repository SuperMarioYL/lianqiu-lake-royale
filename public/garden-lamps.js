import * as T from 'three'
import { dusk } from './daylight.js'
import { Batch } from './garden-batch.js'

const up = new T.Vector3(0, 1, 0)
const black = 0x222a2b
const bronze = 0xa58a55
const v = (x, y, z) => new T.Vector3(x, y, z)

function lathe(profile, sides = 12) {
  return new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    sides,
  )
}

// Depth-test the corona at the diffuser. The pavement shader supplies the
// ground illumination, keeping the number of scene lights constant.
function corona() {
  return new T.ShaderMaterial({
    uniforms: { night: dusk },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 st;
      varying float power;
      void main() {
        st = uv * 2. - 1.;
        vec4 p = modelViewMatrix * instanceMatrix[3];
        power = 1. - smoothstep(104., 172., -p.z);
        p.xy += position.xy * 2.24;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform float night;
      varying vec2 st;
      varying float power;
      void main() {
        float r2 = dot(st, st);
        float glow = .68 * exp(-r2 * 12.) + .13 * pow(max(0., 1. - r2), 3.);
        gl_FragColor = vec4(1., .52, .175, night * power * glow);
        #include <colorspace_fragment>
      }`,
  })
}

export function streetLamps() {
  const metal = new T.MeshStandardMaterial({ metalness: 0.51, roughness: 0.36, side: T.DoubleSide })
  const glass = new T.MeshStandardMaterial({ roughness: 0.38, emissive: 0xffcc83, emissiveIntensity: 0 })
  const shaft = new Batch(
    lathe(
      [
        [0.157, -0.06],
        [0.157, 0.065],
        [0.117, 0.106],
        [0.092, 0.48],
        [0.067, 0.55],
        [0.049, 3.32],
        [0.064, 3.37],
        [0.047, 3.55],
        [0, 3.61],
      ],
      9,
    ),
    metal,
    'lampPost',
    { reach: 202, casts: true },
  )
  const curve = new T.CatmullRomCurve3([
    v(0, 3.3, 0),
    v(0.054, 3.64, 0),
    v(0.24, 3.88, 0),
    v(0.53, 3.965, 0),
    v(0.81, 3.91, 0),
    v(0.995, 3.72, 0),
    v(1.03, 3.5, 0),
  ])
  const neck = new Batch(new T.TubeGeometry(curve, 11, 0.034, 6), metal, 'gooseneck', {
    reach: 202,
    casts: true,
  })
  const shade = new Batch(
    lathe([
      [0.407, 0],
      [0.412, 0.033],
      [0.372, 0.069],
      [0.164, 0.126],
      [0.091, 0.169],
      [0.075, 0.226],
      [0.045, 0.253],
      [0, 0.253],
    ]),
    metal,
    'shade',
    { reach: 202, casts: true },
  )
  const lens = new Batch(
    lathe(
      [
        [0, -0.116],
        [0.18, -0.104],
        [0.321, -0.057],
        [0.383, 0.009],
      ],
      16,
    ),
    glass,
    'opal',
    { reach: 202 },
  )
  const trim = new Batch(new T.CylinderGeometry(1, 1, 1, 16, 1, true), metal, 'lampTrim', { reach: 74 })
  const halo = corona()
  const halos = new Batch(new T.PlaneGeometry(), halo, 'lampGlow', { reach: 172 })
  return {
    add({ x, z, h, base: y0, angle = 0 }) {
      const scale = h / 4
      const base = v(x, y0, z),
        size = v(1, scale, 1)
      shaft.add(base, size, black)
      for (const [y, r, height] of [
        [0.088, 0.143, 0.025],
        [0.459, 0.104, 0.046],
        [0.541, 0.077, 0.021],
        [3.38, 0.072, 0.041],
      ]) {
        trim.add(v(x, y0 + y * scale, z), v(r, height, r), bronze)
      }
      for (const side of [-1, 1]) {
        const yaw = -angle + (side < 0 ? Math.PI : 0)
        const rotation = new T.Quaternion().setFromAxisAngle(up, yaw)
        neck.add(base, size, black, rotation)
        const p = v(x + 1.03 * Math.cos(yaw), y0 + 3.275 * scale, z - 1.03 * Math.sin(yaw))
        const group = { anchor: base }
        shade.add(p, size, black, rotation, group)
        lens.add(p, size, 0xf0ebda, rotation, group)
        trim.add(v(p.x, p.y + 0.044, p.z), v(0.404, 0.016, 0.404), bronze, rotation, group)
        halos.add(v(p.x, p.y - 0.094, p.z), size, 0xffffff, rotation, group)
      }
    },
    mount(scene) {
      const details = [shaft, neck, shade, lens, trim].map((b) => b.mount(scene)).filter(Boolean)
      const glow = halos.mount(scene)
      return (p) => {
        for (const show of details) show(p)
        glass.emissiveIntensity = dusk.value * 4.4
        halo.visible = dusk.value > 0.01
        if (glow && halo.visible) glow(p)
      }
    },
  }
}

import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { terrainAt } from './terrain.js'
import { signs } from './world.js'

export function buildPromenade(scene) {
  const parts = []
  const piece = (g, color, x, y, z) => {
    const c = new T.Color(color),
      v = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < v.length; i += 3) c.toArray(v, i)
    g.setAttribute('color', new T.BufferAttribute(v, 3))
    g.translate(x, y + terrainAt(x, z), z)
    parts.push(g)
  }
  for (const [x, z, letter, ang] of signs) {
    const img = document.createElement('canvas')
    img.width = 512
    img.height = 570
    const c = img.getContext('2d')
    c.fillStyle = '#142c36'
    c.fillRect(0, 0, 512, 570)
    c.lineWidth = 13
    c.strokeStyle = '#ccaf80'
    c.strokeRect(8, 8, 496, 554)
    c.lineWidth = 3
    c.strokeRect(20, 20, 472, 530)
    c.fillStyle = '#f6f8fc'
    c.textAlign = 'center'
    c.font = '400 302px Arial'
    c.fillText(letter, 256, 323)
    c.fillStyle = '#ddc292'
    c.fillRect(0, 364, 512, 6)
    c.font = '600 44px "PingFang SC",sans-serif'
    c.fillText('练 秋 湖 研 发 中 心', 256, 442)
    c.font = '500 22px Arial'
    c.fillText('LIANQIU LAKE   /   R&D CENTER', 256, 501)
    const tex = new T.CanvasTexture(img)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 8
    const sign = new T.Mesh(
      new T.BoxGeometry(1.54, 1.72, 0.14),
      new T.MeshStandardMaterial({ map: tex, roughness: 0.54 }),
    )
    sign.position.set(x, 2.88 + terrainAt(x, z), z)
    sign.rotation.y = ang
    sign.castShadow = sign.receiveShadow = true
    scene.add(sign)
    const ring = (y, r, h, color) => piece(new T.CylinderGeometry(r, r * 1.1, h, 16), color, x, y, z)
    ring(1.23, 0.082, 2.46, 0x19383a)
    ring(0.26, 0.155, 0.52, 0x172e37)
    ring(0.55, 0.14, 0.08, 0xb59c68)
    ring(1.94, 0.14, 0.12, 0xbb9960)
    ring(3.77, 0.11, 0.16, 0xb59c68)
    for (let j = 0; j < 3; j++)
      piece(new T.BoxGeometry(1.55 - j * 0.15, 0.059, 0.21).rotateY(ang), 0xbda272, x, 3.76 + j * 0.06, z)
  }
  const detail = new T.Mesh(
    mergeGeometries(parts),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.32 }),
  )
  detail.castShadow = detail.receiveShadow = true
  scene.add(detail)
}

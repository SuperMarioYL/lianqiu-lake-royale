import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'

export const finishes = {}
export async function loadSurfaces(own, signal) {
  const loaded = {}
  const loader = new T.TextureLoader()
  const rows = [
    ['brick', 'brick_wall_001', ['Diffuse', 'nor_gl', 'arm']],
    ['stone', 'granite_tile_03', ['Diffuse', 'nor_gl', 'arm']],
    ['paving', 'concrete_pavement_02', ['Diffuse', 'nor_gl', 'arm']],
    ['grass', 'grass_ground', ['Diffuse', 'nor_gl']],
    ['asphalt', 'asphalt_02', ['Diffuse', 'nor_gl']],
    ['bark', 'bark_willow', ['Diffuse', 'nor_gl']],
  ]
  const jobs = rows.map(async ([key, name, channels]) => {
    const [albedo, normal, arm] = await Promise.all(
      channels.map(async (channel) => {
        const tex = own(await loader.loadAsync('materials/' + name + '_' + channel + '.webp'))
        signal.throwIfAborted()
        tex.wrapS = tex.wrapT = T.RepeatWrapping
        tex.anisotropy = 4
        tex.colorSpace = channel === 'Diffuse' ? T.SRGBColorSpace : T.NoColorSpace
        return tex
      }),
    )
    loaded[key] = { albedo, normal, arm }
  })
  // Keep the measured sun in the visible panorama but bound the irradiance
  // passed into the environment probe. Direct light already casts the shadows.
  const hdr = new HDRLoader()
  for (const name of ['sky', 'evening']) {
    jobs.push(
      hdr.loadAsync('materials/' + name + '.hdr').then((map) => {
        own(map)
        signal.throwIfAborted()
        const values = map.image.data,
          max = T.DataUtils.toHalfFloat(22)
        // RGBE data is non-negative, so the bit patterns have the same order
        // as the radiance. Avoid expanding both panoramas into temporary RGBA32F.
        for (let i = 0; i < values.length; i++) if (values[i] > max) values[i] = max
        map.mapping = T.EquirectangularReflectionMapping
        map.wrapS = T.RepeatWrapping
        map.needsUpdate = true
        loaded[name] = map
      }),
    )
  }
  // TextureLoader does not accept AbortSignal. Let the scene slot move on
  // immediately. The old owner will dispose any remaining late textures.
  let abort
  const cancelled = new Promise((_, reject) => {
    abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
  })
  try {
    await Promise.race([Promise.all(jobs), cancelled])
    signal.throwIfAborted()
  } finally {
    signal.removeEventListener('abort', abort)
  }
  return loaded
}

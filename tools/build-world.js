import { mkdir, rename, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { buildings, obstacles } from '../public/world.js'
import { streetsMap, contactMap } from '../public/paving.js'
import { pavingHeader, pavingURL } from '../public/paving-pack.js'

const { routes, lanes } = streetsMap(obstacles)
const contact = contactMap(buildings, obstacles)
const data = Buffer.concat([pavingHeader(), routes.image.data, lanes.image.data, contact.image.data])
const compressed = gzipSync(data)
const target = new URL('../public' + pavingURL, import.meta.url)
const temporary = new URL(target.href + '.' + process.pid)
await mkdir(new URL('.', target), { recursive: true })
await writeFile(temporary, compressed)
await rename(temporary, target)
console.log('Paving atlas:', data.length, 'bytes,', compressed.length, 'bytes compressed')

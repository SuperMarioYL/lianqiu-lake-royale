import { fields, levels } from './terrain-field.js'

self.postMessage({ fields, levels }, [levels.buffer, ...fields.map((field) => field.y.buffer)])

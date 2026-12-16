// Local metres in the game. The available ground extends from the stepped
// courtyard wing to the gallery, both of which also appear in the A photo.
export const oval = { x: -144.8, z: -678.2, rx: 27.8, rz: 33.8, islandX: 10.05, islandZ: 19.6 }
export const court = { x: -205, z: -780, half: 45.5, top: -7.7, bottom: 62.7, lawn: 40, length: 41 }

// Clear trees only within the planted interiors, after seeded placement.
// Low volunteer grass also has to stay out of the surrounding paving.
export function inParterre(x, z, includePaving = false) {
  if (x < -213 || x > -116 || z < -826 || z > -644) return false
  const u = Math.abs(z - court.z),
    v = x - court.x
  if (includePaving && u < court.half && v >= court.top && v <= court.bottom) return true
  const inset = includePaving ? 0 : 1.6
  if (v >= inset && v <= court.length - inset && u < court.lawn - inset) return true
  return ((x - oval.x) / (oval.rx - inset)) ** 2 + ((z - oval.z) / (oval.rz - inset)) ** 2 < 1
}

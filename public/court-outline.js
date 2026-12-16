// D6, diagram path 29. Local arcs fitted to the public visitor guide.
// Each row is [centre X, centre Z, radius, start angle, end angle]. Tangents
// join consecutive bends, so the two open ends never close across the yard.
// Angles increase from +X towards +Z. Increasing arcs turn into the court.
const bends = [
  [92.414, 140.053, 50.625, 270, 135],
  [83.552, 194.348, 5.968, 135, 45],
  [122.843, 155.057, 5.968, 45, -45],
  [113.382, 145.596, 5.968, -45, -135],
  [83.552, 158.549, 5.968, 45, 135],
  [90.964, 138.606, 25.313, 135, 270],
  [110.912, 119.261, 5.968, 270, 315],
  [143.213, 134.685, 5.968, 135, 45],
  [152.673, 125.226, 5.968, 45, -45],
  [122.845, 95.396, 5.968, -45, -90],
]
const left = 92.414 - 50.625,
  right = 152.673 + 5.968
const back = 140.053 - 50.625,
  front = 194.348 + 5.968
export const courtWidth = right - left,
  courtDepth = front - back

function line(a, b) {
  const x = b[0] - a[0],
    z = b[2] - a[2]
  const length = Math.hypot(x, z)
  return {
    length,
    at: (s, y, o = 0) => [a[0] + (x * s - z * o) / length, y, a[2] + (z * s + x * o) / length],
  }
}

function arc([x, z, r, start, end], inset) {
  const rad = Math.PI / 180
  const sign = Math.sign(start - end)
  const radius = r - sign * inset
  return {
    length: Math.abs(start - end) * rad * radius,
    radius,
    at(s, y, o = 0) {
      const a = start * rad - (sign * s) / radius,
        d = radius + sign * o
      return [x - (left + right) / 2 + d * Math.cos(a), y, z - (back + front) / 2 + d * Math.sin(a)]
    },
  }
}

// The pale wing stays vertical. The terrace setbacks follow both the lake
// side and the inside of the U. Include the two short exposed return walls.
export function courtWalls(setback = 0) {
  const base = bends.map((b) => arc(b, 0))
  const faces = []
  function join(face, wing) {
    const prior = faces.at(-1)
    if (setback && prior && prior.wing !== wing) {
      faces.push({ ...line(prior.at(prior.length, 0), face.at(0, 0)), reveal: true })
    }
    faces.push({ ...face, wing })
  }
  bends.forEach((bend, i) => {
    const wing = i >= 1 && i <= 3
    const depth = wing ? 0 : setback
    join(arc(bend, depth), wing)
    const a = base[i],
      b = base[(i + 1) % bends.length]
    const tangent = line(a.at(a.length, 0, -depth), b.at(0, 0, -depth))
    if (i === 0) {
      // The contrasting bays begin on the last straight portion before
      // the corner, not at the silhouette of the rounded end.
      const lastRed = tangent.length - 10.5
      join(line(tangent.at(0, 0), tangent.at(lastRed, 0)), false)
      join(line(tangent.at(lastRed, 0, depth), b.at(0, 0)), true)
    } else join(tangent, wing)
  })
  return faces
}

// The same sampled profile drives the roof triangles, the site model,
// the overhead map and authoritative ground collision.
export function courtOutline(faces = courtWalls()) {
  const ring = []
  for (const face of faces) {
    const count = face.radius ? Math.ceil(face.length / 1.2) : 1
    for (let j = 0; j < count; j++) {
      const [x, , z] = face.at((face.length * j) / count, 0)
      ring.push([x, z])
    }
  }
  // A partial roof (the pale wing only) has one open side.
  const end = faces.at(-1)
  const [x, , z] = end.at(end.length, 0)
  if (Math.hypot(x - ring[0][0], z - ring[0][1]) > 0.0001) ring.push([x, z])
  return ring
}

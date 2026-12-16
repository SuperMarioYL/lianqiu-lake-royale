// Absolute game-space poses. Lock the sensor to the source frame's aspect
// ratio. Aerial frames use north-up as their initial image orientation.
export function alignCamera(camera, shot) {
  const [x, y, z, a, b, c, fov] = shot.pose
  camera.up.fromArray(shot.up ?? [0, 1, 0])
  camera.position.set(x, y, z)
  camera.lookAt(a, b, c)
  camera.rotateZ(shot.roll || 0)
  camera.fov = fov
  camera.aspect = shot.size[0] / shot.size[1]
  camera.near = shot.up || y > 94 ? 1.5 : 0.12
  camera.far = shot.far || Math.max(1600, Math.hypot(x - a, y - b, z - c) + 550)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
}

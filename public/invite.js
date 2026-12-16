export function inviteLink(origin, code) {
  const base = new URL(origin)
  // No session details, debug switches or previous waypoints from the
  // host's address bar belong in an invitation.
  return base.origin + (code ? '/#squad=' + code : '')
}

export async function qrImage(value) {
  const { qrcode } = await import('qrcode-generator')
  const image = qrcode(0, 'M')
  image.addData(value, 'Byte')
  image.make()
  return image.createDataURL(6, 24)
}

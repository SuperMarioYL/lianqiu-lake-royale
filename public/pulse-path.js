// The light front eases out over its short lifetime. Server and renderer
// sample the same animation, including the end of the range.
export const PULSE_LIFE = 0.46
export const PULSE_RANGE = 220
const unit = (n) => Math.min(1, Math.max(0, n))
export function pulseReach(age) {
  return PULSE_RANGE * (1 - (1 - unit(age / PULSE_LIFE)) ** 1.5)
}
export function pulseDuration(distance) {
  return PULSE_LIFE * (1 - (1 - unit(distance / PULSE_RANGE)) ** (2 / 3))
}

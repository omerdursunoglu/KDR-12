export function trailRate(speed: number, flow: number) {
  return Math.min(3, Math.max(0.45, ((speed / 2.8) * flow) / 100));
}
export function setting(value: unknown, min: number, max: number) {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}
export function preference(key: string, min: number, max: number, fallback: number) {
  try {
    const val = Number(localStorage.getItem('kdr12.' + key) ?? fallback);
    return setting(val, min, max) ? val : fallback;
  } catch {
    return fallback;
  }
}

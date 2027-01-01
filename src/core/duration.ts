/** Display a whole-second duration as m:ss, rounding to the nearest second. */
export function formatDurationClock(seconds: number): string {
  const wholeSeconds = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  return `${String(Math.floor(wholeSeconds / 60)).padStart(2, '0')}:${String(wholeSeconds % 60).padStart(2, '0')}`;
}

export function isPastDeadline(usefulUntil: Date, nowMs: number): boolean {
  return nowMs >= usefulUntil.getTime();
}

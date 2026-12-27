export function isID(value: unknown): boolean {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]+$/u.test(value);
}

export function isHash(value: string): boolean {
  return typeof value === 'string' && /^[0-9a-f]{64}$/u.test(value);
}

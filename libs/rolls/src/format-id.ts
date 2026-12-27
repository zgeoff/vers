export function formatID(value: string): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/u.test(value)) {
    throw new TypeError('Invalid ID');
  }

  return value;
}

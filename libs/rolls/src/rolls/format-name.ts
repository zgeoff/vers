export function formatName(name: string): string {
  if (typeof name !== 'string' || !/^[A-Za-z0-9_/-]+$/u.test(name)) {
    throw new TypeError('Invalid content name');
  }

  return name;
}

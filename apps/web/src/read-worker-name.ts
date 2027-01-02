// the types know a worker's name on no global but a page's
export function readWorkerName(): string {
  const name: unknown = Reflect.get(globalThis, 'name');

  if (typeof name !== 'string' || name === '') {
    throw new Error('Missing worker name');
  }

  return name;
}

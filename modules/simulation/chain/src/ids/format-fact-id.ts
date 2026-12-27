import { isID } from './is-id';

export function formatFactID(kind: string, id: string): string {
  if (!isID(kind) || !isID(id)) {
    throw new TypeError('Invalid fact ID');
  }

  return `${kind}:${id}`;
}

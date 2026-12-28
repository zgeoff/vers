import type { Row } from '../types';

export function readAvatar(row: Row | undefined) {
  return structuredClone(row?.avatar);
}

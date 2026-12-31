import { isRecord } from '@zgeoff/std';
import { nameMembers } from './name-members';
import type { NumberAt } from './types';

export function collectNumbers(document: unknown, prefix = ''): Array<NumberAt> {
  if (typeof document === 'number') {
    return [{ path: prefix, value: document }];
  }

  if (Array.isArray(document)) {
    const names = nameMembers(document);

    return document.flatMap((member, index) =>
      collectNumbers(member, joinPath(prefix, names[index] ?? String(index))),
    );
  }

  return isRecord(document)
    ? Object.entries(document).flatMap(([key, value]) =>
        collectNumbers(value, joinPath(prefix, key)),
      )
    : [];
}

function joinPath(prefix: string, name: string) {
  return prefix === '' ? name : `${prefix}.${name}`;
}

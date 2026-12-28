import type { ChainLink } from '@vers/play/contract';
import type { Row } from '../types';

export function collectUnsent(row: Row | undefined) {
  const links: Array<ChainLink> = [];

  if (row && row.avatar.sent.endedBy !== null) {
    return links;
  }

  let bytes = 2;

  for (const saved of row?.links ?? []) {
    if (!row || saved.position <= row.stored) {
      continue;
    }

    bytes +=
      new TextEncoder().encode(JSON.stringify(saved.link)).length + (links.length > 0 ? 1 : 0);

    if (bytes > 256 * 1024 || links.length === 500) {
      break;
    }

    links.push(saved.link);
  }

  return structuredClone(links);
}

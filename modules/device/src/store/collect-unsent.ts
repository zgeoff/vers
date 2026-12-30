import type { ChainLink } from '@vers/play/contract';
import type { PlayRows } from '../types';
import { pickRows } from './pick-rows';

export function collectUnsent(rows: PlayRows) {
  const links: Array<ChainLink> = [];
  let bytes = 2;

  for (const row of pickRows(rows, 'link')) {
    const link = row.value.link;

    bytes += new TextEncoder().encode(JSON.stringify(link)).length + (links.length > 0 ? 1 : 0);

    if (bytes > 256 * 1024) {
      break;
    }

    links.push(link);
  }

  return links;
}

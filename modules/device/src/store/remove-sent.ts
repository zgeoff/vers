import type { Row } from '../types';

export function removeSent(row: Row, beforeMs: number) {
  row.links = row.links.filter((link) => link.position > row.stored || link.atMs >= beforeMs);

  const boundary = (row.links[0]?.position ?? row.tip + 1) - 1;

  const retained = new Set(row.avatar.summary.closes.map((close) => close.entryID));

  for (const [id, entry] of row.positions) {
    if (id !== null && entry.position < boundary && !retained.has(id)) {
      row.positions.delete(id);
    }
  }
}

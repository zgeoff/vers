import type { Row } from '../types';

export function countLost(rows: Array<Row>) {
  let fights = 0;
  let playedMs = 0;

  for (const row of rows) {
    for (const saved of row.links) {
      const link = saved.link;
      const position = saved.position;

      if (position <= row.stored || link.kind !== 'entry') {
        continue;
      }

      if (link.entry.role === 'closes') {
        fights++;
        playedMs += link.entry.playedMs;
      }

      if (link.entry.id === row.avatar.play.openStage?.entryID) {
        fights++;
        playedMs += row.steps.at(-1)?.atMs ?? 0;
      }
    }
  }

  return { fights, playedMs };
}

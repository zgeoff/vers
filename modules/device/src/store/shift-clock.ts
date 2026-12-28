import { collectRows } from '../collect-rows';
import type { Account, State } from '../types';

export function shiftClock(draft: State, account: Account, nowMs: number) {
  const delta = account.clockSeenMs - nowMs;

  account.clockSeenMs = nowMs;
  account.repliedAtMs -= delta;

  for (const row of collectRows(draft, account.accountID)) {
    const play = row.avatar.play;
    const sent = row.avatar.sent;
    const summary = row.avatar.summary;

    row.avatar.play = { ...play, playedUntilMs: play.playedUntilMs - delta };
    row.avatar.sent = { ...sent, newsAtMs: sent.newsAtMs - delta };

    const absence = summary.absence;

    if (absence && absence.cutoffMs !== null) {
      row.avatar.summary = {
        ...summary,
        absence: { ...absence, cutoffMs: absence.cutoffMs - delta },
      };
    }

    for (const group of row.cutoffs) {
      group.cutoffMs -= delta;
    }

    for (const link of row.links) {
      link.atMs -= delta;
    }
  }
}

import type { Account } from '@vers/ledger';
import type { PlayReport } from '@vers/report';
import type { PlayedEntry, SettledState } from '../types';
import { checkReportFigures } from './check-report-figures';

interface Settlement {
  readonly entry: Pick<PlayedEntry, 'avatarID' | 'role' | 'deviceAtMs'>;
  readonly previous: Pick<PlayReport, 'number' | 'playedAtMs'> | null;
  readonly landedAtMs: number;
  readonly figures: PlayReport['figures'];
  readonly worn: PlayReport['worn'];
  readonly account: Pick<Account, 'economy'>;
  readonly core: Pick<SettledState, 'xp'>;
}

export function buildPlayReport(input: Settlement): PlayReport {
  const entry = input.entry;
  const previous = input.previous;
  const landedAtMs = input.landedAtMs;
  const fault = checkReportFigures(input.figures);

  if (fault) {
    throw new RangeError(fault);
  }

  const earliest = previous?.playedAtMs ?? 0;

  if (
    entry.role !== 'closes' ||
    landedAtMs < earliest ||
    !Number.isSafeInteger(input.core.xp) ||
    input.core.xp < 0
  ) {
    throw new RangeError('Invalid settlement');
  }

  return {
    stream: 'play',
    avatarID: entry.avatarID,
    number: (previous?.number ?? 0) + 1,
    playedAtMs: Math.max(earliest, Math.min(entry.deviceAtMs, landedAtMs)),
    figures: [
      ...input.figures,
      { name: 'play/xp', subject: input.account.economy, amount: input.core.xp },
    ],
    worn: input.worn,
  };
}

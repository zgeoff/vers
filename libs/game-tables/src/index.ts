import type { FileShape } from '@vers/sqlite';
import { createAvatars } from './create-avatars';
import { createLedger } from './create-ledger';
import { createPlay, replaceRewardGeneration } from './create-play';
import { createReports } from './create-reports';

export const gameShape = {
  name: 'game.db',
  applicationID: 0x76670001,
  migrations: [createLedger, createAvatars, createPlay, createReports],
  onRestore: (all, copiedAtMs?: number) => {
    replaceRewardGeneration(all);

    if (copiedAtMs !== undefined) {
      all('UPDATE play_writers SET restored_to_ms = ?', [copiedAtMs]);
    }

    all("UPDATE ledger_holds SET terms = '[]' WHERE ended_at_ms IS NULL", []);
  },
} as const satisfies FileShape;

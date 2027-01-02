import { createLedger, removeHoldTerms } from '@vers/ledger/tables';
import type { FileShape } from '@vers/sqlite';
import { addGearRights } from './add-gear-rights';
import { addReleasedContent } from './add-released-content';
import { addRulesVersions } from './add-rules-versions';
import { addSettledMark } from './add-settled-mark';
import { addTakeover } from './add-takeover';
import { createAvatars } from './create-avatars';
import { createPlay, replaceRewardGeneration } from './create-play';
import { createReports } from './create-reports';
import { wipeAvatars } from './wipe-avatars';
import { wipeForEffects } from './wipe-for-effects';
import { wipeForGear } from './wipe-for-gear';
import { wipeForGroups } from './wipe-for-groups';
import { wipeForHits } from './wipe-for-hits';
import { wipeForRights } from './wipe-for-rights';
import { wipeForSlots } from './wipe-for-slots';
import { wipeForStages } from './wipe-for-stages';
import { wipeForTitles } from './wipe-for-titles';

export type { PlayTables } from './play.generated';

export const gameShape = {
  name: 'game.db',
  applicationID: 0x76670001,
  migrations: [
    createLedger,
    createAvatars,
    createPlay,
    createReports,
    addTakeover,
    addSettledMark,
    addRulesVersions,
    wipeAvatars,
    addGearRights,
    wipeForGear,
    wipeForRights,
    wipeForSlots,
    wipeForTitles,
    wipeForHits,
    addReleasedContent,
    wipeForGroups,
    wipeForEffects,
    wipeForStages,
  ],
  onRestore: (all, copiedAtMs?: number) => {
    replaceRewardGeneration(all);

    if (copiedAtMs !== undefined) {
      all('UPDATE play_writers SET restored_to_ms = ?, restore_answered = 0', [copiedAtMs]);
    }

    removeHoldTerms(all);
  },
} as const satisfies FileShape;

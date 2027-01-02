import type { FileShape } from '@vers/sqlite';
import { addSetTimes } from './add-set-times';
import { createFeatureReports } from './create-feature-reports';
import { createRemovals } from './create-removals';
import { wipeAvatars } from './wipe-avatars';
import { wipeForEffects } from './wipe-for-effects';
import { wipeForGear } from './wipe-for-gear';
import { wipeForGroups } from './wipe-for-groups';
import { wipeForHits } from './wipe-for-hits';
import { wipeForRights } from './wipe-for-rights';
import { wipeForSlots } from './wipe-for-slots';
import { wipeForStages } from './wipe-for-stages';
import { wipeForTitles } from './wipe-for-titles';

export type { FeatureTables } from './feature.generated';

export const featuresShape = {
  name: 'features.db',
  applicationID: 0x76670003,
  migrations: [
    {
      number: 1,
      name: 'feature-rows',
      up(all) {
        all(
          `CREATE TABLE feature_rows (feature TEXT NOT NULL, avatar_id TEXT NOT NULL, id TEXT NOT NULL,
  row TEXT NOT NULL, PRIMARY KEY (feature, avatar_id, id)) STRICT`,
          [],
        );
      },
    },
    createFeatureReports,
    wipeAvatars,
    wipeForGear,
    wipeForRights,
    createRemovals,
    wipeForSlots,
    wipeForTitles,
    wipeForHits,
    wipeForGroups,
    wipeForEffects,
    addSetTimes,
    wipeForStages,
  ],
  onRestore: null,
} as const satisfies FileShape;

import type { FileShape } from '@vers/sqlite';
import { createFeatureReports } from './create-feature-reports';
import { wipeAvatars } from './wipe-avatars';
import { wipeForGear } from './wipe-for-gear';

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
  ],
  onRestore: null,
} as const satisfies FileShape;

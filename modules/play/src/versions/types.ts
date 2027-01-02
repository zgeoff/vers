import type { ContentDocument } from '@vers/rules';
import type { PlayTables } from '../tables/play.generated';

export type VersionHold = Pick<
  PlayTables['play_avatars'],
  'held_at_ms' | 'hold_ended_at_ms' | 'hold_started_at_ms'
>;

export type NewsAvatar = VersionHold & Pick<PlayTables['play_avatars'], 'id' | 'tip_entry_id'>;

export interface NextVersion {
  readonly kind: 'next';
  readonly fileHash: string;
  readonly source: string;
  readonly isNewFile: boolean;
  readonly lowestAppNumber: number;
  readonly content: ContentDocument;

  // the repo's own content, which the next release finds its changes from
  readonly released: ContentDocument | null;
}

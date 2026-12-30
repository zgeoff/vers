import { createQueries } from '@vers/sqlite';
import type { PlayTables } from '../tables/play.generated';
import type { ListedAvatar } from '../types';

export const play = createQueries<
  Omit<PlayTables, 'play_avatars'> & {
    play_avatars: Omit<PlayTables['play_avatars'], 'way'> & { way: ListedAvatar['way'] };
  }
>();

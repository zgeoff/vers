import type { PlayTables } from '@vers/game-tables/play';
import { createQueries } from '@vers/sqlite';
import type { ListedAvatar } from '../types';

export const play = createQueries<
  Omit<PlayTables, 'play_avatars'> & {
    play_avatars: Omit<PlayTables['play_avatars'], 'way'> & { way: ListedAvatar['way'] };
  }
>();

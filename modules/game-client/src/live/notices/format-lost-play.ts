import { formatDuration } from '../away/format-duration';
import type { Notice } from './format-notice';

// as "2 fights (5 min of play)"
export function formatLostPlay(lost: NonNullable<Notice['lost']>): string {
  return `${lost.fights} ${lost.fights === 1 ? 'fight' : 'fights'} (${formatDuration(lost.playedMs)} of play)`;
}

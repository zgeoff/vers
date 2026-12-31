import type { Clock } from '@zgeoff/std';
import type { LinkOptions } from '../types';

export interface AccountsRoute extends Pick<LinkOptions, 'url'> {
  // adds the player's session: a browser does it by itself, and the desktop's program in a header
  readonly send: LinkOptions['send'];
  readonly clock: Pick<Clock, 'now' | 'schedule'>;
}

import type { TokenUse } from '@vers/caller';
import type { Clock } from '@zgeoff/std';

export interface Peer {
  readonly origin: string;
  readonly send: (request: Request) => Promise<Response>;
  readonly createToken: (use: TokenUse) => Promise<string>;
  readonly clock: Pick<Clock, 'now' | 'schedule'>;
}

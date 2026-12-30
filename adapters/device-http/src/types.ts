import type { Clock } from '@zgeoff/std';

export interface LinkOptions {
  // where the players' calls start, such as https://versidle.com/api/game
  readonly url: string;
  readonly send: (request: Request) => Promise<Response>;
  readonly clock: Pick<Clock, 'schedule'>;
}

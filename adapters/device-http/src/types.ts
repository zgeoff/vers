import type { GameAnswer, GameClient } from '@vers/device';
import type { GearRowOf } from '@vers/ledger-contract';
import type { Clock } from '@zgeoff/std';

export interface LinkOptions {
  // where the players' calls start, such as https://versidle.com/api/game
  readonly url: string;
  readonly send: (request: Request) => Promise<Response>;
  readonly clock: Pick<Clock, 'schedule'>;
}

type Goods =
  Awaited<ReturnType<GameClient['readGoods']>> extends GameAnswer<infer Value> ? Value : never;

type StatName = Goods['gear'][number] extends GearRowOf<infer Stat> ? Stat : never;

export interface GameClientOptions extends LinkOptions {
  readonly statNames: ReadonlyArray<StatName>;
}

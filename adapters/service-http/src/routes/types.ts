import type { Caller, CallingService } from '@vers/caller';

export type CallingPlayer = Omit<Extract<Caller, { kind: 'player' }>, 'kind'>;

export interface PlayerRoutes {
  readonly handlePlayerCall: (request: Request, player: CallingPlayer) => Promise<Response>;
}

export interface ServiceRoutes {
  readonly handleServiceCall: (request: Request, from: CallingService) => Promise<Response>;
}

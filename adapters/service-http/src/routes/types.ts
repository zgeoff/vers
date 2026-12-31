import type { Caller, CallingService } from '@vers/caller';
import type { ReportError } from '../types';

type CallingPlayer = Omit<Extract<Caller, { kind: 'player' }>, 'kind'>;

export interface PlayerRoutes {
  readonly handlePlayerCall: (
    request: Request,
    player: CallingPlayer,
    reportError?: ReportError,
  ) => Promise<Response>;
}

export interface ServiceRoutes {
  readonly handleServiceCall: (
    request: Request,
    from: CallingService,
    reportError?: ReportError,
  ) => Promise<Response>;
}

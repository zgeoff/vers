import type { Caller } from '@vers/caller';
import type { ReportError } from '../types';

type CallingPlayer = Omit<Extract<Caller, { kind: 'player' }>, 'kind'>;

type ServiceCaller = Omit<Extract<Caller, { kind: 'service' }>, 'kind'>;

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
    caller: ServiceCaller,
    reportError?: ReportError,
  ) => Promise<Response>;
}

import type { CallingService } from '@vers/caller';

export interface ServiceRoutes {
  readonly handleServiceCall: (request: Request, from: CallingService) => Promise<Response>;
}

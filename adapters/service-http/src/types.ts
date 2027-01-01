import type { Clock, Health, PublicKeys, RunningService } from '@vers/caller';
import type { Engine } from '@vers/sqlite';
import type { z } from 'zod';
import type { accountsShape } from './settings/accounts-shape';

export type AccountsSettings = Readonly<z.infer<z.ZodObject<typeof accountsShape>>>;

export interface Settings {
  readonly service: Exclude<Health['service'], 'web'>;
  readonly port: number;
  readonly release: string;
  readonly file: string;
  readonly publicKeys: PublicKeys;
  readonly fightsAtOnce: number;
  readonly threads: number;
  readonly root: Uint8Array;
  readonly urls: Readonly<Record<string, string>>;
  readonly signingKey?: string;
  readonly accounts?: AccountsSettings;
}

export interface Boot {
  readonly listen?: (handle: (request: Request) => Promise<Response>) => {
    url: URL;
    stop: () => Promise<void>;
  };
  readonly send?: (request: Request, timeoutMs?: number) => Promise<Response>;
  readonly openEngine?: (path: string) => Engine;
  readonly clock: Clock & { readonly schedule?: (fire: () => void, delayMs: number) => () => void };
  readonly startWatchdog?: () => () => void;
  readonly hostname?: string;
  readonly beginStep?: (stage: 'keys' | 'file' | 'loops' | 'link') => void;
  readonly reportError?: ReportError | undefined;

  // aborts as the service is told to stop
  readonly stopping?: AbortSignal;
  readonly settings: Settings;
}

export type ReportError = (error: unknown) => void;

export type StartTelemetry = (
  service: Settings['service'],
  addStop: (stop: () => Promise<void>) => void,
) => Promise<void>;

export interface Listening extends RunningService {
  readonly url: URL;
}

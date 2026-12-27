import type { Clock, Health, PublicKeys, RunningService } from '@vers/caller';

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
}

export interface Boot {
  readonly clock: Clock;
  readonly startWatchdog?: () => () => void;
  readonly hostname?: string;
  readonly beginStep?: (stage: 'file' | 'loops' | 'link') => void;
  readonly settings: Settings;
}

export interface Listening extends RunningService {
  readonly url: URL;
}

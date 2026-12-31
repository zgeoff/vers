import type { GameClient, PlayPorts, PlayStore } from '../types';

// a test's ports, with one game that answers whichever account asks
export interface OneGamePorts extends Omit<PlayPorts, 'openGame'> {
  readonly game: GameClient;
}

interface Matchers {
  readonly toBe: (expected: unknown) => void;
  readonly toBeNull: () => void;
  readonly toBeUndefined: () => void;
  readonly toMatchObject: (expected: object) => void;
  readonly toStrictEqual: (expected: unknown) => void;
}

interface PlayStoreHost {
  readonly expect: (actual: unknown) => Matchers & { readonly not: Pick<Matchers, 'toBe'> };
  readonly open: (playFormat?: number) => Promise<PlayStore>;
  readonly reopen: (playFormat?: number) => Promise<PlayStore>;
  readonly failPut: (index: number) => void;
}

export interface PlayStoreCase {
  readonly name: string;
  readonly run: (host: PlayStoreHost) => Promise<void>;
}

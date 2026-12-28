import type { LinksWrite } from '../types';

interface EntryPoint {
  readonly avatarID: string;
  readonly historyID: string;
  readonly previousID: string;
}

export function buildEntryLink(id: string, point: EntryPoint): LinksWrite['links'][number] {
  return {
    kind: 'entry',
    entry: {
      ...point,
      id,
      version: 1,
      kind: 'start-stage',
      role: 'opens',
      body: null,
      facts: [],
      playedMs: 1,
      result: 'ok',
      deviceAtMs: 10,
      stated: { core: null, puts: [], pay: { figures: [] } },
    },
  };
}

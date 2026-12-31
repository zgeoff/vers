import { PLAY_FORMAT } from '@vers/rules/contract';
import type { PlayStorage, PlayStore } from '../types';
import { createAccountWrites } from './create-account-writes';
import { createAvatarWrites } from './create-avatar-writes';
import { createCommit } from './create-commit';
import { createPlayReads } from './create-play-reads';
import { createStoreWriter } from './create-store-writer';
import type { StoreWriter } from './types';

export const writerKey = Symbol('writer');

export function createPlayStore(storage: PlayStorage, playFormat = PLAY_FORMAT) {
  let active: symbol | undefined;

  const root: StoreWriter = {
    isBound: false,
    playFormat,
    claim: () => Promise.resolve('saved'),
    waitForClaim: () => Promise.resolve(),
    isCurrent: () => active === undefined,
    isNamed: (meta) => meta.writer === null,
    owns: () => true,
  };

  const bind = (accountID: string, current?: () => boolean) => {
    const key = Symbol('writer');

    active = key;

    const writer = createStoreWriter(storage, {
      playFormat,
      accountID,
      isCurrent: () => current?.() !== false && active === key,
    });

    return createPort(storage, writer);
  };

  return Object.assign(createPort(storage, root), { [writerKey]: bind });
}

function createPort(storage: PlayStorage, writer: StoreWriter): PlayStore {
  const commit = createCommit(storage, writer);

  return {
    open: async () => {
      const kind = await writer.claim();

      return { kind };
    },
    ...createPlayReads(storage, writer),
    ...createAvatarWrites(commit, writer),
    ...createAccountWrites(commit, writer),
  };
}

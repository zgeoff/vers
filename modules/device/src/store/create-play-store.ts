import type { PlayStorage, PlayStore, StoreWriter } from '../types';
import { createAccountWrites } from './create-account-writes';
import { createAvatarWrites } from './create-avatar-writes';
import { createCommit } from './create-commit';
import { createPlayReads } from './create-play-reads';
import { createStoreWriter } from './create-store-writer';

export const writerKey = Symbol('writer');

export function createPlayStore(storage: PlayStorage) {
  let active: symbol | undefined;

  const root: StoreWriter = {
    isBound: false,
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
      accountID,
      isCurrent: () => active === key && current?.() !== false,
    });

    return createPort(storage, writer);
  };

  return Object.assign(createPort(storage, root), { [writerKey]: bind });
}

function createPort(storage: PlayStorage, writer: StoreWriter): PlayStore {
  const commit = createCommit(storage, writer);

  return {
    ...createPlayReads(storage, writer),
    ...createAvatarWrites(commit, writer),
    ...createAccountWrites(commit, writer),
  };
}

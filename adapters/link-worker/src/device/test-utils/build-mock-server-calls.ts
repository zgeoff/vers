import type { ServerCalls } from '@vers/device-contract';

export function buildMockServerCalls(overrides: Partial<ServerCalls>): ServerCalls {
  return {
    listAvatars: refuse,
    createAvatar: refuse,
    renameAvatar: refuse,
    deleteAvatar: refuse,
    readRewards: refuse,
    readGoods: refuse,
    readNames: refuse,
    callFeature: refuse,
    signYes: refuse,
    ...overrides,
  };
}

function refuse() {
  return Promise.reject(new Error('unexpected call'));
}

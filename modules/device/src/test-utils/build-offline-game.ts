import type { GameClient } from '../types';

export function buildOfflineGame(): GameClient {
  return {
    createSignInNumber: readOffline,
    takeDevice: readOffline,
    openAvatar: readOffline,
    readRecords: readOffline,
    revealNodes: readOffline,
    readContent: readOffline,
    readRulesFile: readOffline,
    readRewards: readOffline,
    readGoods: readOffline,
    readNames: readOffline,
    prepareGear: readOffline,
    returnGear: readOffline,
    createAvatar: readOffline,
    listAvatars: readOffline,
    renameAvatar: readOffline,
    deleteAvatar: readOffline,
    leaveDevice: readOffline,
    deliver: readOffline,
  };
}

function readOffline() {
  return Promise.resolve({ kind: 'no-answer' } as const);
}

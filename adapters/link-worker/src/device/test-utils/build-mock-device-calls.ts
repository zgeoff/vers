import type { ServedPage } from '../serve-device';

type DeviceCalls = ServedPage['calls'];

export function buildMockDeviceCalls(overrides: Partial<DeviceCalls> = {}): DeviceCalls {
  return {
    watch: () => {
      throw new Error('unexpected call');
    },
    listAvatars: refuse,
    readAvatar: refuse,
    readContent: refuse,
    readMap: refuse,
    readNotices: refuse,
    readUnsent: refuse,
    setVisible: refuse,
    chooseAvatar: refuse,
    startStage: refuse,
    leaveStage: refuse,
    writeChoice: refuse,
    prepareGear: refuse,
    releaseGear: refuse,
    setAfterDefeat: refuse,
    setAtBreak: refuse,
    endRun: refuse,
    signIn: refuse,
    signOut: refuse,
    sendAll: refuse,
    askForNews: refuse,
    acknowledgeCloses: refuse,
    dismissNotice: refuse,
    writeName: refuse,
    setOffline: () => {},
    askToUpdate: () => {},
    ...overrides,
  };
}

function refuse() {
  return Promise.reject(new Error('unexpected call'));
}

import { refuseCall } from './refuse-call';
import type { MockCall } from './types';

export function buildMockGameCalls(
  players: Readonly<Record<string, MockCall>> = {},
  services: Readonly<Record<string, MockCall>> = {},
) {
  return {
    players: {
      createSignInNumber: refuseCall,
      renameAvatar: refuseCall,
      deleteAvatar: refuseCall,
      takeDevice: refuseCall,
      leaveDevice: refuseCall,
      listAvatars: refuseCall,
      createAvatar: refuseCall,
      readRulesFile: refuseCall,
      readContent: refuseCall,
      readRewards: refuseCall,
      readGoods: refuseCall,
      readNames: refuseCall,
      prepareGear: refuseCall,
      returnGear: refuseCall,
      readRecords: refuseCall,
      revealNodes: refuseCall,
      openAvatar: refuseCall,
      deliver: refuseCall,
      ...players,
    },
    services: {
      openLedger: () => ({
        submit: refuseCall,
        readHold: refuseCall,
        listHolds: refuseCall,
        readItems: refuseCall,
      }),
      openAvatarLedger: () => ({ readAccount: refuseCall, listGear: refuseCall }),
      readCompletion: refuseCall,
      readItemContent: refuseCall,
      readReports: refuseCall,
      readAccountID: refuseCall,
      readAvatarID: refuseCall,
      ...services,
    },
  };
}

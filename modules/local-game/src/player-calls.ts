import type { PlayerCalls } from '@vers/play/contract';

// What the local game answers, with what each call sends. A game call that is missing here fails the
// type check.
export const playerCalls = {
  deliver: 'input',
  openAvatar: 'input',
  readRecords: 'input',
  revealNodes: 'input',
  readContent: 'input',
  readRulesFile: 'input',
  readRewards: 'input',
  readGoods: 'input',
  readNames: 'input',
  prepareGear: 'input',
  returnGear: 'input',
  createAvatar: 'input',
  listAvatars: 'nothing',
  renameAvatar: 'input',
  deleteAvatar: 'input',
  createSignInNumber: 'nothing',
  takeDevice: 'input',
  leaveDevice: 'input',
} as const satisfies Record<keyof PlayerCalls, 'input' | 'nothing'>;

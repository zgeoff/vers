export type * from './types';
export { signServiceToken } from './sign-service-token';
export { signPlayerToken } from './sign-player-token';
export { pickTokenUse } from './pick-token-use';
export { tokenUses } from './constants';
export { verifyCaller } from './verify-caller';
export { openLink } from './open-link';
export { NoReplyError } from './no-reply-error';

export function unbuilt(): never {
  throw new Error('Call is not built yet');
}

export const unbuiltGame = {
  readCompletion: unbuilt,
  openLedger: unbuilt,
  openAvatarLedger: unbuilt,
  readReports: unbuilt,
  readAccountID: unbuilt,
};

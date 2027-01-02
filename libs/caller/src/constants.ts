// the calls that could throw play away, so each one takes a token of its own
export const accountCalls = [
  'createSignInNumber',
  'deleteAvatar',
  'leaveDevice',
  'takeDevice',
] as const;

export const tokenUses = ['play', ...accountCalls] as const;
export const PLAY_TOKEN_SECONDS = 300;
export const ACCOUNT_TOKEN_SECONDS = 60;
export const ACCOUNT_TOKEN_AUDIENCE = 'game-account';

// Two machines' clocks are never quite the same, and a token gets here within milliseconds. Without
// this, a receiver a little behind refuses a token signed just after a second began.
export const CLOCK_LEAD_SECONDS = 5;

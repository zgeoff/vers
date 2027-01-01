export const APP_CODE_LASTS_MS = 60_000;
export const YES_LASTS_MS = 300_000;

export const serviceCallers = {
  readSession: ['game'],
  readToken: ['web'],
  signYes: ['web'],
  createAppCode: ['web'],
  swapAppCode: ['web'],
  email: ['web'],
  qa: ['web'],
  session: ['web'],
  user: ['web'],
  verification: ['web'],
} as const;

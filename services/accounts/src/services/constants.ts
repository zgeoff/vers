export const APP_CODE_LASTS_MS = 60_000;

export const serviceCallers = {
  readSession: ['game'],
  readToken: ['web'],
  signYes: ['web'],
  createAppCode: ['web'],
  swapAppCode: ['web'],
  endAppSession: ['web'],
  email: ['web'],
  qa: ['web'],
  session: ['web'],
  user: ['web'],
  verification: ['web'],
} as const;

// the most play that an account covers between two deliveries
export const DAY_MS = 86_400_000;

// play that is further behind than this catches up
export const CATCH_UP_MS = 60_000;

// the status of a device that plays for nobody
export const NOT_RUNNING = {
  doing: { kind: 'signed-out' },
  mustSignIn: false,
  isOffline: false,
  playsUntilMs: null,
} as const;

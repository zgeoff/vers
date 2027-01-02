import type { Step } from '../steps/step-schema';

// How often the blast draws each kind of step. The ending is never drawn, because it closes each run.
export const STEP_WEIGHTS = {
  'start-fight': 16,
  'pass-time': 16,
  'leave-fight': 8,
  'go-on': 6,
  'end-run': 2,
  'set-at-break': 4,
  wear: 8,
  call: 6,
  settle: 6,
  'open-tab': 6,
  'close-tab': 4,
  'sign-in': 5,
  'sign-out': 3,
  'ship-update': 3,
  'set-connection': 6,
  'kill-tab': 4,
  'kill-service': 6,
  'lose-reply': 3,
  'delay-reply': 3,
  'lose-delivery-reply': 4,
  'wait-for-pay': 2,
  'earn-pay': 0,
} as const satisfies Record<Step['kind'], number>;

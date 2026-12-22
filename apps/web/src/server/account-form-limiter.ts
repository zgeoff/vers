import { makeRateLimiter } from './make-rate-limiter';
import { RATE_LIMIT_MAX_MULTIPLE } from './rate-limit-max-multiple';

export const accountFormLimiter = makeRateLimiter({
  maxMultiple: RATE_LIMIT_MAX_MULTIPLE,
  tier: 'strict',
});

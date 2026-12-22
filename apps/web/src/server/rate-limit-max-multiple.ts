import { env } from './env';

// playwright and local dev exercise auth routes far faster than a real user ever would; only
// production traffic gets the full strict budget
export const RATE_LIMIT_MAX_MULTIPLE = env.isProduction ? 1 : 10_000;

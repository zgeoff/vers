import { getClientIPAddress } from './get-client-ip-address';
import type { Middleware } from './middleware';

type RateLimitTier = 'accounts' | 'default' | 'qa' | 'strict' | 'strong';

interface RateLimitBucket {
  readonly limit: number;
  readonly windowMs: number;
}

interface RateLimitWindow {
  count: number;
  resetAt: number;
}

interface RateLimitClock {
  readonly now: () => number;
}

interface MakeRateLimiterOptions {
  readonly clock?: RateLimitClock;
  readonly maxMultiple: number;
  readonly tier?: 'strict';
}

export function makeRateLimiter(options: MakeRateLimiterOptions): Middleware {
  const clock = options.clock ?? { now: Date.now };

  const windows = new Map<string, RateLimitWindow>();

  const buckets: Readonly<Record<RateLimitTier, RateLimitBucket>> = {
    accounts: { limit: 60 * options.maxMultiple, windowMs: 60_000 },
    default: { limit: 1000 * options.maxMultiple, windowMs: 60_000 },
    qa: { limit: 100 * options.maxMultiple, windowMs: 60_000 },
    strict: { limit: 10 * options.maxMultiple, windowMs: 60_000 },
    strong: { limit: 100 * options.maxMultiple, windowMs: 60_000 },
  };

  return (request, next) => {
    const tier = options.tier ?? pickRateLimitTier(request);
    const bucket = buckets[tier];
    const key = `${tier}:${getClientIPAddress(request)}`;
    const now = clock.now();
    const window = advanceRateLimitWindow({ key, now, windowMs: bucket.windowMs, windows });

    if (window.count > bucket.limit) {
      const retryAfterSeconds = Math.max(1, Math.ceil((window.resetAt - now) / 1000));

      return Promise.resolve(
        new Response('Too Many Requests', {
          headers: { 'retry-after': String(retryAfterSeconds) },
          status: 429,
        }),
      );
    }

    return next();
  };
}

const STRICT_ROUTES: ReadonlyArray<string> = [
  '/login',
  '/signup',
  '/verify-otp',
  '/onboarding',
  '/reset-password',
  '/account',
  '/account/2fa/verify',
  '/account/change-password',
];

const QA_PATH_PREFIX = '/api/qa';
const ACCOUNTS_PATH_PREFIX = '/api/accounts/';
const SWAP_APP_CODE_PATH = '/api/accounts/swapAppCode';

const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD']);

function pickRateLimitTier(request: Request): RateLimitTier {
  const pathname = new URL(request.url).pathname;

  if (pathname === QA_PATH_PREFIX || pathname.startsWith(`${QA_PATH_PREFIX}/`)) {
    return 'qa';
  }

  if (pathname.startsWith(ACCOUNTS_PATH_PREFIX)) {
    return pathname === SWAP_APP_CODE_PATH ? 'strict' : 'accounts';
  }

  const isStrictRoute = STRICT_ROUTES.some((route) => pathname.includes(route));

  if (!isStrictRoute) {
    return 'default';
  }

  return SAFE_METHODS.has(request.method) ? 'strong' : 'strict';
}

interface AdvanceRateLimitWindowOptions {
  readonly key: string;
  readonly now: number;
  readonly windowMs: number;
  readonly windows: Map<string, RateLimitWindow>;
}

const WINDOW_SWEEP_THRESHOLD = 1000;

function advanceRateLimitWindow(options: AdvanceRateLimitWindowOptions): RateLimitWindow {
  const existing = options.windows.get(options.key);

  if (!existing || existing.resetAt <= options.now) {
    if (options.windows.size >= WINDOW_SWEEP_THRESHOLD) {
      sweepExpiredWindows(options.windows, options.now);
    }

    const fresh: RateLimitWindow = { count: 1, resetAt: options.now + options.windowMs };

    options.windows.set(options.key, fresh);

    return fresh;
  }

  existing.count += 1;

  return existing;
}

function sweepExpiredWindows(windows: Map<string, RateLimitWindow>, now: number): void {
  for (const [key, window] of windows) {
    if (window.resetAt <= now) {
      windows.delete(key);
    }
  }
}

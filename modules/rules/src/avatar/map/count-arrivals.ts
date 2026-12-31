import type { ArrivalsPolicy } from '../types';

export function countArrivals(policy: ArrivalsPolicy) {
  return Math.ceil(policy.lastsMs / policy.everyMs);
}

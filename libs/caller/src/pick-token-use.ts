import { accountCalls } from './constants';
import type { TokenUse } from './types';

export function pickTokenUse(call: string): TokenUse {
  return accountCalls.find((name) => name === call) ?? 'play';
}

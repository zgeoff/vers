import { createHash } from 'node:crypto';
import { test as base } from '@playwright/test';
import type { E2EOptions } from './types';

export const test = base.extend<E2EOptions>({
  codeSource: ['mock', { option: true }],

  // the app's rate limiter keys most requests by client address, so each test sends its own, as a
  // player does, and never spends the budget of the tests running beside it
  context: async ({ context }, provide, testInfo) => {
    await context.setExtraHTTPHeaders({ 'x-forwarded-for': buildClientAddress(testInfo.testId) });

    await provide(context);
  },

  mockAccountsURL: [undefined, { option: true }],
  resendStubURL: [undefined, { option: true }],
});

export { expect } from '@playwright/test';

function buildClientAddress(seed: string): string {
  const digest = createHash('sha256').update(seed).digest();

  return `10.${digest.readUInt8(0)}.${digest.readUInt8(1)}.${digest.readUInt8(2)}`;
}

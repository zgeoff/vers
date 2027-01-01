import type { E2EOptions } from '../types';
import { waitForMockVerificationCode } from './wait-for-mock-verification-code';
import { waitForStackVerificationCode } from './wait-for-stack-verification-code';

export function waitForVerificationCode(
  options: Readonly<E2EOptions & { email: string }>,
): Promise<string> {
  return options.codeSource === 'mock'
    ? waitForMockVerificationCode(options.email, options.mockAccountsURL)
    : waitForStackVerificationCode(options.email, options.resendStubURL);
}

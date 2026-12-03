import type { E2EOptions } from '../test';
import { waitForMockVerificationCode } from './wait-for-mock-verification-code';
import { waitForStackVerificationCode } from './wait-for-stack-verification-code';

export function waitForVerificationCode(
  options: Readonly<E2EOptions & { email: string }>,
): Promise<string> {
  return options.codeSource === 'mock'
    ? waitForMockVerificationCode(options.email, options.mockVerificationURL)
    : waitForStackVerificationCode(options.email, options.resendStubURL);
}

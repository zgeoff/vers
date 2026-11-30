import { expect } from '@playwright/test';
import { z } from 'zod';

const MockVerificationCodeSchema = z.object({ code: z.string() });

export async function waitForMockVerificationCode(
  email: string,
  mockVerificationURL: string | undefined,
): Promise<string> {
  if (mockVerificationURL === undefined) {
    throw new Error('codeSource "mock" requires mockVerificationURL');
  }

  const searchParams = new URLSearchParams({ target: email, type: 'onboarding' });

  let code: string | undefined;

  await expect(async () => {
    const response = await fetch(`${mockVerificationURL}/test/verification-code?${searchParams}`);

    expect(response.status).toBe(200);

    const body: unknown = await response.json();

    code = MockVerificationCodeSchema.parse(body).code;
  }).toPass({ timeout: 20_000 });

  if (code === undefined) {
    throw new Error('verification code poll resolved with no code');
  }

  return code;
}

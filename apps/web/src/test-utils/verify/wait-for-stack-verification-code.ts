import { expect } from '@playwright/test';
import { findVerification } from '@vers/scripts';
import invariant from 'tiny-invariant';
import { z } from 'zod';

const CapturedEmailSchema = z.object({ html: z.string(), text: z.string() });
const CapturedEmailsSchema = z.object({ emails: z.array(CapturedEmailSchema) });

export async function waitForStackVerificationCode(
  email: string,
  resendStubURL: string | undefined,
): Promise<string> {
  if (resendStubURL === undefined) {
    throw new Error('codeSource "stack" requires resendStubURL');
  }

  let code: string | undefined;

  await expect(async () => {
    const response = await fetch(`${resendStubURL}/emails?to=${encodeURIComponent(email)}`);
    const raw: unknown = await response.json();

    const body = CapturedEmailsSchema.parse(raw);
    const lastEmail = body.emails.at(-1);

    invariant(lastEmail !== undefined, `no email captured for ${email} yet`);

    const verification = findVerification(lastEmail, 'welcome');

    invariant(
      verification !== null && verification.code !== null,
      'the last captured email carries no sign-up code',
    );

    code = verification.code;
  }).toPass({ timeout: 20_000 });

  if (code === undefined) {
    throw new Error('verification code poll resolved with no code');
  }

  return code;
}

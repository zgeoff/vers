import { accountsClient } from '../../lib/rpc/clients/accounts-client';
import type { RunVerificationContext } from './types';

export async function runChangeEmail(ctx: Readonly<RunVerificationContext>): Promise<void> {
  const user = await accountsClient.user.getCurrentUser({});

  await accountsClient.user.updateEmail({ email: ctx.target });
  await accountsClient.email.sendChangeEmailNotification({ to: user.email });
}

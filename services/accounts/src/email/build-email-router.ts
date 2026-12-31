import { implement } from '@orpc/server';
import { emailContract } from '@vers/accounts-contract';
import type { EmailJobOutput } from '@vers/accounts-contract';
import type { ServiceContext } from '@vers/service-runtime';
import type { JobQueue } from '../jobs/create-job-queue';
import type { EmailJobPayloads } from './create-email-job-queue';

interface BuildEmailRouterDeps {
  readonly queue: Pick<JobQueue<EmailJobPayloads>, 'send'>;
}

export function buildEmailRouter(deps: BuildEmailRouterDeps) {
  const os = implement(emailContract).$context<ServiceContext>();

  return {
    sendChangeEmailNotification: os.sendChangeEmailNotification.handler(
      makeSendHandler(deps, 'send-change-email-notification'),
    ),
    sendChangeEmailVerification: os.sendChangeEmailVerification.handler(
      makeSendHandler(deps, 'send-change-email-verification'),
    ),
    sendExistingAccount: os.sendExistingAccount.handler(
      makeSendHandler(deps, 'send-existing-account'),
    ),
    sendPasswordChanged: os.sendPasswordChanged.handler(
      makeSendHandler(deps, 'send-password-changed'),
    ),
    sendResetPassword: os.sendResetPassword.handler(makeSendHandler(deps, 'send-reset-password')),
    sendWelcome: os.sendWelcome.handler(makeSendHandler(deps, 'send-welcome')),
  };
}

interface SendHandlerOpts<TName extends keyof EmailJobPayloads> {
  readonly input: Readonly<EmailJobPayloads[TName]>;
}

function makeSendHandler<TName extends keyof EmailJobPayloads>(
  deps: BuildEmailRouterDeps,
  name: TName,
) {
  return (opts: SendHandlerOpts<TName>): EmailJobOutput => ({
    jobID: deps.queue.send(name, opts.input),
  });
}

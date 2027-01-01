import { ORPCError, isDefinedError } from '@orpc/client';
import type { ORPCErrorFromErrorMap, ThrowableError } from '@orpc/contract';
import type { QAContract } from '@vers/accounts-contract';
import { readErrorStatus } from '@vers/contract-base';
import { match } from 'ts-pattern';
import type { QAUser } from './types';
import { formatNameConflict } from './user/format-name-conflict';

type QARequestError =
  | ORPCErrorFromErrorMap<QAContract['createUser']['~orpc']['errorMap']>
  | ORPCErrorFromErrorMap<QAContract['getUser']['~orpc']['errorMap']>
  | ThrowableError;

interface QARequestErrorContext {
  readonly host: string;
  readonly user: QAUser;
}

export function formatQARequestError(
  error: QARequestError,
  context: Readonly<QARequestErrorContext>,
): string {
  if (isDefinedError(error)) {
    return match(error)
      .with({ code: 'CONFLICT' }, (conflict) => formatConflict(conflict.data.field, context.user))
      .with(
        { code: 'FORBIDDEN' },
        () => `${context.host} forwarded the call without the QA seeding scope`,
      )
      .exhaustive();
  }

  if (error instanceof ORPCError) {
    const status = readErrorStatus(error);

    return (
      match(status)
        .with(401, () => `${context.host} refused QA_SEED_TOKEN`)
        .with(
          404,
          () =>
            `${context.host} has QA seeding switched off; set QA_SEED_TOKEN, SIGNING_KEY and GAME_URL on its web app`,
        )

        // the edge gives up on a slow call while the service behind it can still commit it
        .with(
          503,
          () =>
            `${context.host} answered 503 and may still have done the work; run qa:reset --user ${context.user.name} --all, then start again`,
        )
        .otherwise(() => `${context.host} answered ${status}: ${error.message}`)
    );
  }

  return error.message;
}

function formatConflict(field: 'email' | 'username', user: QAUser): string {
  return match(field)
    .with(
      'email',
      () => `${user.email} already exists; run qa:reset --user ${user.name} --all first`,
    )
    .with('username', () => formatNameConflict('username', user.username))
    .exhaustive();
}

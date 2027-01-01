import { randomBytes, randomUUID } from 'node:crypto';
import { ORPCError, safe } from '@orpc/client';
import { readErrorStatus } from '@vers/contract-base';
import { runCommandLine } from '@vers/scripts';
import { requireEnvVar } from '@vers/scripts/require-env-var';
import { define } from 'gunshi';
import { match } from 'ts-pattern';
import { buildPasswordFromBytes } from '../build-password-from-bytes';
import { createQAClient } from '../create-qa-client';
import { formatQARequestError } from '../format-qa-request-error';
import { QA_SEED_ARGS } from '../qa-seed-args';
import { findOriginRefusal } from '../target/find-origin-refusal';
import { parseHostTarget } from '../target/parse-host-target';
import { formatNameConflict } from '../user/format-name-conflict';
import { formatQAUserRefusal } from '../user/format-qa-user-refusal';
import { formatUnfinishedSeed } from '../user/format-unfinished-seed';
import { parseQAUser } from '../user/parse-qa-user';

const PASSWORD_ENTROPY_BYTES = 20;

const entry = define({
  name: 'qa-seed',
  description: 'create a verified QA account with an avatar at level 1, through the web app',
  args: QA_SEED_ARGS,
  run: async (ctx) => {
    const options = ctx.values;
    const parsed = parseQAUser(options.user);

    if (parsed.kind === 'refused') {
      throw new Error(formatQAUserRefusal(options.user, parsed.reason));
    }

    const user = parsed.user;
    const target = parseHostTarget('--origin', options.origin);

    console.log(`target: ${target.host}`);

    const refusal = findOriginRefusal(target, options.yes);

    if (refusal !== null) {
      throw new Error(refusal);
    }

    // generated here so a 503 after the service commits still leaves the operator holding the
    // account's password
    const password =
      options.password ?? buildPasswordFromBytes(randomBytes(PASSWORD_ENTROPY_BYTES));

    const client = createQAClient({
      origin: options.origin,
      token: requireEnvVar('QA_SEED_TOKEN', 'the web app seeds only for its QA token holder'),
    });

    console.log(`password: ${password}`);

    const [userError, created] = await safe(
      client.qa.createUser({
        email: user.email,
        name: user.name,
        password,
        twoFactor: options['two-factor'],
        username: user.username,
      }),
    );

    if (userError !== null) {
      throw new Error(formatQARequestError(userError, { host: target.host, user }));
    }

    // printed before the avatar is made, so the operator can sign in to an account that a failed seed
    // leaves
    console.log(`email: ${user.email}`);
    console.log(`user id: ${created.id}`);

    if (created.twoFactor !== null) {
      console.log(`two-factor secret: ${created.twoFactor.secret}`);
      console.log(`two-factor uri: ${created.twoFactor.uri}`);
    }

    const buildUnfinishedError = (reason: string): Error =>
      new Error(formatUnfinishedSeed({ email: user.email, origin: options.origin, reason }));

    const removeUser = async (reason: string): Promise<Error> => {
      const [removeError] = await safe(client.qa.removeUser({ email: user.email }));

      return removeError === null ? new Error(reason) : buildUnfinishedError(reason);
    };

    const [error, answer] = await safe(
      client.createTestAvatar({
        accountID: created.id,
        requestID: randomUUID(),
        name: user.avatarName,
        way: 'trade',
      }),
    );

    if (error !== null) {
      const reason = formatQARequestError(error, { host: target.host, user });

      // a refusal wrote no avatar, so the user goes too and the name stays free
      if (error instanceof ORPCError && readErrorStatus(error) < 500) {
        throw await removeUser(reason);
      }

      throw buildUnfinishedError(reason);
    }

    if (answer.kind !== 'created') {
      const reason = match(answer)
        .with({ kind: 'name-taken' }, () => formatNameConflict('avatar name', user.avatarName))
        .with({ kind: 'too-many' }, () => `${user.email} already has every avatar it can have`)
        .exhaustive();

      throw await removeUser(reason);
    }

    const avatar = answer.avatar;

    console.log(`avatar: ${avatar.name} (${avatar.avatarID}) level ${avatar.level}`);
  },
});

try {
  const ran = await runCommandLine(process.argv.slice(2), entry, { output: console });

  if (!ran) {
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`qa-seed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

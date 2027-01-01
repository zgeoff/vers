import { randomBytes } from 'node:crypto';
import { isDefinedError, safe } from '@orpc/client';
import { CreateQAAccountInputSchema } from '@vers/contract-activity';
import { parseQAUser } from '@vers/qa-account/parse-qa-user';
import { runCommandLine } from '@vers/scripts';
import { define } from 'gunshi';
import * as z from 'zod';
import { buildPasswordFromBytes } from '../build-password-from-bytes';
import { createQAClient } from '../create-qa-client';
import { formatQARequestError } from '../format-qa-request-error';
import { formatQAUserRefusal } from '../format-qa-user-refusal';
import { QA_SEED_ARGS } from '../qa-seed-args';
import { requireEnvVar } from '../require-env-var';
import { findOriginRefusal } from '../target/find-origin-refusal';
import { parseHostTarget } from '../target/parse-host-target';

const PASSWORD_ENTROPY_BYTES = 20;

const entry = define({
  name: 'qa-seed',
  description:
    'create a verified QA account with an avatar at a level, optionally with verified runs, through the web app',
  args: QA_SEED_ARGS,
  run: async (ctx) => {
    const options = ctx.values;
    const parsed = parseQAUser(options.user);

    if (parsed.kind === 'refused') {
      throw new Error(formatQAUserRefusal(options.user, parsed.reason));
    }

    const user = parsed.user;

    // checked before the user exists, so a bad level or run count leaves no user behind
    const input = CreateQAAccountInputSchema.safeParse({
      level: options.level,
      runs: options.runs,
      user: user.name,
      userID: 'not created yet',
    });

    if (!input.success) {
      throw new Error(z.prettifyError(input.error));
    }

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

    const [error, account] = await safe(
      client.createQAAccount({ ...input.data, userID: created.id }),
    );

    if (error !== null) {
      // a typed refusal wrote no avatar, so the user goes too and the name stays free
      if (isDefinedError(error)) {
        await client.qa.removeUser({ email: user.email });
      }

      throw new Error(formatQARequestError(error, { host: target.host, user }));
    }

    console.log(`email: ${user.email}`);
    console.log(`user id: ${created.id}`);

    console.log(
      `avatar: ${account.avatar.name} (${account.avatar.id}) level ${account.avatar.level}, xp ${account.avatar.xp}`,
    );

    for (const run of account.runs) {
      console.log(
        `run ${run.id}: ${run.outcome}, ${run.checkpoints} checkpoints, xp ${run.xpDelta}, ${run.items} items`,
      );
    }

    if (created.twoFactor !== null) {
      console.log(`two-factor secret: ${created.twoFactor.secret}`);
      console.log(`two-factor uri: ${created.twoFactor.uri}`);
    }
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

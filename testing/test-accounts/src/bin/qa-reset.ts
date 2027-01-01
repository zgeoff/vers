import { safe } from '@orpc/client';
import { runCommandLine } from '@vers/scripts';
import { requireEnvVar } from '@vers/scripts/require-env-var';
import { define } from 'gunshi';
import { createQAClient } from '../create-qa-client';
import { formatQARequestError } from '../format-qa-request-error';
import { QA_RESET_ARGS } from '../qa-reset-args';
import { findOriginRefusal } from '../target/find-origin-refusal';
import { parseHostTarget } from '../target/parse-host-target';
import { formatQAUserRefusal } from '../user/format-qa-user-refusal';
import { parseQAUser } from '../user/parse-qa-user';

const entry = define({
  name: 'qa-reset',
  description: 'start each avatar of a QA account again, or delete the whole account',
  args: QA_RESET_ARGS,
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

    const client = createQAClient({
      origin: options.origin,
      token: requireEnvVar(
        'QA_SEED_TOKEN',
        'the web app finds a user only for its QA token holder',
      ),
    });

    const [error, found] = await safe(client.qa.getUser({ email: user.email }));

    if (error !== null) {
      throw new Error(formatQARequestError(error, { host: target.host, user }));
    }

    if (found === null) {
      throw new Error(`no account exists for ${user.email}`);
    }

    const [resetError, reset] = await safe(
      client.resetTestAccount({ accountID: found.id, keepsAvatars: !options.all }),
    );

    if (resetError !== null) {
      throw new Error(formatQARequestError(resetError, { host: target.host, user }));
    }

    if (options.all) {
      // the user goes last, because the web app resets only an account it can look up
      const removal = await client.qa.removeUser({ email: user.email });

      if (!removal.removed) {
        throw new Error(
          `deleted ${reset.avatars} avatar(s), but no account holds ${user.email} any more`,
        );
      }
    }

    const summary = options.all
      ? `removed ${user.email} with ${reset.avatars} avatar(s)`
      : `reset ${user.email}: ${reset.avatars} avatar(s) back at level 1`;

    console.log(summary);
  },
});

try {
  const ran = await runCommandLine(process.argv.slice(2), entry, { output: console });

  if (!ran) {
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`qa-reset: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

import { safe } from '@orpc/client';
import { createDB } from '@vers/db';
import { applyQAReset } from '@vers/qa-account/apply-qa-reset';
import { parseQAUser } from '@vers/qa-account/parse-qa-user';
import { runCommandLine } from '@vers/scripts';
import { define } from 'gunshi';
import { createQAClient } from '../create-qa-client';
import { env } from '../env';
import { formatQARequestError } from '../format-qa-request-error';
import { formatQAUserRefusal } from '../format-qa-user-refusal';
import { QA_RESET_ARGS } from '../qa-reset-args';
import { requireEnvVar } from '../require-env-var';
import { findOriginRefusal } from '../target/find-origin-refusal';
import { parseHostTarget } from '../target/parse-host-target';

const entry = define({
  name: 'qa-reset',
  description: "delete a QA account's activity history and avatar progress, or the whole account",
  args: QA_RESET_ARGS,
  run: async (ctx) => {
    const options = ctx.values;
    const parsed = parseQAUser(options.user);

    if (parsed.kind === 'refused') {
      throw new Error(formatQAUserRefusal(options.user, parsed.reason));
    }

    const user = parsed.user;
    const target = parseHostTarget('--origin', options.origin);
    const database = parseHostTarget('DATABASE_URL', env.DATABASE_URL);

    console.log(`target: ${target.host}, database ${database.host}`);

    const refusal = findOriginRefusal(target, options.yes);

    if (refusal !== null) {
      throw new Error(refusal);
    }

    if (!database.isLoopback && !options.yes) {
      throw new Error(`${database.host} is not a loopback host; pass --yes to reset on it`);
    }

    // the user and the avatars live in two stores, and a pair from two environments would reset
    // nothing and then delete the user
    if (target.isLoopback !== database.isLoopback) {
      throw new Error(
        `${target.host} and the database on ${database.host} belong to different environments`,
      );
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

    const db = createDB({ databaseURL: env.DATABASE_URL });

    try {
      const reset = await applyQAReset(db, { all: options.all, userID: found.id });

      if (options.all) {
        await client.qa.removeUser({ email: user.email });
      }

      const summary = options.all
        ? `removed ${user.email} with ${reset.avatars} avatar(s) and ${reset.activities} activities`
        : `reset ${user.email}: ${reset.activities} activities removed, ${reset.avatars} avatar(s) back at level 1`;

      console.log(summary);
    } finally {
      await db.destroy();
    }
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

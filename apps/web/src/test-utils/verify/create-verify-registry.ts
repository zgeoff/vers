import { Database } from 'bun:sqlite';
import { join } from 'node:path';
import { browser } from '@wringer/browser';
import { WringerError, createHostUploader, createWringer, local } from '@wringer/core';
import type { Wringer } from '@wringer/core';
import { http } from '@wringer/http';
import { z } from 'zod';
import { game } from './game/game';
import { gameServiceContract } from './game/game-service-contract';
import { readServedBuild } from './prod/read-served-build';
import { readLastEmail } from './read-last-email';
import { registerSimulator } from './register-simulator';
import { stackHealthEndpoints } from './stack-health-endpoints';

export interface VerifyRegistryOptions {
  readonly chromiumLauncher: string;
  readonly devtoolsPort: number;
}

const stackPath = join(import.meta.dir, 'local', 'run-local-stack.ts');
const fileRowSchema = z.record(z.string(), z.unknown());
const fileRowsSchema = z.strictObject({ rows: z.array(fileRowSchema) });
const stackCheckDataSchema = z.strictObject({ healthy: z.array(z.string()) });
const prodOrigin = 'https://versidle.com';
const testAccountEmail = 'live-agent@qa.versidle.com';
const testAccountPasswordEnv = 'VERS_TEST_ACCOUNT_PASSWORD';
const anonymousRPCPath = '/api/rpc/avatar/getAvatars';

const refusalHint =
  'This target refuses the command. Leave it undone, skip `done` for this feature, and report the command you needed.';

// The registry's name is not `vers`: gunshi reads a command group named like the program as the
// program itself.
export function createVerifyRegistry(options: VerifyRegistryOptions): Wringer {
  return registerSimulator(
    createWringer({ name: 'vers-verify' })
      .use(browser({ executablePath: options.chromiumLauncher, actionTimeoutMs: 15_000 }))
      .use(http({}))
      .use(game({ devtoolsPort: options.devtoolsPort }))
      .target('local', {
        mode: 'launch',
        access: 'read-write',

        // a fresh database, a signed-out browser and a stub mailbox: the evidence holds no
        // player's data
        evidence: 'upload',
        refusalHint,
        host: local(),
        launch: () => ({
          command: [process.execPath, stackPath],
          ready: (line) =>
            line['event'] === 'ready'
              ? Object.fromEntries(
                  Object.entries(line).flatMap(([key, value]) =>
                    key === 'event' ? [] : [[key, String(value)]],
                  ),
                )
              : null,
        }),
        drivers: {
          browser: () => ({}),
          http: () => ({ healthPath: '/health' }),
          game: () => ({}),
        },
      }),
  )
    .target('workshop', {
      mode: 'attach',
      access: 'read-write',
      evidence: 'local',
      host: local(),
    })
    .target('prod', {
      mode: 'attach',
      access: 'read-only',

      // the smoke reads sign in as nobody, so their evidence holds no player's data
      evidence: 'upload',
      refusalHint:
        'prod is the deployed game at versidle.com, and it is read-only. Leave the write undone, skip `done` for this feature, and report the write you needed.',
      host: local(),
      endpoints: () => ({ web: prodOrigin }),
      drivers: {
        browser: () => ({}),
        http: () => ({
          healthPath: '/health',

          // a read in all but method: an anonymous call answers the contract's typed UNAUTHORIZED
          readOnly: { allow: [{ method: 'POST', path: anonymousRPCPath }] },
        }),
        game: () => ({}),
      },
    })
    .target('live', {
      mode: 'attach',
      access: 'read-write',

      // it signs in to the test account alone, so its evidence holds no player's data
      evidence: 'upload',
      refusalHint,
      host: local(),
      endpoints: () => ({ web: prodOrigin }),
      drivers: {
        browser: () => ({}),
        http: () => ({ healthPath: '/health' }),
        game: () => ({}),
      },
    })
    .secret(testAccountPasswordEnv)
    .action({
      name: 'sign-in',
      summary: `Sign in as ${testAccountEmail}, the lasting test account, and open /play. The password comes from ${testAccountPasswordEnv}`,
      effect: 'write',
      targets: ['live', 'local'],
      input: z.strictObject({}),
      data: z.strictObject({ url: z.string(), tookOver: z.boolean() }),
      timeoutMs: 60_000,
      run: (_input, ctx) => {
        const password = process.env[testAccountPasswordEnv] ?? '';

        if (password === '') {
          throw new WringerError('usage', {
            message: `${testAccountPasswordEnv} is not set.`,
            hint: 'Set it for this one command, as "Drive this app" in the verify skill says.',
          });
        }

        return ctx.drivers.game.signIn({ email: testAccountEmail, password });
      },
    })
    .action({
      name: 'read-email',
      summary:
        'Read the code, or the path of the link, in the last email the Resend stub captured for --to, waiting up to 20 s for it. With --kind, wait until the last email is of that kind',
      effect: 'read',
      targets: ['local'],
      input: z.strictObject({
        to: z.email(),
        kind: z.enum(['any', 'welcome', 'reset-password', 'change-email']).default('any'),
      }),
      data: z.strictObject({
        subject: z.string(),
        code: z.string().nullable(),
        path: z.string().nullable(),
      }),
      timeoutMs: 30_000,
      run: (input, ctx) =>
        readLastEmail(String(ctx.endpoints['resend']), input.to, input.kind, ctx.signal),
    })
    .action({
      name: 'load-page',
      targets: ['live', 'local', 'prod'],
      summary:
        'Load --path in the browser, wait until its network is idle, and list each console error and uncaught page error it raised',
      effect: 'read',
      input: gameServiceContract.loadPage.args,
      data: gameServiceContract.loadPage.result,
      timeoutMs: 30_000,
      run: (input, ctx) => ctx.drivers.game.loadPage(input),
    })
    .action({
      name: 'set-network',
      summary:
        "Cut the network for the browser's page and its workers (--network offline), or bring it back (--network online)",
      effect: 'write',
      targets: ['live', 'local'],
      input: z.strictObject({ network: z.enum(['offline', 'online']) }),
      data: z.strictObject({ network: z.enum(['offline', 'online']), workers: z.number().int() }),
      run: (input, ctx) => ctx.drivers.game.setNetwork(input),
    })
    .action({
      name: 'second-device-sign-in',
      summary:
        'Sign in on a second device, a new browser context each time, confirm the takeover the sign-in asks for, and open /play',
      effect: 'write',
      targets: ['local'],
      input: z.strictObject({ email: z.email(), password: z.string().min(1) }),
      data: z.strictObject({ url: z.string(), tookOver: z.boolean() }),
      timeoutMs: 60_000,
      run: (input, ctx) => ctx.drivers.game.signInSecond(input),
    })
    .action({
      name: 'second-device-click',
      summary: 'Click the element with --role and the exact --name on the second device',
      effect: 'write',
      targets: ['local'],
      input: z.strictObject({ role: z.string().min(1), name: z.string() }),
      data: z.strictObject({ url: z.string() }),
      run: (input, ctx) => ctx.drivers.game.clickSecond(input),
    })
    .action({
      name: 'second-device-snapshot',
      summary: "Print the second device's page as an accessibility tree",
      effect: 'read',
      input: z.strictObject({}),
      data: z.strictObject({ url: z.string(), snapshot: z.string() }),
      run: (_input, ctx) => ctx.drivers.game.snapshotSecond(),
    })
    .action({
      name: 'query-file',
      summary:
        "Read one --service's SQLite file with one SQL --query: accounts for users and sessions, game for avatars, fights and items, or features for each feature's rows",
      effect: 'read',
      targets: ['local'],
      input: z.strictObject({
        service: z.enum(['accounts', 'features', 'game']),
        query: z.string().min(1),
      }),
      data: fileRowsSchema,
      run: (input, ctx) => {
        using file = new Database(String(ctx.endpoints[`${input.service}File`]), {
          readonly: true,
        });

        const rows = file.query(input.query).all();

        return Promise.resolve(fileRowsSchema.parse({ rows }));
      },
    })
    .check({
      name: 'stack',
      targets: ['local'],
      input: z.strictObject({}),
      data: stackCheckDataSchema,
      timeoutMs: 15_000,
      run: async (_input, ctx) => {
        const healthy: Array<string> = [];

        for (const name of stackHealthEndpoints) {
          const response = await fetch(`${ctx.endpoints[name] ?? ''}/health`, {
            signal: ctx.signal,
          }).catch(() => null);

          if (response?.ok !== true) {
            throw new WringerError('check-failed', {
              message: `${name} does not answer /health`,
              hint: 'Read the run log, then run `bun verify up --restart` and `bun verify doctor`.',
            });
          }

          healthy.push(name);
        }

        return { healthy };
      },
    })
    .check({
      name: 'served-build',
      targets: ['live', 'prod'],
      input: z.strictObject({}),
      data: z.strictObject({ served: z.string(), main: z.string() }),
      timeoutMs: 30_000,
      run: (_input, ctx) => readServedBuild(ctx.drivers.http),
    })

    .feature(
      {
        name: 'landing-page',
        area: 'Public site',
        summary:
          'See the landing page signed out, with the health endpoint and the services behind it answering',
      },
      {
        name: 'signup',
        area: 'Account',
        summary: 'Sign up with an emailed code, fill in the profile, and open the game signed in',
      },
      {
        name: 'sign-in',
        area: 'Account',
        summary:
          "Log in, log out, and reset a forgotten password from the emailed link (can't be driven: 2FA at login, no command makes an authenticator code)",
      },
      {
        name: 'app-sign-in',
        area: 'Account',
        summary:
          "Sign in to the desktop app from the browser, which signs the browser out (can't be driven: the app's own half, which isn't built)",
      },
      {
        name: 'account-settings',
        area: 'Account',
        summary:
          "See the account on its own page, and change its email or password (can't be driven: enabling 2FA, no command makes an authenticator code)",
      },
      {
        name: 'avatar-roster',
        area: 'Play',
        summary:
          'Create avatars in either economy mode, switch the active one, and see its level and XP',
      },
      {
        name: 'fight',
        area: 'Play',
        summary:
          'Start a fight from a node on the map, win or leave it, and see the XP that the game pays',
      },
      {
        name: 'gear',
        area: 'Play',
        summary:
          'See what the player owns in the stash, put gear on or take it off, choose a skill, and wear a readied item offline',
      },
      {
        name: 'menu-pages',
        area: 'Play',
        summary:
          "Open a feature's page from its button in the menu, and agree before goods leave the avatar, such as a sale",
      },
      {
        name: 'offline-play',
        area: 'Play',
        summary:
          'Play with the network cut, and see the game take and pay the play once the network returns',
      },
      {
        name: 'device-takeover',
        area: 'Play',
        summary: 'Sign in on a second device while an avatar fights, and see the first one stop',
      },
      {
        name: 'simulator',
        area: 'Play',
        summary: 'Play a fight in the simulator and check what survives an interruption',
      },
      {
        name: 'workshop-fights',
        area: 'Workshop',
        summary: 'Play a build, compare two sets of fights on the same seeds and explain one fight',
      },
    )
    .hook(
      'upload',
      createHostUploader({ urlEnv: 'CLOUD_FILES_URL', tokenEnv: 'CLOUD_FILES_TOKEN' }),
    )
    .build();
}

import { expect, test } from 'bun:test';
import { implement } from '@orpc/server';
import { RPCHandler } from '@orpc/server/message-port';
import { acceptProgramPages, openProgramPort } from '@vers/link-worker';
import { createFakeClock, runClockUntil } from '@zgeoff/testing/clock';
import { appContract } from '../app-calls/app-contract';
import { createAppLink } from './create-app-link';

// a page whose program a test starts and ends
function setupTest() {
  const clock = createFakeClock();
  const link = createAppLink(clock);

  // starts the next program, which gives this answer to each call
  const startProgram = (answer: () => boolean | Promise<boolean>) => {
    const program = acceptProgramPages(
      (line) => {
        queueMicrotask(() => {
          page.receive(line);
        });
      },
      (ports) => {
        const os = implement(appContract);
        const router = { signIn: os.signIn.handler(answer) };

        new RPCHandler(router).upgrade(ports.app);
      },
    );

    const page = openProgramPort((line) => {
      queueMicrotask(() => {
        program.receive(line);
      });
    });

    link.connect(page.app);

    return page.close;
  };

  return {
    clock,
    link,
    startProgram,

    // starts a program that hears one call and never answers it
    startSilentProgram: () => {
      const heard = Promise.withResolvers<null>();

      const end = startProgram(() => {
        heard.resolve(null);

        return Promise.withResolvers<boolean>().promise;
      });

      return { heard: heard.promise, end };
    },
  };
}

test('it holds a call until a program runs', async () => {
  const ctx = setupTest();
  const asked = ctx.link.ask((app) => app.signIn(), false);

  ctx.startProgram(() => true);

  const answer = await asked;

  expect(answer).toBeTrue();
});

test('it answers the fallback when the program ends first', async () => {
  const ctx = setupTest();
  const program = ctx.startSilentProgram();
  const asked = ctx.link.ask((app) => app.signIn(), true);

  await program.heard;

  program.end();

  const answer = await asked;

  expect(answer).toBeTrue();
});

test('it asks the next program when the last one ended first', async () => {
  const ctx = setupTest();
  const program = ctx.startSilentProgram();
  const answers: Array<boolean> = [];

  const ask = async () => {
    const answer = await ctx.link.askUntilAnswered((app) => app.signIn());

    answers.push(answer);
  };

  const asked = ask();

  await program.heard;

  program.end();
  ctx.startProgram(() => true);

  await runClockUntil(ctx.clock, () => answers.length > 0, { maxMs: 10_000 });
  await asked;

  expect(answers).toStrictEqual([true]);
});

test('#ask fails for a call that the program refuses', async () => {
  const ctx = setupTest();

  ctx.startProgram(() => {
    throw new Error('broken');
  });

  await expect(ctx.link.ask((app) => app.signIn(), false)).rejects.toThrow();
});

test('#askUntilAnswered fails for a call that the program refuses', async () => {
  const ctx = setupTest();

  ctx.startProgram(() => {
    throw new Error('broken');
  });

  await expect(ctx.link.askUntilAnswered((app) => app.signIn())).rejects.toThrow();
});

import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { test } from './test';

test('both workers answer after one visit with the network off', async ({ page, context }) => {
  const errors: Array<string> = [];

  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');

  await expect(page.getByRole('status')).toHaveText('Game and features ready');

  await context.setOffline(true);
  await page.reload();

  await expect(page.getByRole('status')).toHaveText('Game and features ready');

  const online = await page.evaluate(() => navigator.onLine);

  expect(online).toBe(false);
  expect(errors).toStrictEqual([]);
});

test('the page replaces a features worker that never answers', async ({ page }) => {
  await page.clock.install();

  await breakWorkers(page, { service: 'features', script: '', count: 1 });

  await page.goto('/');

  await expect
    .poll(async () => {
      await page.clock.fastForward(10_000);

      return page.evaluate(() => sessionStorage.getItem('features workers'));
    })
    .toBe('2');

  await expect(page.getByRole('status')).toHaveText('Game and features ready');
});

test('the game is ready alone when no features worker can start', async ({ page }) => {
  const script = 'await Promise.reject(new Error("broken"))';

  await breakWorkers(page, { service: 'features', script, count: 100 });

  await page.goto('/');

  await expect(page.getByRole('status')).toHaveText(/^Game ready, features unavailable: .*broken/u);
});

test('the page says why when the game worker fails to start', async ({ page }) => {
  const script = 'await Promise.reject(new Error("broken"))';

  await breakWorkers(page, { service: 'game', script, count: 1 });

  await page.goto('/');

  await expect(page.getByRole('status')).toHaveText(/^The game could not start: .*broken/u);
});

test('both workers keep the saved account after the browser reloads', async ({ page }) => {
  await page.route('**/workers-test.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  );

  await page.goto('/workers-test.html');

  const made = await callWorkers(page, true);

  await page.reload();

  const kept = await callWorkers(page, false);

  expect(made).toMatchObject({
    avatars: { kind: 'answered', answer: [{ name: 'Heron' }] },
    owner: { kind: 'answered', answer: { kind: 'found', accountID: made.accountID } },
    unlisted: { kind: 'answered', answer: { kind: 'no-such-call' } },
  });

  expect(kept).toStrictEqual(made);
});

test('the browser engine passes the shared file contract and reopens a checkpoint', async ({
  page,
}) => {
  // A new Playwright context with a blank document never registers the app service worker.
  await page.route('**/sqlite-test.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  );

  await page.goto('/sqlite-test.html');

  const answer = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const worker = new Worker('/sqlite-worker.js', { type: 'module' });

        worker.addEventListener('message', (event: MessageEvent<string>) => {
          resolve(event.data);

          worker.terminate();
        });

        worker.addEventListener('error', (event) => {
          reject(new Error(event.message));
        });
      }),
  );

  expect(answer).toBe('passed');
});

interface BrokenWorkers {
  readonly service: 'game' | 'features';
  readonly script: string;
  readonly count: number;
}

function breakWorkers(page: Page, workers: BrokenWorkers) {
  return page.addInitScript((broken) => {
    let opened = 0;

    globalThis.Worker = new Proxy(globalThis.Worker, {
      construct: (RealWorker, args: [string, WorkerOptions]) => {
        const [url, options] = args;

        if (!url.includes(`${broken.service}-worker`)) {
          return new RealWorker(url, options);
        }

        opened += 1;

        sessionStorage.setItem(`${broken.service} workers`, String(opened));

        if (opened > broken.count) {
          return new RealWorker(url, options);
        }

        const source = new Blob([broken.script], { type: 'text/javascript' });

        return new RealWorker(URL.createObjectURL(source), options);
      },
    });
  }, workers);
}

function callWorkers(page: Page, makesAvatar: boolean) {
  return page.evaluate(async (makes) => {
    interface Reply {
      readonly answer: ReadonlyArray<{ readonly avatarID: string }>;
    }

    const failed = Promise.withResolvers<never>();

    const peers = new MessageChannel();

    const start = (service: string, ports: ReadonlyArray<MessagePort>) => {
      const worker = new Worker(`/${service}-worker.js`, { type: 'module' });
      const channel = new MessageChannel();

      worker.addEventListener('error', (event) => {
        failed.reject(new Error(event.message));
      });

      channel.port1.start();
      worker.postMessage({ kind: 'start' }, [channel.port2, ...ports]);

      return channel.port1;
    };

    const call = (port: MessagePort, name: string, args: ReadonlyArray<unknown>) => {
      const reply = Promise.withResolvers<Reply>();

      port.addEventListener(
        'message',
        (event: MessageEvent<Reply>) => {
          reply.resolve(event.data);
        },
        { once: true },
      );

      port.postMessage({ kind: 'call', id: 1, name, args });

      return Promise.race([reply.promise, failed.promise]);
    };

    const game = start('game', []);
    const features = start('features', [peers.port2]);

    game.postMessage({ kind: 'features-port' }, [peers.port1]);

    if (makes) {
      await call(game, 'createAvatar', [
        { name: 'Heron', way: 'self-found', requestID: 'request-1' },
      ]);
    }

    const avatars = await call(game, 'listAvatars', []);

    const avatarID = avatars.answer[0]?.avatarID;

    const unlisted = await call(features, 'call', [
      { feature: 'unlisted', name: 'read', avatarID, input: null },
    ]);

    const direct = new MessageChannel();

    const account = Promise.withResolvers<string>();

    direct.port1.addEventListener(
      'message',
      (event: MessageEvent<{ readonly accountID: string }>) => {
        account.resolve(event.data.accountID);
      },
      { once: true },
    );

    direct.port1.start();
    game.postMessage({ kind: 'features-port' }, [direct.port2]);

    const accountID = await Promise.race([account.promise, failed.promise]);
    const owner = await call(direct.port1, 'readAccountID', [avatarID]);

    return { accountID, avatars, owner, unlisted };
  }, makesAvatar);
}

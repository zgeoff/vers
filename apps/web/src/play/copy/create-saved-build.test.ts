import { expect, test } from 'bun:test';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createSavedBuild } from './create-saved-build';

function setupTest() {
  const clock = createFakeClock();

  const saved = new Map<string, Map<string, Response>>([['another-app', new Map()]]);

  const files = new Map([
    ['/play', '<html>'],
    ['/play/assets/a.js', 'a()'],
  ]);

  let send = (request: Request, _init?: RequestInit): Promise<Response> => {
    const file = files.get(new URL(request.url).pathname);

    return Promise.resolve(new Response(file ?? null, { status: file === undefined ? 404 : 200 }));
  };

  const sets = {
    readNames: () => Promise.resolve([...saved.keys()]),
    remove: (name: string) => Promise.resolve(saved.delete(name)),
    open: (name: string) => {
      const set = saved.get(name) ?? new Map<string, Response>();

      saved.set(name, set);

      return Promise.resolve({
        match: (url: string) => Promise.resolve(set.get(url)?.clone()),
        put: (url: string, answer: Response) => {
          set.set(url, answer);

          return Promise.resolve();
        },
        addAll: async (urls: Array<string>) => {
          for (const url of urls) {
            const answer = await send(new Request(url));

            if (!answer.ok) {
              throw new TypeError('A file is missing');
            }

            set.set(url, answer);
          }
        },
      });
    },
  };

  const createBuild = (id: string, page = '<html>') =>
    createSavedBuild({
      build: {
        id,
        pageHash: new Bun.CryptoHasher('sha256').update(page).digest('hex'),
        files: ['/play/assets/a.js'],
      },
      sets,
      clock,
      origin: 'https://example.test',
      send: (request, init) => send(request, init),
    });

  return {
    clock,
    files,
    createBuild,
    readNames: () => [...saved.keys()],
    setServer: (next: typeof send) => {
      send = next;
    },
    openPage: (path: string) => {
      const request = new Request(`https://example.test${path}`);

      // only a browser can make a request of this kind
      Object.defineProperty(request, 'mode', { value: 'navigate' });

      return request;
    },
  };
}

test('it opens the saved page and its files with no connection', async () => {
  const ctx = setupTest();
  const build = ctx.createBuild('one');

  await build.write();

  ctx.setServer(() => Promise.reject(new TypeError('no connection')));

  const page = await build.answer(ctx.openPage('/play/explore'));
  const file = await build.answer(new Request(`https://example.test/play/assets/a.js`));

  await expect(Promise.all([page?.text(), file?.text()])).resolves.toStrictEqual(['<html>', 'a()']);
});

test('it gives the server’s page while the server answers', async () => {
  const ctx = setupTest();
  const build = ctx.createBuild('one');

  await build.write();

  ctx.files.set('/play', '<html>newer');

  const page = await build.answer(ctx.openPage('/play'));

  await expect(page?.text()).resolves.toBe('<html>newer');
});

test('it opens the saved page once a server has taken 5 seconds', async () => {
  const ctx = setupTest();
  const build = ctx.createBuild('one');

  await build.write();

  ctx.setServer(
    (_request, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('stopped', 'AbortError'));
        });
      }),
  );

  const answer = build.answer(ctx.openPage('/play'));

  ctx.clock.advance(5000);

  const page = await answer;

  await expect(page?.text()).resolves.toBe('<html>');
});

test('it opens the saved page when the server fails', async () => {
  const ctx = setupTest();
  const build = ctx.createBuild('one');

  await build.write();

  ctx.setServer(() => Promise.resolve(new Response('broken', { status: 502 })));

  const page = await build.answer(ctx.openPage('/play'));

  await expect(page?.text()).resolves.toBe('<html>');
});

test('it refuses to save a set whose page comes from another build', async () => {
  const ctx = setupTest();
  const build = ctx.createBuild('one', '<html>older');

  await expect(build.write()).rejects.toThrow('another build');
});

test('it refuses to save a set with a file missing', async () => {
  const ctx = setupTest();
  const build = ctx.createBuild('one');

  ctx.files.delete('/play/assets/a.js');

  await expect(build.write()).rejects.toThrow();
});

test('it removes the sets of other builds, and nothing of another app', async () => {
  const ctx = setupTest();
  const older = ctx.createBuild('one');
  const newer = ctx.createBuild('two');

  await older.write();
  await newer.write();
  await newer.removeOthers();

  expect(ctx.readNames()).toStrictEqual(['another-app', 'vers-play-two']);
});

test.each([
  ['a call to a server', '/api/game/deliver', 'GET', 'https://example.test'],
  ['the rest of the site', '/player', 'GET', 'https://example.test'],
  ['a request that writes', '/play', 'POST', 'https://example.test'],
  ['another site', '/play', 'GET', 'https://other.test'],
])('it leaves %s alone', (_name, path, method, origin) => {
  const ctx = setupTest();
  const build = ctx.createBuild('one');

  expect(build.answer(new Request(`${origin}${path}`, { method }))).toBeNull();
});

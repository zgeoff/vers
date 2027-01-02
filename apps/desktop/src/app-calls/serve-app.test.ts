import { expect, test } from 'bun:test';
import type { SaveDownload, SaveLoad } from '@vers/device-contract';
import { acceptProgramPages, openProgramPort } from '@vers/link-worker';
import { createFakeClock } from '@zgeoff/testing/clock';
import { createAppLink } from '../page/create-app-link';
import { createAppState } from './create-app-state';
import { serveApp } from './serve-app';

// the page's own calls, over the lines that the window carries
function setupTest() {
  const heard: Array<unknown> = [];
  const state = createAppState({ trouble: null, signInID: null, hasUpdate: false });
  const site = { isReached: true };

  const saves: { download: SaveDownload<Blob>; load: SaveLoad } = {
    download: { kind: 'ready', file: new Blob(['a save']) },
    load: { kind: 'loaded' },
  };

  let hasSave = true;

  const program = acceptProgramPages(
    (line) => {
      queueMicrotask(() => {
        page.receive(line);
      });
    },
    (ports) => {
      serveApp(ports.app, {
        settings: {
          readAll: () => ({ sound: 'off' }),
          write: (key, value) => {
            if (key === 'no-room') {
              throw new Error('The disk is full');
            }

            heard.push([key, value]);
          },
        },
        watchState: state.watch,
        probeSite: () => Promise.resolve(site.isReached),
        openSignIn: () => {
          heard.push('opened the sign-in');
        },
        openAccount: () => {
          heard.push('opened the account');
        },
        endSession: (accountID) => Promise.resolve(accountID === 'ada'),
        findLocalSave: () =>
          hasSave
            ? Promise.resolve({
                download: () => Promise.resolve(saves.download),
                load: async (file) => {
                  const text = await file.text();

                  heard.push(text);

                  return saves.load;
                },
              })
            : null,
        writeDownload: async (file) => {
          const text = await file.text();

          heard.push(text);
        },
        installUpdate: () => {
          heard.push('chose the newer build');

          return Promise.resolve(true);
        },
        wake: () => {
          heard.push('woke');
        },
        sendEvent: (event) => {
          heard.push(event);
        },
        recordFault: (fault) => {
          heard.push(fault);
        },
      });
    },
  );

  const link = createAppLink(createFakeClock());

  const page = openProgramPort((line) => {
    queueMicrotask(() => {
      program.receive(line);
    });
  });

  link.connect(page.app);

  return {
    heard,
    state,
    site,
    saves,
    link,
    playAccount: () => {
      hasSave = false;
    },
  };
}

test('it gives the settings and takes each change', async () => {
  const ctx = setupTest();

  const settings = await ctx.link.askUntilAnswered((app) => app.readSettings());

  await ctx.link.askUntilAnswered((app) => app.writeSetting({ key: 'sound', value: null }));

  expect([settings, ctx.heard]).toStrictEqual([{ sound: 'off' }, [['sound', null]]]);
});

test('it reports a call that fails here, and fails it for the page', async () => {
  const ctx = setupTest();
  const asked = ctx.link.ask((app) => app.writeSetting({ key: 'no-room', value: 'on' }), undefined);

  await expect(asked).rejects.toThrow();

  expect(ctx.heard).toStrictEqual([new Error('The disk is full')]);
});

test('it opens the pages of the site in the system’s browser', async () => {
  const ctx = setupTest();

  const signIn = await ctx.link.ask((app) => app.signIn(), false);
  const account = await ctx.link.ask((app) => app.openAccount(), false);

  expect([signIn, account, ctx.heard]).toStrictEqual([
    true,
    true,
    ['opened the sign-in', 'opened the account'],
  ]);
});

test('it opens nothing while the site gives no answer', async () => {
  const ctx = setupTest();

  ctx.site.isReached = false;

  const answer = await ctx.link.ask((app) => app.signIn(), true);

  expect([answer, ctx.heard]).toStrictEqual([false, []]);
});

test('it writes a download, and says when there is no file', async () => {
  const ctx = setupTest();

  const first = await ctx.link.ask((app) => app.downloadSave(), false);

  ctx.saves.download = { kind: 'refused' };

  const second = await ctx.link.ask((app) => app.downloadSave(), true);

  expect([first, second, ctx.heard]).toStrictEqual([true, false, ['a save']]);
});

test('it loads the bytes of the file that the page chose', async () => {
  const ctx = setupTest();

  const answer = await ctx.link.ask((app) => app.loadSave(new Blob(['another save'])), null);

  expect([answer, ctx.heard]).toStrictEqual([{ kind: 'loaded' }, ['another save']]);
});

test('it has no file for the avatars of an account', async () => {
  const ctx = setupTest();

  ctx.playAccount();

  const download = await ctx.link.ask((app) => app.downloadSave(), true);
  const load = await ctx.link.ask((app) => app.loadSave(new Blob(['a save'])), null);

  expect([download, load]).toStrictEqual([false, { kind: 'refused', why: 'cannot-open' }]);
});

test('it installs the newer build that the page asks for', async () => {
  const ctx = setupTest();

  const answer = await ctx.link.ask((app) => app.installUpdate(), false);

  expect([answer, ctx.heard]).toStrictEqual([true, ['chose the newer build']]);
});

test('it passes on an event and a fault of the page', async () => {
  const ctx = setupTest();
  const event = { name: 'session_started', properties: {} } as const;

  await ctx.link.ask((app) => app.recordEvent(event), undefined);

  await ctx.link.ask(
    (app) => app.recordFault({ message: 'no texture', stack: 'at the map' }),
    undefined,
  );

  expect(ctx.heard).toStrictEqual([
    event,
    expect.objectContaining({ message: 'no texture', stack: 'at the map' }),
  ]);
});

test('it tells the page of each change', async () => {
  const ctx = setupTest();
  const seen = Promise.withResolvers<unknown>();

  const following = ctx.link.follow((state) => {
    if (state.signInID === null) {
      ctx.state.write({ signInID: 'first' });
    } else {
      seen.resolve(state);
    }
  });

  const state = await Promise.race([seen.promise, following]);

  expect(state).toStrictEqual({ trouble: null, signInID: 'first', hasUpdate: false });
});

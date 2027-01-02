import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readToyNames } from './read-toy-names';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'toy-names-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };

  return { root, write };
}

test('it finds a toy or an effect that the core, an app or another toy names', async () => {
  const ctx = setupTest();

  ctx.write('apps/desktop/src/start.ts', "import '@vers/stall-contract';");
  ctx.write('apps/web/src/components/auth-layout.tsx', "const back = '/stall';");
  ctx.write('apps/web/src/lib/auth/get-login-path.ts', "const back = '/stall';");
  ctx.write('apps/web/src/routes/login.tsx', "const back = '/stall';");
  ctx.write('apps/web/src/server/middleware.ts', "const open = ['/stall'];");
  ctx.write('modules/play/src/load.mts', "export const stream = 'stall';");
  ctx.write('modules/play/src/pay.ts', "if (report.stream === 'stall') pay();");
  ctx.write('modules/play/src/pay.generated.ts', "export const stream = 'stall';");
  ctx.write('modules/stall/src/index.ts', "if (report.stream === 'quests') pay();");
  ctx.write('modules/game-client/src/stall/index.tsx', "import '@vers/quests-contract';");
  ctx.write('modules/fight/src/loop.ts', 'if (stats.has("venom/chance")) poison();');
  ctx.write('services/game/src/start.ts', '// the stall pays this');

  const named = await readToyNames(ctx.root, {
    names: ['stall', 'quests', 'venom'],
    effects: ['venom'],
    kinds: [],
    lists: [],
  });

  expect(named).toStrictEqual([
    { path: 'apps/desktop/src/start.ts', name: 'stall' },
    { path: 'apps/web/src/components/auth-layout.tsx', name: 'stall' },
    { path: 'apps/web/src/lib/auth/get-login-path.ts', name: 'stall' },
    { path: 'apps/web/src/routes/login.tsx', name: 'stall' },
    { path: 'apps/web/src/server/middleware.ts', name: 'stall' },
    { path: 'modules/fight/src/loop.ts', name: 'venom' },
    { path: 'modules/game-client/src/stall/index.tsx', name: 'quests' },
    { path: 'modules/play/src/load.mts', name: 'stall' },
    { path: 'modules/play/src/pay.generated.ts', name: 'stall' },
    { path: 'modules/play/src/pay.ts', name: 'stall' },
    { path: 'modules/stall/src/index.ts', name: 'quests' },
    { path: 'services/game/src/start.ts', name: 'stall' },
  ]);
});

test.each([
  'openDropJournal()',
  'createDropJournal()',
  'dropJournal.read()',
  'DROP_JOURNAL',
  'drop_journal',
  "'drop-journal/opened'",
])('it finds a name of two words in %s', async (source) => {
  const ctx = setupTest();

  ctx.write('modules/play/src/index.ts', source);

  const named = await readToyNames(ctx.root, {
    names: ['drop-journal'],
    effects: ['venom'],
    kinds: [],
    lists: [],
  });

  expect(named).toStrictEqual([{ path: 'modules/play/src/index.ts', name: 'drop-journal' }]);
});

test.each(['workshop', 'WORKSHOP_URL', 'shopping', 'Workshop', 'bishops'])(
  'it takes %s for another word than shop',
  async (source) => {
    const ctx = setupTest();

    ctx.write('modules/play/src/index.ts', source);

    const named = await readToyNames(ctx.root, {
      names: ['shop'],
      effects: ['venom'],
      kinds: [],
      lists: [],
    });

    expect(named).toStrictEqual([]);
  },
);

test('it finds a kind of fight that the game client names, and lets the rest of the repo name it', async () => {
  const ctx = setupTest();

  ctx.write('modules/game-client/src/live/fight/format-end.ts', "if (kind === 'siege') end();");
  ctx.write('modules/game-client/src/live/fight/format-end.test.ts', "const kind = 'siege';");
  ctx.write('modules/fight/src/encounters/siege/index.ts', "export const kind = 'siege';");
  ctx.write('apps/workshop-web/src/page.tsx', "const kind = 'siege';");

  const named = await readToyNames(ctx.root, {
    names: [],
    effects: [],
    kinds: ['siege'],
    lists: [],
  });

  expect(named).toStrictEqual([
    { path: 'modules/game-client/src/live/fight/format-end.ts', name: 'siege' },
  ]);
});

test('it finds a toy that a browser or a window test of the rest of the game presses', async () => {
  const ctx = setupTest();

  ctx.write('apps/web/e2e/start-home.test.ts', "await page.goto('/play/stall');");
  ctx.write('testing/device-suite/e2e/journey-page.test.ts', "await openScreen(page, 'Stall');");
  ctx.write('testing/device-suite/e2e/quests/journey-hunt.test.ts', "await press('Stall');");
  ctx.write('testing/device-suite/window/play-in-window.ts', "await window.press('Stall');");
  ctx.write('testing/device-suite/window/stall/play-sale.ts', "await window.press('Stall');");
  ctx.write('testing/device-browser-test/e2e/stall/sale.spec.ts', "await press('Stall');");
  ctx.write('testing/device-suite/e2e/effect-venom/journey-venom.test.ts', "find('Venom');");
  ctx.write('testing/device-suite/e2e/venom/journey-venom.test.ts', "find('Venom');");

  const named = await readToyNames(ctx.root, {
    names: ['stall', 'venom'],
    effects: ['venom'],
    kinds: [],
    lists: [],
  });

  expect(named).toStrictEqual([
    { path: 'apps/web/e2e/start-home.test.ts', name: 'stall' },
    { path: 'testing/device-browser-test/e2e/stall/sale.spec.ts', name: 'stall' },
    { path: 'testing/device-suite/e2e/journey-page.test.ts', name: 'stall' },
    { path: 'testing/device-suite/e2e/quests/journey-hunt.test.ts', name: 'stall' },
    { path: 'testing/device-suite/e2e/venom/journey-venom.test.ts', name: 'venom' },
    { path: 'testing/device-suite/window/play-in-window.ts', name: 'stall' },
    { path: 'testing/device-suite/window/stall/play-sale.ts', name: 'stall' },
  ]);
});

test("it leaves a toy's own folders, lists and tests alone", async () => {
  const ctx = setupTest();

  for (const path of [
    'testing/device-suite/e2e/stall/journey-sale.test.ts',
    'testing/foundation/src/start-services.ts',
    'modules/stall/src/index.ts',
    'modules/stall-and-quests/src/index.ts',
    'modules/game-client/src/stall/index.tsx',
    'libs/stall-contract/src/index.ts',
    'services/features/src/features.generated.ts',
    'modules/play/src/pay.test.ts',
    'modules/play/src/test-utils/build-pay.ts',
  ]) {
    ctx.write(path, 'export const stall = 1;');
  }

  const named = await readToyNames(ctx.root, {
    names: ['stall'],
    effects: ['venom'],
    kinds: [],
    lists: ['services/features/src/features.generated.ts'],
  });

  expect(named).toStrictEqual([]);
});

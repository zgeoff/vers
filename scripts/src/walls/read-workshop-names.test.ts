import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readWorkshopNames } from './read-workshop-names';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'workshop-names-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };

  return { root, write };
}

test('it finds a planted ./workshop export, and every other use of the name in game code', async () => {
  const ctx = setupTest();

  ctx.write('modules/rules/package.json', '{"exports":{"./workshop":"./src/samples.ts"}}');
  ctx.write('modules/rules/src/samples.ts', 'export const startWorkshopStage = 1;');
  ctx.write('modules/rules/chains/workshop.json', '{}');
  ctx.write('services/game/src/workshop/index.ts', 'export {};');
  ctx.write('libs/core/math/src/index.ts', '// the workshop calls this');
  ctx.write('services/game/.env.example', 'WORKSHOP_URL=');
  ctx.write('apps/operator-cli/src/read-game.ts', "const url = env['WORKSHOP_GAME_URL'];");
  ctx.write('testing/foundation/src/check-tools.ts', "runScript(['workshop', 'content']);");
  ctx.write('adapters/game-http/src/index.ts', '// the workshop calls this');
  ctx.write('modules/play/src/index.ts', 'export {};');

  const named = await readWorkshopNames(ctx.root);

  expect(named).toStrictEqual([
    'adapters/game-http/src/index.ts',
    'apps/operator-cli/src/read-game.ts',
    'libs/core/math/src/index.ts',
    'modules/rules/chains/workshop.json',
    'modules/rules/package.json',
    'modules/rules/src/samples.ts',
    'services/game/.env.example',
    'services/game/src/workshop/index.ts',
    'testing/foundation/src/check-tools.ts',
  ]);
});

test("it leaves the workshop's own packages, the installed ones and the list of bun verify alone", async () => {
  const ctx = setupTest();

  ctx.write('modules/workshop/src/index.ts', 'export const workshop = 1;');
  ctx.write('libs/workshop-contract/package.json', '{"name":"@vers/workshop-contract"}');
  ctx.write('apps/workshop-cli/src/main.ts', 'export const workshop = 1;');
  ctx.write('apps/web/src/test-utils/verify/create-verify-registry.ts', ".target('workshop')");
  ctx.write('apps/workshop-web/src/page/main.tsx', 'export const workshop = 1;');
  ctx.write('adapters/drafts-disk/src/index.ts', '// the drafts of the workshop');
  ctx.write('modules/play/node_modules/tool/index.js', '// workshop');

  const named = await readWorkshopNames(ctx.root);

  expect(named).toStrictEqual([]);
});

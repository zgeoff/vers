import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { readCallFaults } from './read-call-faults';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'call-faults-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (path: string, source: string) => {
    const file = join(root, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, source);
  };

  write(
    'tsconfig.foundation.json',
    JSON.stringify({
      compilerOptions: { strict: true, types: [], module: 'preserve', target: 'esnext' },
      include: ['modules', 'libs'],
    }),
  );

  for (const folder of ['device', 'play', 'fight']) {
    write(`modules/${folder}/src/index.ts`, 'export {}');
  }

  for (const name of ['accounts', 'game', 'feature']) {
    write(`libs/${name}-contract/src/contract.ts`, 'export const contract = {};');
  }

  const repo = join(import.meta.dir, '../../..');

  mkdirSync(join(root, 'node_modules/@orpc'), { recursive: true });
  symlinkSync(join(repo, 'libs/game-contract/node_modules/zod'), join(root, 'node_modules/zod'));

  symlinkSync(
    join(repo, 'libs/game-contract/node_modules/@orpc/contract'),
    join(root, 'node_modules/@orpc/contract'),
  );

  return { root, write };
}

test('it refuses structural copies of stored state in a call', async () => {
  const ctx = setupTest();

  const folders = {
    play: `interface Base{ extra?:number };export interface Item extends Base { base:string; affixes:readonly Affix[] };export type Affix={roll:number};export interface PlayerCalls { send:(input:{items:readonly {base:string;affixes:Affix[]}[]})=>Promise<void>; sendAnything:(input:{stuff:unknown})=>void; save:(input:{id:string;version:number})=>void; }`,
    device: 'export type SavedAvatar={id:string;version:number}',
  };

  for (const [folder, source] of Object.entries(folders)) {
    ctx.write(`modules/${folder}/src/index.ts`, source);
  }

  const faults = await readCallFaults(['modules/play', 'modules/device'], [], ctx.root);

  expect(faults).toStrictEqual([
    'play/PlayerCalls.send.input.items[]',
    'play/PlayerCalls.sendAnything.input.stuff',
    'play/PlayerCalls.save.input',
  ]);
});

test("it refuses an input that could hide state in a feature's contract", async () => {
  const ctx = setupTest();

  ctx.write('modules/counter/src/index.ts', 'export {}');

  ctx.write(
    'libs/counter-contract/src/contract.ts',
    `import { oc } from '@orpc/contract';
    import { z } from 'zod';
    export const contract = {
      count: oc.input(z.strictObject({ stuff: z.unknown() })),
      readCount: oc.output(z.number()),
    };`,
  );

  const faults = await readCallFaults(['modules/play'], ['modules/counter'], ctx.root);

  expect(faults).toStrictEqual(['counter/contract.count.stuff']);
});

test('it lets a feature call carry its own input, and no call with one more field', async () => {
  const ctx = setupTest();

  ctx.write(
    'libs/feature-contract/src/types.ts',
    'export interface FeatureCall { feature: string; input: unknown }',
  );

  ctx.write(
    'libs/feature-contract/src/contract.ts',
    `import { oc } from '@orpc/contract';
    import { z } from 'zod';
    export const contract = {
      callFeature: oc.input(z.strictObject({ feature: z.string(), input: z.unknown() })),
      tell: oc.input(z.strictObject({ feature: z.string(), input: z.unknown(), more: z.unknown() })),
    };`,
  );

  const faults = await readCallFaults(['modules/play'], [], ctx.root);

  expect(faults).toStrictEqual(['feature/contract.tell.input', 'feature/contract.tell.more']);
});

test('it refuses an item in a call that a page makes, and skips the calls between services', async () => {
  const ctx = setupTest();

  ctx.write(
    'modules/item/src/index.ts',
    'export interface Item { base: string; affixes: readonly { roll: number }[] }',
  );

  ctx.write(
    'libs/game-contract/src/contract.ts',
    `import { oc } from '@orpc/contract';
    import { z } from 'zod';
    const item = z.strictObject({ base: z.string(), affixes: z.array(z.strictObject({ roll: z.number() })) });
    export const contract = {
      players: { sell: oc.input(z.strictObject({ sold: item })) },
      services: { give: oc.input(z.strictObject({ sold: item })) },
    };`,
  );

  const faults = await readCallFaults(['modules/item'], [], ctx.root);

  expect(faults).toStrictEqual(['game/contract.players.sell.sold']);
});

test.each([
  { name: 'anything', input: 'z.unknown()', path: '' },
  { name: 'any JSON', input: 'z.custom<Json>()', path: '' },
  { name: 'a saved play', input: 'z.custom<SavedPlay>()', path: '' },
  { name: 'a type with no schema', input: 'type<{ bag: unknown }>()', path: '.bag' },
  { name: 'anything with no schema', input: 'type<unknown>()', path: '' },
])('it refuses a call that takes $name, in a group named services too', async (row) => {
  const ctx = setupTest();

  ctx.write('modules/device/src/index.ts', 'export interface SavedPlay { rows: string[] }');

  ctx.write(
    'libs/canonical-json/src/index.ts',
    'export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };',
  );

  ctx.write(
    'libs/accounts-contract/src/contract.ts',
    `import { oc, type } from '@orpc/contract';
    import { z } from 'zod';
    import type { Json } from '../../canonical-json/src/index';
    import type { SavedPlay } from '../../../modules/device/src/index';
    export type Used = [Json, SavedPlay, typeof type, typeof z];
    export const contract = { user: { services: { send: oc.input(${row.input}) } } };`,
  );

  const faults = await readCallFaults(['modules/device'], [], ctx.root);

  expect(faults).toStrictEqual([`accounts/contract.user.services.send${row.path}`]);
});

test('it skips an effect, which has no contract', async () => {
  const ctx = setupTest();

  ctx.write('modules/effect-flame/src/index.ts', 'export function createFlame() {}');

  const faults = await readCallFaults(['modules/play'], ['modules/effect-flame'], ctx.root);

  expect(faults).toStrictEqual([]);
});

test('it refuses a nested pick of the real Item and accepts the real deliver input', async () => {
  const ctx = setupTest();
  const repo = join(import.meta.dir, '../../..');

  ctx.write(
    'tsconfig.foundation.json',
    JSON.stringify({
      compilerOptions: {
        strict: true,
        types: [],
        module: 'preserve',
        target: 'esnext',
        skipLibCheck: true,
      },
      include: ['modules', 'libs'],
    }),
  );

  mkdirSync(join(ctx.root, 'node_modules/@vers'), { recursive: true });

  for (const source of ['modules/play', 'modules/item', 'modules/chain', 'libs/canonical-json']) {
    symlinkSync(join(repo, source), join(ctx.root, 'node_modules/@vers', basename(source)));
  }

  for (const name of ['item', 'chain']) {
    const folder = `modules/${name}`;
    const types = relative(join(ctx.root, folder, 'src'), join(repo, folder, 'src/types'));

    ctx.write(`${folder}/src/index.ts`, `export type * from '${types}'`);
  }

  ctx.write(
    'modules/play/src/index.ts',
    `
    export type {Json} from '@vers/canonical-json';
    import type {Item} from '@vers/item';
    import type {PlayerCalls as RealCalls} from '@vers/play/contract';
    type Offer = Pick<Item, 'base' | 'affixes'>;
    export interface PlayerCalls extends Pick<RealCalls, 'deliver'> {
      send(input:{payload:{offer:Offer}}):void;
    }
  `,
  );

  const faults = await readCallFaults(
    ['modules/play', 'modules/item', 'modules/chain'],
    [],
    ctx.root,
  );

  expect(faults).toStrictEqual(['play/PlayerCalls.send.input.payload.offer.affixes[]']);
});

test('it typechecks the page taking a device with the sign-in reply from the game contract', () => {
  const ctx = setupTest();
  const repo = join(import.meta.dir, '../../..');

  mkdirSync(join(ctx.root, 'node_modules/@vers'), { recursive: true });
  symlinkSync(join(repo, 'modules/play'), join(ctx.root, 'node_modules/@vers/play'));

  ctx.write(
    'tsconfig.json',
    JSON.stringify({
      compilerOptions: {
        strict: true,
        module: 'preserve',
        target: 'esnext',
        skipLibCheck: true,
        noEmit: true,
        types: [],
      },
      files: ['refused.ts', 'accepted.ts'],
    }),
  );

  const writeCaller = (path: string, create: string) => {
    ctx.write(
      path,
      `
      import type {Player,PlayerCalls} from '@vers/play/contract';
      declare const player:Player, calls:PlayerCalls;
      declare const deviceID:string, avatarID:string, historyID:string, afterID:string|null;
      const game = {
        createSignInNumber: ${create},
        takeDevice: calls.takeDevice.bind(undefined,player),
      };
      const { signInNumber } = await game.createSignInNumber();
      await game.takeDevice({ deviceID, signInNumber, histories: [{ avatarID, historyID, afterID }] });
    `,
    );
  };

  writeCaller('refused.ts', 'async () => 1');
  writeCaller('accepted.ts', 'calls.createSignInNumber.bind(undefined,player)');

  const child = Bun.spawnSync(
    [join(repo, 'node_modules/.bin/tsc'), '-p', 'tsconfig.json', '--pretty', 'false'],
    { cwd: ctx.root },
  );

  const result = {
    code: child.exitCode,
    output: child.stdout.toString() + child.stderr.toString(),
  };

  expect(result).toStrictEqual({
    code: 1,
    output: expect.stringMatching(
      /^refused\.ts\(\d+,\d+\): error TS2339: Property 'signInNumber' does not exist on type 'Number'\.\n$/u,
    ),
  });
});

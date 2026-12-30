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

  const faults = await readCallFaults(['modules/play'], [], ctx.root);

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
    `export declare const contract: {
      count: { '~orpc': { __TInputSchema: { type: { _input: { stuff: unknown } } } } };
    };`,
  );

  ctx.write('libs/counter-contract/src/index.ts', "export { contract } from './contract';");

  const faults = await readCallFaults(['modules/play'], ['modules/counter'], ctx.root);

  expect(faults).toStrictEqual(['counter/contract.count.stuff']);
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
      include: ['modules'],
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

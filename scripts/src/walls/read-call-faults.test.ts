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
      include: ['modules'],
    }),
  );

  for (const folder of ['accounts', 'device', 'play', 'simulation/fight']) {
    write(`modules/${folder}/src/index.ts`, 'export {}');
  }

  return { root, write };
}

test('it refuses structural copies of stored state in a call', async () => {
  const ctx = setupTest();

  const folders = {
    play: `interface Base{ extra?:number };export interface Item extends Base { base:string; affixes:readonly Affix[] };export type Affix={roll:number};export interface PlayerCalls { send:(input:{items:readonly {base:string;affixes:Affix[]}[]})=>Promise<void>; sendAnything:(input:{stuff:unknown})=>void; }`,
    device: 'export type SavedAvatar={id:string;version:number}',
    accounts: 'export interface PageCalls { save:(input:{id:string;version:number})=>void; }',
  };

  for (const [folder, source] of Object.entries(folders)) {
    ctx.write(`modules/${folder}/src/index.ts`, source);
  }

  const faults = await readCallFaults(['modules/play'], [], ctx.root);

  expect(faults).toStrictEqual([
    'play/PlayerCalls.send.input.items[]',
    'play/PlayerCalls.sendAnything.input.stuff',
    'accounts/PageCalls.save.input',
  ]);
});

test('it skips an effect, which has no contract', async () => {
  const ctx = setupTest();

  ctx.write('modules/simulation/effect-flame/src/index.ts', 'export function createFlame() {}');

  const faults = await readCallFaults(
    ['modules/play'],
    ['modules/simulation/effect-flame'],
    ctx.root,
  );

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

  for (const source of [
    'modules/play',
    'modules/simulation/item',
    'modules/simulation/chain',
    'libs/canonical-json',
  ]) {
    symlinkSync(join(repo, source), join(ctx.root, 'node_modules/@vers', basename(source)));
  }

  for (const name of ['item', 'chain']) {
    const folder = `modules/simulation/${name}`;
    const types = relative(join(ctx.root, folder, 'src'), join(repo, folder, 'src/types'));

    ctx.write(`${folder}/src/index.ts`, `export type * from '${types}'`);
  }

  ctx.write('modules/play/src/index.ts', "export type {Json} from '@vers/canonical-json'");

  ctx.write(
    'modules/accounts/src/index.ts',
    `
    import type {Item} from '@vers/item';
    import type {PlayerCalls} from '@vers/play/contract';
    type Offer = Pick<Item, 'base' | 'affixes'>;
    export interface PageCalls extends Pick<PlayerCalls, 'deliver'> {
      send(input:{payload:{offer:Offer}}):void;
    }
  `,
  );

  const faults = await readCallFaults(
    ['modules/play', 'modules/simulation/item', 'modules/simulation/chain'],
    [],
    ctx.root,
  );

  expect(faults).toStrictEqual(['accounts/PageCalls.send.input.payload.offer.affixes[]']);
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
      files: ['caller.ts'],
    }),
  );

  const check = (create: string) => {
    ctx.write(
      'caller.ts',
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

    const child = Bun.spawnSync(
      [join(repo, 'node_modules/.bin/tsc'), '-p', 'tsconfig.json', '--pretty', 'false'],
      { cwd: ctx.root },
    );

    return { code: child.exitCode, output: child.stdout.toString() + child.stderr.toString() };
  };

  const bare = check('async () => 1');

  expect(bare.code).toBe(1);
  expect(bare.output).toContain("TS2339: Property 'signInNumber' does not exist on type 'Number'.");

  expect(check('calls.createSignInNumber.bind(undefined,player)')).toStrictEqual({
    code: 0,
    output: '',
  });
});

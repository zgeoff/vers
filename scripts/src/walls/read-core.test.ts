import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { compareCore } from './compare-core';
import { readCore } from './read-core';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'core-contract-'));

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

test('it sees inherited and nested fields and rejects structural copies on the wire', async () => {
  const ctx = setupTest();

  const folders = {
    play: `import type {Missing} from "unlisted";export class Fault{constructor(readonly reason:string){}};interface Base{ extra?:number };export interface Item extends Base { base:string; affixes:readonly Affix[] };export type Affix={roll:number};export type Refusal='gone'|'late';export type Move={kind:'burn';amount:number}|{kind:'lend';item:Item};export interface PlayerCalls { send:(input:{items:readonly {base:string;affixes:Affix[]}[]})=>Promise<void>; sendAnything:(input:{stuff:unknown})=>void; }`,
    device: 'export type SavedAvatar={id:string;version:number}',
    accounts: 'export interface PageCalls { save:(input:{id:string;version:number})=>void; }',
  };

  for (const [folder, source] of Object.entries(folders)) {
    ctx.write(`modules/${folder}/src/index.ts`, source);
  }

  const file = 'modules/play/src/index.ts';

  const result = await readCore(['modules/play'], [], ctx.root, [file]);

  expect(result.imports.get(file)).toContain('unlisted');

  expect(result.types).toMatchObject({
    'play/Fault.constructor(0)': 'string',
    'play/Item.extra?': 'number',
    'play/Item.affixes[]': 'Affix',
    'play/Move[burn].amount': 'number',
    'play/Refusal': '"gone" | "late"',
  });

  expect(result.inputs).toStrictEqual([
    'play/PlayerCalls.send.input.items[]',
    'play/PlayerCalls.sendAnything.input.stuff',
    'accounts/PageCalls.save.input',
  ]);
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

test('it reports a changed optional reply field exported only through the core contract', async () => {
  const ctx = setupTest();
  const path = 'modules/play/src/contract.ts';

  ctx.write(
    'modules/play/package.json',
    JSON.stringify({
      name: '@vers/play',
      exports: { '.': './src/index.ts', './contract': './src/contract.ts' },
    }),
  );

  ctx.write('modules/play/src/index.ts', 'export type Details = { id: string }');
  ctx.write('modules/accounts/src/contract.ts', 'export interface Other { ignored: string }');

  const state = { core: ['modules/play'], old: [], carried: [], outside: [], offline: null };

  const read = async (type: string) => {
    ctx.write(
      path,
      `export interface Reply { next?: ${type} }; export interface Details { title:string }`,
    );

    const result = await readCore(state.core, [], ctx.root);

    return { ...state, types: result.types };
  };

  const before = await read('number');
  const after = await read('string');

  expect(compareCore(before, after, { changed: [path], added: [] })).toStrictEqual({
    kind: 'core',
    newFeatureFiles: [],
    lines: [{ path: 'play/Reply.next?', was: 'number', is: 'string', asks: 'overseer' }],
  });

  expect(after.types).toStrictEqual({
    'play/Reply.next?': 'string',
    'play/Details.id': 'string',
    'play/contract/Details.title': 'string',
  });
});

test('it asks the owner about a replacement FightEvent arm at the same union size', async () => {
  const ctx = setupTest();
  const path = 'modules/simulation/fight/src/index.ts';

  const state = {
    core: ['modules/simulation/fight'],
    old: [],
    carried: [],
    outside: [],
    offline: null,
  };

  const read = async (kind: string) => {
    ctx.write(path, `export type FightEvent = {kind:'died';who:string} | {kind:'${kind}'}`);

    const result = await readCore(state.core, [], ctx.root);

    return { ...state, types: result.types };
  };

  const before = await read('woke');
  const after = await read('healed');

  expect(compareCore(before, after, { changed: [path], added: [] })).toStrictEqual({
    kind: 'core',
    newFeatureFiles: [],
    lines: [
      { path: 'fight/FightEvent[woke].kind', was: '"woke"', is: null, asks: 'overseer' },
      { path: 'fight/FightEvent[healed].kind', was: null, is: '"healed"', asks: 'owner' },
    ],
  });
});

test('it inventories the exported generated rows of a tables package', async () => {
  const ctx = setupTest();

  ctx.write(
    'modules/game-tables/package.json',
    JSON.stringify({ exports: { '.': './src/index.ts', './play': './src/play.generated.ts' } }),
  );

  ctx.write('modules/game-tables/src/index.ts', 'export {}');
  ctx.write('modules/game-tables/src/play.generated.ts', 'export type PlayTables = object;');

  const result = await readCore(['modules/game-tables'], [], ctx.root);

  expect(result.types).toMatchObject({ 'game-tables/PlayTables': 'generated' });
});

test('it keeps core signatures stable when a feature figure retires and detects report edits', async () => {
  const ctx = setupTest();
  const names = 'libs/report/src/names.generated.ts';
  const play = 'modules/play/src/index.ts';
  const source = `import type {FigureName} from '../../../libs/report/src/names.generated'; export interface Figure {name:Exclude<FigureName,'play/xp'>; amount:number} export type OwnFigure<ID extends string> = Figure & {name:\`\${ID}/\${string}\`}`;

  ctx.write(play, source);

  ctx.write(
    names,
    "export type FigureName = 'fight/kills' | 'play/xp' | 'quality-counter/killed';",
  );

  const read = async () => {
    const result = await readCore(['modules/play'], [], ctx.root);

    return result.types;
  };

  const registered = await read();

  ctx.write(names, "export type FigureName = 'fight/kills' | 'play/xp';");

  const retired = await read();

  expect(retired).toStrictEqual(registered);

  ctx.write(
    play,
    source
      .replace('amount:number', 'amount:string')
      .replace("Exclude<FigureName,'play/xp'>", 'FigureName'),
  );

  const changed = await read();

  expect(changed['play/Figure.amount']).toBe('string');
  expect(changed['play/Figure.name']).not.toBe(registered['play/Figure.name']);
});

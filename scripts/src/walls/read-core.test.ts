import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readCore } from './read-core';

test('it sees inherited and nested fields and rejects structural copies on the wire', async () => {
  const root = mkdtempSync(join(tmpdir(), 'core-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  writeFileSync(
    join(root, 'tsconfig.foundation.json'),
    JSON.stringify({ compilerOptions: { strict: true, types: [] }, include: ['modules'] }),
  );

  const folders = {
    play: `import type {Missing} from "unlisted";export class Fault{constructor(readonly reason:string){}};interface Base{ extra?:number };export interface Item extends Base { base:string; affixes:readonly Affix[] };export type Affix={roll:number};export type Refusal='gone'|'late';export type Move={kind:'burn';amount:number}|{kind:'lend';item:Item};export interface PlayerCalls { send:(input:{items:readonly {base:string;affixes:Affix[]}[]})=>Promise<void>; sendAnything:(input:{stuff:unknown})=>void; }`,
    device: 'export type SavedAvatar={id:string;version:number}',
    accounts: 'export interface PageCalls { save:(input:{id:string;version:number})=>void; }',
  };

  for (const [folder, source] of Object.entries(folders)) {
    const directory = join(root, 'modules', folder, 'src');

    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'index.ts'), source);
  }

  const file = 'modules/play/src/index.ts';

  const result = await readCore(['modules/play'], [], root, [file]);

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

import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFeatureExamples, readFeatures } from './read-features';
import { runFeatureExamples } from './run-feature-examples';

test.each([
  { owner: 'counter', avatar: 'ada', faults: [] },
  { owner: 'other', avatar: 'ada', faults: [10] },
  { owner: 'counter', avatar: 'bo', faults: [10] },
])('it checks the row written for $owner and $avatar', async (scenario) => {
  const rows = new Map<string, number>();

  const examples = [
    { name: 'increment', steps: [{ kind: 'call', feature: 'counter', name: 'add', sent: 1 }] },
  ];

  const result = await runFeatureExamples('counter', examples, () =>
    Promise.resolve({
      avatarID: 'ada',
      readRows: (feature, avatarID) => rows.get(`${feature}/${avatarID}`) ?? 0,
      runStep: (step) => {
        if (step.kind === 'call' && step.name === 'add') {
          rows.set(`${scenario.owner}/${scenario.avatar}`, 1);
        }

        return Promise.resolve();
      },
      close: () => Promise.resolve(),
    }),
  );

  expect(result.map((fault) => fault.check)).toStrictEqual([...scenario.faults]);
});

test('it plays a planted example in order against a fresh avatar', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wall-counter-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const folder = join(root, 'modules/counter');

  mkdirSync(join(folder, 'src'), { recursive: true });
  writeFileSync(join(folder, 'package.json'), '{"name":"@vers/counter"}');

  writeFileSync(
    join(folder, 'src/index.ts'),
    `export function createCounter(){
    return {id:'counter',figures:[],faucetPerDay:[]}
  }`,
  );

  writeFileSync(
    join(folder, 'src/examples.ts'),
    `export const examples = [{name:'count',steps:[
    {kind:'fight',activityID:'map-fight',nodeID:'0_0'},
    {kind:'pass-time',ms:10},
    {kind:'call',feature:'counter',name:'add',sent:1}
  ]}]`,
  );

  const inventory = await readFeatures([folder]);
  const source = await readFeatureExamples(folder);

  const rows = new Map<string, number>();

  const counter = {
    add: (avatarID: string) => rows.set(`counter/${avatarID}`, 1),
  };

  const events: Array<string> = [];

  const result = await runFeatureExamples('counter', source, () =>
    Promise.resolve({
      avatarID: 'ada',
      readRows: (feature, avatarID) => rows.get(`${feature}/${avatarID}`) ?? 0,
      runStep: (input) => {
        if (input.kind === 'fight') {
          events.push(input.activityID);
        }

        if (input.kind === 'pass-time') {
          events.push(String(input.durationMs));
        }

        if (
          input.kind === 'call' &&
          input.name === 'add' &&
          Object.hasOwn(inventory.faucets, input.feature)
        ) {
          counter.add('ada');
          events.push(input.name);
        }

        return Promise.resolve();
      },
      close: () => {
        events.push('closed');

        return Promise.resolve();
      },
    }),
  );

  expect({ result, events }).toStrictEqual({
    result: [],
    events: ['map-fight', '10', 'add', 'closed'],
  });
});

test('it refuses an example without an online host', async () => {
  const run = runFeatureExamples('counter', [{ name: 'read', steps: [] }]);

  await expect(run).rejects.toThrow(/online example host/u);
});

test('it refuses a pre-existing row', async () => {
  const run = runFeatureExamples('counter', [{ name: 'read', steps: [] }], () =>
    Promise.resolve({
      avatarID: 'ada',
      readRows: () => 1,
      runStep: () => Promise.resolve(),
      close: () => Promise.resolve(),
    }),
  );

  await expect(run).rejects.toThrow(/fresh avatar/u);
});

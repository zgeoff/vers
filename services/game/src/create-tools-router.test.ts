import { expect, test } from 'bun:test';
import type { CallingService } from '@vers/caller';
import type { ToolCalls } from '@vers/play';
import { soloFeatureNames } from '@vers/rules/tools';
import { createServiceRoutes } from '@vers/service-http';
import { createInMemoryLogs } from '@vers/test-utils/bun';
import { image } from '../tmp/image';
import { serviceCallers } from './constants';
import { createToolsRouter } from './create-tools-router';

function setupTest() {
  const calls: Array<unknown> = [];
  const live = { number: 7, fileHash: 'ab'.repeat(32), contentVersion: '3' };

  const tools: ToolCalls = {
    fights: {
      list: (input) => {
        calls.push(['listFights', input]);

        return Promise.resolve({ fights: [], nextID: null });
      },
    },
    holds: {
      list: () => {
        calls.push(['listHeldAvatars']);

        return Promise.resolve({ holds: [] });
      },
      retry: (input) => {
        calls.push(['retryHeldAvatars', input]);

        return Promise.resolve({ kind: 'retried', retried: ['sage'] });
      },
    },
    content: {
      readLive: () => {
        calls.push(['readLive']);

        return Promise.resolve(live);
      },
      readContent: (version) => {
        calls.push(['readContent', version]);

        return Promise.resolve({ kind: 'found', content: image.content });
      },
      publishContent: (content, checkedAgainst) => {
        calls.push(['publishContent', content, checkedAgainst]);

        return Promise.resolve({ kind: 'replaced', live });
      },
    },
    readRulesFile: (hash) => {
      calls.push(['readRulesFile', hash]);

      return Promise.resolve({ kind: 'found', source: 'export {};' });
    },
    readReleasedContent: () => {
      calls.push(['readReleasedContent']);

      return Promise.resolve({ kind: 'not-found' });
    },
    addVersion: (input) => {
      calls.push(['addVersion', input]);

      return Promise.resolve({ kind: 'not-checked' });
    },
    testAccounts: {
      createAvatar: (input) => {
        calls.push(['createTestAvatar', input]);

        return Promise.resolve({ kind: 'name-taken' });
      },
      reset: (input) => {
        calls.push(['resetTestAccount', input]);

        return Promise.resolve({ avatars: 2 });
      },
    },
  };

  const routes = createServiceRoutes(createToolsRouter(tools), serviceCallers);

  const send = (from: CallingService, call: string, input?: unknown) => {
    const request = new Request(`http://game/services/${call}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ json: input }),
    });

    return routes.handleServiceCall(request, { from });
  };

  const stated = { core: 1, pay: null, puts: [] };

  const chain = {
    input: {
      name: 'win',
      version: 1,
      content: {},
      facts: [],
      mapSeed: 1,
      avatarID: 'a',
      from: stated,
      drafts: [],
    },
    result: [{ refused: 'malformed' }],
  };

  const rulesFile = {
    hash: 'cd'.repeat(32),
    source: 'export {};',
    results: { shape: 1, lowestAppNumber: 1, chains: [chain], lastStates: { win: stated } },
  };

  return { calls, live, rulesFile, send };
}

test('it gives an agent the live version, a content and a rules file', async () => {
  const ctx = setupTest();

  const replies = [
    await ctx.send('operator', 'readLive'),
    await ctx.send('operator', 'readContent', { version: '9' }),
    await ctx.send('operator', 'readRulesFile', { hash: ctx.live.fileHash }),
  ];

  const answers = await Promise.all(replies.map((reply): Promise<unknown> => reply.json()));

  expect({ answers, calls: ctx.calls }).toStrictEqual({
    answers: [
      { json: ctx.live },
      { json: { kind: 'found', content: image.content } },
      { json: { kind: 'found', source: 'export {};' } },
    ],
    calls: [['readLive'], ['readContent', '9'], ['readRulesFile', ctx.live.fileHash]],
  });
});

test('it lists the held avatars and the fights for an agent, and retries the ones it names', async () => {
  const ctx = setupTest();

  const replies = [
    await ctx.send('operator', 'listHeldAvatars'),
    await ctx.send('operator', 'listFights', { afterID: 'start1' }),
    await ctx.send('operator', 'retryHeldAvatars', { avatar: 'sage' }),
    await ctx.send('operator', 'retryHeldAvatars', { version: 8 }),
  ];

  const answers = await Promise.all(replies.map((reply): Promise<unknown> => reply.json()));

  expect({ answers, calls: ctx.calls }).toStrictEqual({
    answers: [
      { json: { holds: [] } },
      { json: { fights: [], nextID: null } },
      { json: { kind: 'retried', retried: ['sage'] } },
      { json: { kind: 'retried', retried: ['sage'] } },
    ],
    calls: [
      ['listHeldAvatars'],
      ['listFights', { afterID: 'start1' }],
      ['retryHeldAvatars', { avatar: 'sage' }],
      ['retryHeldAvatars', { version: 8 }],
    ],
  });
});

test("it passes the web app's two calls for a test account on, and returns each answer", async () => {
  const ctx = setupTest();
  const avatar = { accountID: 'ada', requestID: 'seed-1', name: 'Heron', way: 'trade' };

  const replies = [
    await ctx.send('web', 'createTestAvatar', avatar),
    await ctx.send('web', 'resetTestAccount', { accountID: 'ada', keepsAvatars: true }),
  ];

  const answers = await Promise.all(replies.map((reply): Promise<unknown> => reply.json()));

  expect({ answers, calls: ctx.calls }).toStrictEqual({
    answers: [{ json: { kind: 'name-taken' } }, { json: { avatars: 2 } }],
    calls: [
      ['createTestAvatar', avatar],
      ['resetTestAccount', { accountID: 'ada', keepsAvatars: true }],
    ],
  });
});

test("it publishes an agent's content", async () => {
  const ctx = setupTest();
  const content = { ...image.content, contentVersion: '3', drops: [] };

  const reply = await ctx.send('operator', 'publishContent', { content, checkedAgainst: 6 });
  const answer: unknown = await reply.json();

  expect({ answer, calls: ctx.calls }).toStrictEqual({
    answer: { json: { kind: 'replaced', live: ctx.live } },
    calls: [
      ['readContent', null],
      ['publishContent', content, 6],
    ],
  });
});

test.each(soloFeatureNames)('it publishes a recipe of %s', async (name) => {
  const ctx = setupTest();

  const craft = {
    name: `${name}/edge`,
    title: 'Edge',
    fits: ['sword'],
    price: [{ name: 'gold', amount: 50 }],
    change: { kind: 'add', affixes: ['keen'] },
  };

  const content = { ...image.content, items: { ...image.content.items, crafts: [craft] } };

  const reply = await ctx.send('operator', 'publishContent', { content, checkedAgainst: 6 });

  expect([reply.status, ctx.calls]).toStrictEqual([
    200,
    [
      ['readContent', null],
      ['publishContent', content, 6],
    ],
  ]);
});

test.each([
  {
    title: 'a recipe of a feature that is absent',
    content: {
      ...image.content,
      items: {
        ...image.content.items,
        crafts: [
          {
            name: 'nobody/edge',
            title: 'Edge',
            fits: ['sword'],
            price: [{ name: 'gold', amount: 50 }],
            change: { kind: 'add', affixes: ['keen'] },
          },
        ],
      },
    },
  },
  { title: 'no version of its own', content: { ...image.content, contentVersion: undefined } },
  { title: 'a part missing', content: { ...image.content, drops: undefined } },
  { title: 'no row for what a feature pays out', content: { ...image.content, counted: [] } },
  {
    title: 'a traded good that stops trading',
    content: {
      ...image.content,
      counted: image.content.counted.map((thing) => ({
        name: thing.name,
        title: thing.title,
        trades: false,
        most: thing.most,
      })),
    },
  },
])('it refuses content with $title, and logs why', async (row) => {
  const ctx = setupTest();
  const logs = createInMemoryLogs({ lowestLevel: 'warning' });

  const reply = await ctx.send('operator', 'publishContent', {
    content: row.content,
    checkedAgainst: 6,
  });

  expect([reply.status, ctx.calls]).toStrictEqual([400, [['readContent', null]]]);
  expect(logs.records.map((record) => record.rawMessage)).toStrictEqual(['Refused content']);
});

test("it adds a release's rules file with the repo's content", async () => {
  const ctx = setupTest();
  const version = { checkedAgainst: 7, rulesFile: ctx.rulesFile };
  const content = { contentVersion: '3' };

  const reply = await ctx.send('release', 'addVersion', { ...version, content });
  const answer: unknown = await reply.json();

  expect({ answer, calls: ctx.calls }).toStrictEqual({
    answer: { json: { kind: 'not-checked' } },
    calls: [['addVersion', { ...version, content: { kind: 'released', document: content } }]],
  });
});

test('it tells a release what the last one carried', async () => {
  const ctx = setupTest();

  const reply = await ctx.send('release', 'readReleasedContent');
  const answer: unknown = await reply.json();

  expect({ answer, calls: ctx.calls }).toStrictEqual({
    answer: { json: { kind: 'not-found' } },
    calls: [['readReleasedContent']],
  });
});

test('it refuses a release with no content', async () => {
  const ctx = setupTest();

  const reply = await ctx.send('release', 'addVersion', {
    checkedAgainst: 7,
    rulesFile: ctx.rulesFile,
  });

  expect([reply.status, ctx.calls]).toStrictEqual([400, []]);
});

test.each([
  ['features', ['addVersion', 'publishContent', 'readContent', 'readLive', 'readRulesFile']],
  ['web', ['addVersion', 'publishContent', 'readContent', 'readLive', 'readRulesFile']],
  ['features', ['listFights', 'listHeldAvatars', 'retryHeldAvatars']],
  ['web', ['listFights', 'listHeldAvatars', 'retryHeldAvatars']],
  [
    'release',
    ['publishContent', 'readRulesFile', 'listFights', 'listHeldAvatars', 'retryHeldAvatars'],
  ],
  ['operator', ['addVersion', 'readReleasedContent', 'createTestAvatar', 'resetTestAccount']],
  ['features', ['createTestAvatar', 'resetTestAccount']],
  ['release', ['createTestAvatar', 'resetTestAccount']],
] as const)('it refuses %s the calls that are not for it: %j', async (from, names) => {
  const ctx = setupTest();

  const replies = await Promise.all(names.map((name) => ctx.send(from, name)));

  expect(replies.map((reply) => reply.status)).toStrictEqual(names.map(() => 403));
  expect(ctx.calls).toStrictEqual([]);
});

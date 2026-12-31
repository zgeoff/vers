import { expect, onTestFinished, test } from 'bun:test';
import { createServers } from './create-servers';

interface Seen {
  readonly path: string;
  readonly token: string | null;
  readonly cookie: string | null;
  readonly body: string;
}

function setupTest() {
  const requests: Array<Seen> = [];

  const replies = new Map<string, Array<Response | Promise<Response>>>();

  let nowMs = 1_000_000;
  let signedIn: string | null = 'ada';
  let cookie: string | null = 'ada';
  let issued = 0;

  // the web service, whose token route answers for whoever the cookie names
  const answer = (url: URL) => {
    const given = replies.get(url.pathname)?.shift();

    if (given || url.pathname !== '/api/accounts/readToken') {
      return given ?? new Response(null, { status: 503 });
    }

    if (cookie === null) {
      return Response.json({ kind: 'signed-out' });
    }

    issued += 1;

    return Response.json({
      kind: 'token',
      token: `${cookie}-${url.searchParams.get('use')}-${issued}`,
      accountID: cookie,
      expiresAtMs: nowMs + 300_000,
    });
  };

  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: async (request) => {
      const url = new URL(request.url);

      const body = await request.text();

      requests.push({
        path: `${url.pathname}${url.search}`,
        token: request.headers.get('authorization'),
        cookie: request.headers.get('x-cookie'),
        body,
      });

      return answer(url);
    },
  });

  onTestFinished(() => server.stop(true));

  const servers = createServers({
    origin: server.url.origin,
    statNames: ['fight/damage'],
    clock: { now: () => nowMs, schedule: () => () => {} },
    session: {
      readSession: () => {
        const session =
          signedIn === null
            ? null
            : { accountID: signedIn, deviceID: 'laptop', isCurrent: () => true };

        return Promise.resolve(session);
      },
    },
    send: (request) => fetch(request),
    sendWithSession: (request) => {
      const headers = new Headers(request.headers);

      headers.set('x-cookie', 'yes');

      return fetch(new Request(request, { headers }));
    },
  });

  return {
    ...servers,
    requests,
    reply: (path: string, ...given: ReadonlyArray<Response | Promise<Response>>) => {
      replies.set(path, [...(replies.get(path) ?? []), ...given]);
    },
    skip: (durationMs: number) => {
      nowMs += durationMs;
    },

    // the cookie changes at once in every tab, and the device hears of it later
    setCookie: (accountID: string | null) => {
      cookie = accountID;
    },
    signInAs: (accountID: string | null) => {
      signedIn = accountID;
      cookie = accountID;
    },
    readTokens: () =>
      requests
        .filter((request) => !request.path.startsWith('/api/accounts/'))
        .map((request) => request.token),
  };
}

test('it sends a call with a token that the session paid for, and the session with no other call', async () => {
  const ctx = setupTest();

  ctx.reply('/api/game/listAvatars', Response.json({ json: [] }));

  const answer = await ctx.openGame('ada').listAvatars();

  expect({ answer, requests: ctx.requests }).toStrictEqual({
    answer: { kind: 'answered', value: [] },
    requests: [
      { path: '/api/accounts/readToken?use=play', token: null, cookie: 'yes', body: '' },
      {
        path: '/api/game/listAvatars',
        token: 'Bearer ada-play-1',
        cookie: null,
        body: expect.any(String),
      },
    ],
  });
});

test('it uses one play token until a minute before that runs out', async () => {
  const ctx = setupTest();
  const game = ctx.openGame('ada');

  await game.listAvatars();

  ctx.skip(239_999);

  await game.listAvatars();

  ctx.skip(1);

  await game.listAvatars();

  expect(ctx.readTokens()).toStrictEqual([
    'Bearer ada-play-1',
    'Bearer ada-play-1',
    'Bearer ada-play-2',
  ]);
});

test('it asks for one token when several calls need it at once', async () => {
  const ctx = setupTest();
  const game = ctx.openGame('ada');

  await Promise.all([game.listAvatars(), game.readGoods({ avatarID: 'a', afterID: null })]);

  expect(ctx.readTokens()).toStrictEqual(['Bearer ada-play-1', 'Bearer ada-play-1']);
});

test('it gets a new token and sends the whole call again when the game refuses the old one', async () => {
  const ctx = setupTest();
  const game = ctx.openGame('ada');

  await game.listAvatars();

  ctx.reply(
    '/api/game/renameAvatar',
    new Response(null, { status: 401 }),
    Response.json({ json: { kind: 'renamed' } }),
  );

  const answer = await game.renameAvatar({ avatarID: 'a', name: 'Sage' });

  const bodies = ctx.requests
    .filter((request) => request.path === '/api/game/renameAvatar')
    .map((request) => request.body);

  expect(answer).toStrictEqual({ kind: 'answered', value: { kind: 'renamed' } });

  expect(bodies).toStrictEqual([
    '{"json":{"avatarID":"a","name":"Sage"}}',
    '{"json":{"avatarID":"a","name":"Sage"}}',
  ]);

  expect(ctx.readTokens()).toStrictEqual([
    'Bearer ada-play-1',
    'Bearer ada-play-1',
    'Bearer ada-play-2',
  ]);
});

test('it answers session-expired when the game refuses a new token too, and drops that token', async () => {
  const ctx = setupTest();
  const game = ctx.openGame('ada');

  ctx.reply(
    '/api/game/listAvatars',
    new Response(null, { status: 401 }),
    Response.json({ json: [] }),
  );

  const refused = await game.listAvatars();
  const next = await game.listAvatars();

  expect({ refused, next, tokens: ctx.readTokens() }).toStrictEqual({
    refused: { kind: 'session-expired' },
    next: { kind: 'answered', value: [] },
    tokens: ['Bearer ada-play-1', 'Bearer ada-play-2'],
  });
});

test('it drops a token that another call renewed, once the game refuses that one too', async () => {
  const ctx = setupTest();
  const game = ctx.openGame('ada');
  const late = Promise.withResolvers<Response>();

  await game.listAvatars();

  ctx.reply('/api/game/renameAvatar', late.promise, new Response(null, { status: 401 }));
  ctx.reply('/api/game/readGoods', new Response(null, { status: 401 }));

  const renaming = game.renameAvatar({ avatarID: 'a', name: 'Sage' });

  await game.readGoods({ avatarID: 'a', afterID: null });

  late.resolve(new Response(null, { status: 401 }));

  await renaming;

  await game.listAvatars();

  expect(ctx.readTokens()).toStrictEqual([
    'Bearer ada-play-1',
    'Bearer ada-play-1',
    'Bearer ada-play-1',
    'Bearer ada-play-2',
    'Bearer ada-play-2',
    'Bearer ada-play-3',
  ]);
});

test('it gets a token of its own for each call that could throw play away', async () => {
  const ctx = setupTest();
  const game = ctx.openGame('ada');
  const input = { deviceID: 'laptop', signInNumber: 1 };

  await game.takeDevice({ ...input, histories: [] });
  await game.takeDevice({ ...input, histories: [] });
  await game.leaveDevice({ ...input, keep: [] });

  expect(ctx.readTokens()).toStrictEqual([
    'Bearer ada-takeDevice-1',
    'Bearer ada-takeDevice-2',
    'Bearer ada-leaveDevice-3',
  ]);
});

test.each([
  { call: 'a call for play', isPlay: true },
  { call: 'a sign-out', isPlay: false },
])('it never sends $call as the account that signed in through another tab', async (row) => {
  const ctx = setupTest();
  const game = ctx.openGame('ada');

  ctx.setCookie('bea');

  const answer = await (row.isPlay
    ? game.listAvatars()
    : game.leaveDevice({ deviceID: 'laptop', signInNumber: 1, keep: [] }));

  expect({ answer, tokens: ctx.readTokens() }).toStrictEqual({
    answer: { kind: 'session-expired' },
    tokens: [],
  });
});

test("it keeps two accounts' tokens apart", async () => {
  const ctx = setupTest();

  await ctx.openGame('ada').listAvatars();

  ctx.setCookie('bea');

  await ctx.openGame('bea').listAvatars();

  expect(ctx.readTokens()).toStrictEqual(['Bearer ada-play-1', 'Bearer bea-play-2']);
});

test('it answers session-expired once the session is over', async () => {
  const ctx = setupTest();

  ctx.setCookie(null);

  const answer = await ctx.openGame('ada').listAvatars();

  expect(answer).toStrictEqual({ kind: 'session-expired' });
});

test.each([
  { name: 'fails', reply: () => new Response(null, { status: 503 }) },
  { name: 'answers something else', reply: () => Response.json({ kind: 'token' }) },
])(
  'it answers no-answer when the token route $name, and asks again for the next call',
  async (row) => {
    const ctx = setupTest();
    const game = ctx.openGame('ada');

    ctx.reply('/api/accounts/readToken', row.reply());

    const first = await game.listAvatars();

    ctx.reply('/api/game/listAvatars', Response.json({ json: [] }));

    const second = await game.listAvatars();

    expect({ first, second }).toStrictEqual({
      first: { kind: 'no-answer' },
      second: { kind: 'answered', value: [] },
    });
  },
);

test("it sends a screen's calls to the game and the features as the player who is signed in", async () => {
  const ctx = setupTest();

  ctx.signInAs('bea');
  ctx.reply('/api/game/createAvatar', Response.json({ json: { kind: 'name-taken' } }));
  ctx.reply('/api/features/callFeature', Response.json({ json: { kind: 'no-such-call' } }));

  const made = await ctx.server.createAvatar({
    accountID: 'bea',
    input: { requestID: 'one', name: 'Sage', way: 'trade' },
  });

  const called = await ctx.server.callFeature({
    accountID: 'bea',
    input: { feature: 'shop', name: 'buy', avatarID: 'a', input: null },
  });

  expect({ made, called, tokens: ctx.readTokens() }).toStrictEqual({
    made: { kind: 'answered', value: { kind: 'name-taken' } },
    called: { kind: 'answered', value: { kind: 'no-such-call' } },
    tokens: ['Bearer bea-play-1', 'Bearer bea-play-1'],
  });
});

test('it sends no call of a screen while nobody is signed in', async () => {
  const ctx = setupTest();

  ctx.signInAs(null);

  const answer = await ctx.server.listAvatars({ accountID: 'ada' });

  expect({ answer, requests: ctx.requests }).toStrictEqual({
    answer: { kind: 'session-expired' },
    requests: [],
  });
});

test('it makes no avatar for the next player from a form that the last one filled in', async () => {
  const ctx = setupTest();

  ctx.signInAs('bea');

  const answer = await ctx.server.createAvatar({
    accountID: 'ada',
    input: { requestID: 'one', name: 'Sage', way: 'trade' },
  });

  expect({ answer, requests: ctx.requests }).toStrictEqual({
    answer: { kind: 'session-expired' },
    requests: [],
  });
});

test("it gets the player's signature for a screen", async () => {
  const ctx = setupTest();
  const consent = { by: 'a', untilMs: 5, signature: 'signed' };

  const yes = {
    by: 'a',
    feature: 'shop',
    key: 'shop-12',
    moves: [{ kind: 'release', holdID: 'one' }],
  } as const;

  ctx.reply('/api/accounts/signYes', Response.json({ kind: 'signed', consent }));

  const answer = await ctx.server.signYes({ accountID: 'ada', input: yes });

  expect({ answer, requests: ctx.requests }).toStrictEqual({
    answer: { kind: 'answered', value: consent },
    requests: [
      { path: '/api/accounts/signYes', token: null, cookie: 'yes', body: JSON.stringify(yes) },
    ],
  });
});

test('it answers session-expired to a yes once the session is over', async () => {
  const ctx = setupTest();

  ctx.reply('/api/accounts/signYes', Response.json({ kind: 'signed-out' }));

  const answer = await ctx.server.signYes({
    accountID: 'ada',
    input: {
      by: 'a',
      feature: 'shop',
      key: 'shop-12',
      moves: [{ kind: 'release', holdID: 'one' }],
    },
  });

  expect(answer).toStrictEqual({ kind: 'session-expired' });
});

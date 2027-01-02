import { expect, test } from 'bun:test';
import { createSiteSession } from './create-site-session';

function setupTest() {
  const sent: Array<Request> = [];
  const saved: { token: string | null } = { token: 'token' };

  const site: { answer: () => Promise<Response> } = {
    answer: () => Promise.resolve(Response.json({ kind: 'ended' })),
  };

  const session = createSiteSession({
    site: 'https://vers.test',
    send: (request) => {
      sent.push(request);

      return site.answer();
    },
    token: {
      read: () => Promise.resolve(saved.token),
      write: (token) => {
        saved.token = token;

        return Promise.resolve();
      },
    },
  });

  return { sent, saved, site, session };
}

test('it sends the token in a header, and follows no redirect with it', async () => {
  const ctx = setupTest();

  await ctx.session.send(new Request('https://vers.test/api/x', { headers: { accept: 'a/b' } }));

  const [request] = ctx.sent;

  expect({
    authorization: request?.headers.get('authorization'),
    accept: request?.headers.get('accept'),
    redirect: request?.redirect,
  }).toStrictEqual({ authorization: 'Bearer token', accept: 'a/b', redirect: 'error' });
});

test('it sends a call without the header while nobody is signed in', async () => {
  const ctx = setupTest();

  ctx.saved.token = null;

  await ctx.session.send(new Request('https://vers.test/api/x'));

  expect(ctx.sent[0]?.headers.has('authorization')).toBeFalse();
});

test('it forgets the token once the site has ended the session', async () => {
  const ctx = setupTest();

  const hasEnded = await ctx.session.end();

  expect([hasEnded, ctx.saved.token, ctx.sent[0]?.url, ctx.sent[0]?.method]).toStrictEqual([
    true,
    null,
    'https://vers.test/api/accounts/endAppSession',
    'POST',
  ]);
});

test.each([
  ['answers 503', () => Promise.resolve(new Response(null, { status: 503 }))],
  ['gives no answer', () => Promise.reject(new TypeError('refused'))],
])('it keeps the token when the site %s', async (_title, answer) => {
  const ctx = setupTest();

  ctx.site.answer = answer;

  const hasEnded = await ctx.session.end();

  expect([hasEnded, ctx.saved.token]).toStrictEqual([false, 'token']);
});

test('it keeps the token of a sign-in that came while the site ended the last session', async () => {
  const ctx = setupTest();

  ctx.site.answer = () => {
    ctx.saved.token = 'newer';

    return Promise.resolve(Response.json({ kind: 'ended' }));
  };

  const hasEnded = await ctx.session.end();

  expect([hasEnded, ctx.saved.token]).toStrictEqual([false, 'newer']);
});

test('it asks the site nothing when there is no session to end', async () => {
  const ctx = setupTest();

  ctx.saved.token = null;

  const hasEnded = await ctx.session.end();

  expect([hasEnded, ctx.sent]).toStrictEqual([true, []]);
});

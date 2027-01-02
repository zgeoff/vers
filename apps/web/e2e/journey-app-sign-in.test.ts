import { createHash, randomBytes } from 'node:crypto';
import { expect, test } from '../src/test-utils/test';
import { runSignUp } from '../src/test-utils/verify/run-sign-up';

test('it gives a signed-in page its token and its yes, then hands the sign-in to the desktop app', async ({
  codeSource,
  mockAccountsURL,
  page,
  request,
  resendStubURL,
}) => {
  const runID = Date.now();

  await runSignUp(page, {
    codeSource,
    email: `e2e-app-sign-in-${runID}@vers.test`,
    mockAccountsURL,
    password: `e2e-password-${runID}`,
    resendStubURL,
    returnPath: '/account',
    username: `e2eapp${runID}`,
  });

  await expect(page).toHaveURL(/\/account$/u);

  const answers = await page.evaluate(async () => {
    const token = await fetch('/api/accounts/readToken?use=play', { method: 'POST' });
    const tokenAnswer: unknown = await token.json();

    const yes = await fetch('/api/accounts/signYes', {
      method: 'POST',
      body: JSON.stringify({
        by: 'avatar',
        feature: 'market',
        key: 'sale-1',
        moves: [{ kind: 'release', holdID: 'hold' }],
      }),
    });

    const yesAnswer: unknown = await yes.json();

    return [tokenAnswer, yesAnswer];
  });

  expect(answers).toStrictEqual([
    {
      kind: 'token',
      token: expect.any(String),
      accountID: expect.any(String),
      expiresAtMs: expect.any(Number),
    },
    {
      kind: 'signed',
      consent: { by: 'avatar', untilMs: expect.any(Number), signature: expect.any(String) },
    },
  ]);

  const redirectAddress = 'http://127.0.0.1:45671/back';
  const state = randomBytes(24).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');

  // stands for the desktop app, which listens on the player's own computer
  await page.route(`${redirectAddress}**`, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Signed in</h1>' }),
  );

  const link = new URLSearchParams({ challenge, redirectAddress, state });

  await page.goto(`/app-sign-in?${link.toString()}`);
  await page.locator('html[data-hydrated]').waitFor();
  await page.getByRole('button', { name: 'Sign in to the app' }).click();
  await page.waitForURL(`${redirectAddress}?**`);

  const back = new URL(page.url()).searchParams;

  expect(back.get('state')).toBe(state);

  const swapped = await request.post('/api/accounts/swapAppCode', {
    data: { code: back.get('code'), redirectAddress, verifier },
  });

  const swap: unknown = await swapped.json();

  expect(swap).toStrictEqual({
    kind: 'session',
    session: {
      accountID: expect.any(String),
      sessionID: expect.any(String),
      refreshToken: expect.any(String),
      expiresAtMs: expect.any(Number),
    },
  });

  await page.goto('/account');

  const after = await page.evaluate(async () => {
    const response = await fetch('/api/accounts/readToken?use=play', { method: 'POST' });
    const answer: unknown = await response.json();

    return answer;
  });

  expect(after).toStrictEqual({
    kind: 'token',
    token: expect.any(String),
    accountID: expect.any(String),
    expiresAtMs: expect.any(Number),
  });
});

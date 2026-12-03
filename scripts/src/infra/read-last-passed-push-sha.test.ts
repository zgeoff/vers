import { expect, test } from 'bun:test';
import { HttpResponse, http } from 'msw';
import { network } from '../mocks/network';
import { readLastPassedPushSHA } from './read-last-passed-push-sha';

function setupTest() {
  const runsURL = 'https://api.github.test/repos/acme/kiln/actions/workflows/main.yml/runs';

  const options = {
    apiURL: 'https://api.github.test',
    repository: 'acme/kiln',
    token: 'ghs_kiln',
  };

  return { options, runsURL };
}

test('it reads the commit of the newest passed push run of Main on main', async () => {
  const ctx = setupTest();
  const seen: { authorization?: string | null; query?: string } = {};

  network.use(
    http.get(ctx.runsURL, (info) => {
      seen.query = new URL(info.request.url).search;

      seen.authorization = info.request.headers.get('authorization');

      return HttpResponse.json({ workflow_runs: [{ head_sha: 'a1b2c3d4' }] });
    }),
  );

  const sha = await readLastPassedPushSHA(ctx.options);

  expect({ ...seen, sha }).toStrictEqual({
    authorization: 'Bearer ghs_kiln',
    query: '?branch=main&event=push&per_page=1&status=success',
    sha: 'a1b2c3d4',
  });
});

test('it reads no commit when no push run has passed', async () => {
  const ctx = setupTest();

  network.use(http.get(ctx.runsURL, () => HttpResponse.json({ workflow_runs: [] })));

  const sha = await readLastPassedPushSHA(ctx.options);

  expect(sha).toBeUndefined();
});

test('it fails when the GitHub API refuses the request', async () => {
  const ctx = setupTest();

  network.use(http.get(ctx.runsURL, () => new HttpResponse('bad credentials', { status: 401 })));

  const failure = await readLastPassedPushSHA(ctx.options).catch((error: unknown) => error);

  expect(String(failure)).toContain('answered 401');
});

import { expect, test } from 'bun:test';
import { HttpResponse, http } from 'msw';
import { network } from '../mocks/network';
import { readLastAppliedSHA } from './read-last-applied-sha';

function setupTest() {
  const deploymentsURL = 'https://api.github.test/repos/acme/kiln/deployments';
  const statusesURL = (id: number) => `${deploymentsURL}/${id}/statuses`;

  const options = {
    apiURL: 'https://api.github.test',
    repository: 'acme/kiln',
    token: 'ghs_kiln',
  };

  return { deploymentsURL, options, statusesURL };
}

test('it reads the commit of the newest deployment whose status is a success', async () => {
  const ctx = setupTest();
  const seen: { authorization?: string | null; query?: string } = {};

  network.use(
    http.get(ctx.deploymentsURL, (info) => {
      seen.query = new URL(info.request.url).search;

      seen.authorization = info.request.headers.get('authorization');

      return HttpResponse.json([
        { id: 3, sha: 'c3c3c3c3' },
        { id: 2, sha: 'b2b2b2b2' },
        { id: 1, sha: 'a1a1a1a1' },
      ]);
    }),
    http.get(ctx.statusesURL(3), () => HttpResponse.json([{ state: 'in_progress' }])),
    http.get(ctx.statusesURL(2), () => HttpResponse.json([{ state: 'success' }])),
    http.get(ctx.statusesURL(1), () => HttpResponse.json([{ state: 'success' }])),
  );

  const sha = await readLastAppliedSHA(ctx.options);

  expect({ ...seen, sha }).toStrictEqual({
    authorization: 'Bearer ghs_kiln',
    query: '?environment=infra-prod&per_page=10',
    sha: 'b2b2b2b2',
  });
});

test('it reads no commit when no apply is recorded', async () => {
  const ctx = setupTest();

  network.use(http.get(ctx.deploymentsURL, () => HttpResponse.json([])));

  const sha = await readLastAppliedSHA(ctx.options);

  expect(sha).toBeUndefined();
});

test('it reads no commit when no deployment reached a success', async () => {
  const ctx = setupTest();

  network.use(
    http.get(ctx.deploymentsURL, () => HttpResponse.json([{ id: 1, sha: 'a1a1a1a1' }])),
    http.get(ctx.statusesURL(1), () => HttpResponse.json([])),
  );

  const sha = await readLastAppliedSHA(ctx.options);

  expect(sha).toBeUndefined();
});

test('it fails when the GitHub API refuses the request', async () => {
  const ctx = setupTest();

  network.use(
    http.get(ctx.deploymentsURL, () => new HttpResponse('bad credentials', { status: 401 })),
  );

  const failure = await readLastAppliedSHA(ctx.options).catch((error: unknown) => error);

  expect(String(failure)).toContain('answered 401');
});

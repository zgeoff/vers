import { expect, test } from 'bun:test';
import { HttpResponse, http } from 'msw';
import { network } from '../mocks/network';
import { recordInfraApplied } from './record-infra-applied';

function setupTest() {
  const deploymentsURL = 'https://api.github.test/repos/acme/kiln/deployments';

  const options = {
    apiURL: 'https://api.github.test',
    repository: 'acme/kiln',
    sha: 'a1b2c3d4',
    token: 'ghs_kiln',
  };

  return { deploymentsURL, options };
}

test('it records a successful deployment of the infra environment for the commit', async () => {
  const ctx = setupTest();
  const seen: Array<unknown> = [];

  network.use(
    http.post(ctx.deploymentsURL, async (info) => {
      const body = await info.request.json();

      seen.push(body);

      return HttpResponse.json({ id: 7, sha: 'a1b2c3d4' }, { status: 201 });
    }),
    http.post(`${ctx.deploymentsURL}/7/statuses`, async (info) => {
      const body = await info.request.json();

      seen.push(body);

      return HttpResponse.json({ state: 'success' }, { status: 201 });
    }),
  );

  await recordInfraApplied(ctx.options);

  expect(seen).toStrictEqual([
    {
      auto_merge: false,
      description: 'the prod stack of infra/ matches this commit',
      environment: 'infra-prod',
      production_environment: true,
      ref: 'a1b2c3d4',
      required_contexts: [],
      transient_environment: false,
    },
    { state: 'success' },
  ]);
});

test('it fails when the GitHub API refuses the deployment', async () => {
  const ctx = setupTest();

  network.use(http.post(ctx.deploymentsURL, () => new HttpResponse('forbidden', { status: 403 })));

  const failure = await recordInfraApplied(ctx.options).catch((error: unknown) => error);

  expect(String(failure)).toContain('answered 403');
});

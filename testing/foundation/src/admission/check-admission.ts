import assert from 'node:assert/strict';
import { buildEntry } from '@vers/chain';
import { openBunEngine } from '@vers/sqlite-bun';
import { runJourney } from '../play-for-item';
import { startProcesses } from '../start-processes';

export async function checkAdmission(deadlines: boolean) {
  let replay = '';
  let attempts = 0;
  let release = false;
  let failedAt = 0;
  let figure = '';

  // Only replace responses after replay has authenticated and run the signed request.
  const proxy = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;

      const response = await fetch(new URL(path, replay), {
        method: 'POST',
        headers: request.headers,
        body: await request.arrayBuffer(),
        redirect: 'error',
      });

      if (!response.ok) {
        return response;
      }

      const body: unknown = await response.json();

      assert.ok(body !== null && typeof body === 'object' && 'json' in body);

      const answer = body.json;

      if (path === '/services/playChains') {
        assert.deepEqual(answer, { kind: 'match' });

        attempts++;

        if (!release) {
          return Response.json({ json: { kind: 'busy' } });
        }

        if (failedAt === 0) {
          failedAt = Date.now();

          return deadlines
            ? Response.json({ json: { kind: 'stopped' } })
            : new Response(null, { status: 503 });
        }
      }

      if (
        figure !== '' &&
        path === '/services/play' &&
        answer !== null &&
        typeof answer === 'object' &&
        'figures' in answer &&
        Array.isArray(answer.figures) &&
        answer.figures.length > 0
      ) {
        const figures = [{ name: figure, subject: 'wolf', amount: figure === 'play/xp' ? 1 : -1 }];

        return Response.json({ json: { ...answer, figures } });
      }

      return Response.json(body);
    },
  });

  try {
    const services = await startProcesses(
      () => {},
      (url) => {
        replay = url;

        return proxy.url.origin;
      },
    );

    try {
      const player = services.signer.startSession();

      const call = async (name: string, ...args: ReadonlyArray<unknown>): Promise<unknown> => {
        const token = await services.signer.createToken(player);

        const response = await fetch(new URL(`/players/${name}`, services.current('game').url), {
          method: 'POST',
          headers: { authorization: `Bearer ${token}` },
          body: JSON.stringify(args),
          signal: AbortSignal.timeout(3000),
        });

        assert.equal(response.status, 200, name);

        return response.json();
      };

      const create = async (name: string) => {
        const first = await call('createAvatar', {
          requestID: crypto.randomUUID(),
          name,
          way: 'trade',
        });

        assert.ok(
          first !== null &&
            typeof first === 'object' &&
            'avatar' in first &&
            first.avatar !== null &&
            typeof first.avatar === 'object' &&
            'avatarID' in first.avatar &&
            typeof first.avatar.avatarID === 'string',
        );

        return first.avatar.avatarID;
      };

      const avatarID = await create('Mira');

      await call('createSignInNumber');
      await call('takeDevice', { deviceID: 'one', signInNumber: 1, histories: [] });

      const open = async () => {
        const reply = await call('openAvatar', { avatarID, deviceID: 'one', unsentIDs: [] });

        assert.ok(
          reply !== null &&
            typeof reply === 'object' &&
            'historyID' in reply &&
            typeof reply.historyID === 'string' &&
            'news' in reply &&
            reply.news !== null &&
            typeof reply.news === 'object' &&
            'versions' in reply.news &&
            Array.isArray(reply.news.versions) &&
            'askAgainMs' in reply.news,
        );

        return {
          historyID: reply.historyID,
          versions: reply.news.versions.length,
          delay: reply.news.askAgainMs,
        };
      };

      let view = await open();

      assert.equal(view.versions, 0);

      const historyID = view.historyID;

      const entry = buildEntry({
        avatarID,
        historyID,
        previousID: historyID,
        version: 1,
        role: 'opens',
        kind: 'open-stage',
        body: null,
        playedMs: 0,
        deviceAtMs: 1,
        facts: [],
        stated: { core: null, puts: [], pay: null },
      });

      const input = {
        avatarID,
        historyID,
        deviceID: 'one',
        afterID: null,
        plan: null,
        links: [{ kind: 'entry', entry }],
      };

      const db = openBunEngine(services.gameBoot.settings.file);

      const check = async () => {
        const wait = deadlines ? 60_000 : 10_000;
        const deadline = Date.now() + wait + 10_000;

        while (view.versions === 0) {
          assert.ok(Date.now() < deadline);
          assert.equal(view.delay, 1000);

          if (!release || (failedAt !== 0 && Date.now() - failedAt < wait / 2)) {
            assert.equal(db.all('SELECT number FROM play_versions', []).length, 0);

            const reply = await call('deliver', input);

            assert.ok(reply !== null && typeof reply === 'object' && 'outcome' in reply);

            assert.deepEqual(reply.outcome, {
              kind: 'wait',
              reason: 'version-not-known-yet',
              retryAfterMs: failedAt === 0 ? 1000 : wait,
            });
          }

          release = true;

          await Bun.sleep(1000);

          view = await open();
        }

        assert.ok(attempts >= 3 && failedAt > 0 && Date.now() - failedAt >= wait - 50);
        assert.equal(view.versions, 1);
        assert.deepEqual(db.all('SELECT number FROM play_versions', []), [{ number: 1 }]);

        const reason = deadlines ? 'stopped' : 'unknown';

        console.log('Admission recovered', reason, Date.now() - failedAt, attempts);

        if (!deadlines) {
          for (const name of ['play/xp', 'fight/kills']) {
            figure = name;

            const id = name === 'play/xp' ? avatarID : await create('Nora');

            await runJourney({
              services,
              player,
              avatarID: id,
              activity: ['map-fight', '0_0'],
              mode: 'invalid-figure',
            });

            assert.match(
              String(
                db.all('SELECT hold_json FROM play_avatars WHERE id=?', [id])[0]?.['hold_json'],
              ),
              /figures/u,
            );

            const rewards = await call('readRewards', { avatarID: id, cursor: null });

            assert.deepEqual(rewards, {
              kind: 'page',
              rewards: [],
              nextCursor: null,
            });
          }
        }
      };

      try {
        await check();
      } finally {
        db.close();
      }
    } finally {
      await services.stop();
    }
  } finally {
    await proxy.stop(true);
  }
}

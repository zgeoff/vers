import assert from 'node:assert/strict';
import { pickTokenUse } from '@vers/caller';
import { featureCallSchema } from '@vers/feature-contract';
import { isJson } from '@vers/rules/fixtures';
import { makeForwarder } from '@vers/web/forwarding';
import { z } from 'zod';
import { createVisits } from '../preview/create-visits';
import { startProcesses } from '../start-processes';

const bundle = await Bun.build({
  entrypoints: ['apps/web/e2e/activity.tsx'],
  target: 'browser',
  metafile: true,
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.woff2': 'dataurl', '.woff': 'dataurl' },
});

assert.ok(bundle.metafile);

for (const path of Object.keys(bundle.metafile.inputs)) {
  assert.doesNotMatch(
    path,
    /testing\/|modules\/(?:effect-[^/]+|fight|item)\/|modules\/stats\/(?!src\/stat-names\.generated\.ts$)|modules\/rules\/(?!src\/(?:avatar\/(?:content\/is-content-document|collect-worn-ids|constants|hash-read-fact|is-slot-id|is-wear-fact|parse-build-record|parse-record-key)|is-rules|is-json|run-chain|constants|contract)\.ts$)|services\/|test-signer|src\/(?:routes\/|router\.tsx|routeTree|lib\/rpc)/u,
  );
}

export async function serveActivity(preview?: Readonly<{ origin: string; commit: string }>) {
  const sessions = createVisits(startJourney, Date.now);

  const server = Bun.serve({
    hostname: preview ? '0.0.0.0' : '127.0.0.1',
    port: preview ? 8080 : 0,
    async fetch(request, listener) {
      const url = new URL(request.url);

      const origin = preview?.origin ?? listener.url.origin;

      if (request.method === 'GET' && url.pathname === '/health') {
        return Response.json({ commit: preview?.commit ?? 'local', origin });
      }

      if (!preview && url.host !== listener.url.host) {
        return new Response(null, { status: 403 });
      }

      if (request.method === 'GET') {
        if (
          preview &&
          url.pathname === '/activity' &&
          (url.search === '?sample' || url.search === '?sample=true')
        ) {
          return new Response(
            '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>vers | Sample</title><link rel="stylesheet" href="/app.css"><div id="root"></div><script type="module" src="/app.js"></script></html>',
            { headers: { 'content-type': 'text/html' } },
          );
        }

        if (
          preview &&
          ['/app.js', '/app.css', '/input.json', '/rules.js', '/worker.js'].includes(url.pathname)
        ) {
          return new Response(Bun.file(`preview/dist${url.pathname}`));
        }

        if (url.pathname === '/' || url.pathname === '/activity') {
          const headers = new Headers({ 'content-type': 'text/html', 'cache-control': 'no-store' });

          const entry = await sessions.open();

          if (!entry) {
            return new Response('Preview busy. Try again later.', { status: 503 });
          }

          const id = entry.id;

          headers.set('set-cookie', binding(id, entry.key, origin.startsWith('https:')));

          return new Response(
            `<!doctype html><meta name="activity-visit" content="${id}"><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>vers | Activity</title><link rel="stylesheet" href="/activity.css"><div id="root"></div><script type="module" src="/activity.js"></script></html>`,
            { headers: Object.fromEntries(headers.entries()) },
          );
        }

        const asset = bundle.outputs.find((file) => file.path === `.${url.pathname}`);

        return asset ? new Response(asset) : new Response(null, { status: 404 });
      }

      if (request.method !== 'POST' || request.headers.get('origin') !== origin) {
        return new Response(null, { status: 403 });
      }

      const cookie = new Bun.CookieMap(request.headers.get('cookie') ?? '');

      const id = request.headers.get('x-activity-visit') ?? '';

      if (url.pathname === '/release') {
        await sessions.release(id, cookie.get(`versActivity-${id}`));

        return new Response(null, { status: 204 });
      }

      const key = cookie.get(`versActivity-${id}`) ?? '';
      const journey = sessions.read(id, key);

      if (!journey) {
        return new Response(null, { status: 403, headers: { 'x-activity-ended': '1' } });
      }

      const response = await journey.forwardRequest(request);

      if (response.ok && !request.headers.has('x-activity-background') && sessions.renew(id, key)) {
        const headers = new Headers(response.headers);

        headers.set('set-cookie', binding(id, key, origin.startsWith('https:')));

        return new Response(response.body, {
          status: response.status,
          headers: [...headers.entries()],
        });
      }

      return response;
    },
  });

  console.log(server.url.href);

  let sweeping = Promise.resolve();

  const timer = setInterval(() => {
    sweeping = sessions.sweep();
  }, 30_000);

  try {
    const done = preview
      ? new Promise<void>((resolve) => {
          process.once('SIGTERM', resolve);
          process.once('SIGINT', resolve);
        })
      : Bun.stdin.text();

    await done;
  } finally {
    clearInterval(timer);

    await server.stop(true);

    await sweeping;

    await sessions.close();
  }
}

async function startJourney() {
  let resumed = false;
  let withheld = false;
  let restart: Promise<void> | undefined;
  let replay = '';

  const gate = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname;

      if (
        request.method !== 'POST' ||
        (path !== '/services/playChains' && path !== '/services/play')
      ) {
        return new Response(null, { status: 404 });
      }

      const response = await fetch(new URL(path, replay), {
        method: 'POST',
        headers: request.headers,
        body: await request.arrayBuffer(),
        redirect: 'error',
      });

      if (!response.ok || resumed || path !== '/services/play') {
        return response;
      }

      // Withhold only an authenticated replay reply until the visitor resumes proof.
      withheld = true;

      await response.arrayBuffer();

      return Response.json({ json: { kind: 'busy' } });
    },
  });

  const start = async () => {
    try {
      return await startProcesses(() => {}, {
        routeReplay: (url) => {
          replay = url;

          return gate.url.origin;
        },
        generation: 42,
        content: 'recorded',
      });
    } catch (error) {
      await gate.stop(true);

      throw error;
    }
  };

  const services = await start();

  const stop = async () => {
    try {
      await restart;
    } finally {
      try {
        await gate.stop(true);
      } finally {
        await services.stop();
      }
    }
  };

  try {
    await Bun.write(`${services.directory}/example-time`, '1700000000002');

    const session = services.signer.startSession('activity');

    const forward = makeForwarder(
      { game: services.current('game').url, features: services.current('features').url },
      { clock: Date, readTrace: () => null, send: fetch },
    );

    let quote: Parameters<typeof services.signer.signYes>[1] | undefined;

    return {
      stop,
      async forwardRequest(request: Request) {
        const url = new URL(request.url);

        if (url.pathname === '/resume') {
          if (!withheld) {
            resumed = true;

            return Response.json(true);
          }

          restart ??= (async () => {
            await services.kill('game');

            resumed = true;

            await services.restart('game');
          })();

          await restart;

          return Response.json(true);
        }

        if (url.pathname === '/approve') {
          const ask = quote;

          quote = undefined;

          assert.ok(ask);

          const submitted = await request.json();

          assert.deepEqual(submitted, ask);

          const consent = await services.signer.signYes(session, ask);

          return Response.json(consent);
        }

        if (
          !/^\/api\/(?:features\/callFeature|game\/(?:createSignInNumber|takeDevice|openAvatar|readRecords|revealNodes|readContent|readRulesFile|readRewards|readGoods|createAvatar|listAvatars|deliver))$/u.test(
            url.pathname,
          ) ||
          url.search
        ) {
          return new Response(null, { status: 404 });
        }

        const headers = new Headers({ 'content-type': 'application/json' });

        const app = request.headers.get('x-vers-app');

        if (app !== null && app !== '') {
          headers.set('x-vers-app', app);
        }

        const use = pickTokenUse(url.pathname.slice(url.pathname.lastIndexOf('/') + 1));

        const token = await services.signer.createToken(session, use);

        headers.set('authorization', `Bearer ${token}`);

        if (restart) {
          await restart;
        }

        const asked = url.pathname === '/api/features/callFeature' ? request.clone() : null;

        const result = await forward(new Request(request, { headers }), '127.0.0.1');

        if (asked && result.ok) {
          const sent: unknown = await asked.json();

          const call = z.object({ json: featureCallSchema }).parse(sent).json;

          const body: unknown = await result.clone().json();

          const reply = isRow(body) ? body['json'] : undefined;

          if (
            isRow(reply) &&
            reply['kind'] === 'answered' &&
            isRow(reply['answer']) &&
            reply['answer']['kind'] === 'needs-yes'
          ) {
            const ask = reply['answer']['ask'];

            assert.ok(
              isRow(ask) &&
                typeof ask['key'] === 'string' &&
                isJson(ask['moves']) &&
                Array.isArray(ask['moves']),
            );

            quote = {
              by: call.avatarID,
              feature: call.feature,
              key: ask['key'],
              moves: ask['moves'],
            };
          }
        }

        return result;
      },
    };
  } catch (error) {
    await stop();

    throw error;
  }
}

function isRow(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

if (import.meta.main) {
  await serveActivity();
}

function binding(id: string, key: string, secure: boolean) {
  return `versActivity-${id}=${key}; Max-Age=900; Path=/; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

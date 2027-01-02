import { RPCHandler } from '@orpc/server/fetch';
import { VerificationTypeSchema } from '@vers/accounts-contract';
import { ERROR_STATUS_MAP } from '@vers/contract-base';
import { createDemoSeed, resolveSessionContext } from '@vers/mock-services';
import { accountsRouter } from '@vers/mock-services/accounts';
import { verificationCollection } from '@vers/mock-services/db';
import { match } from 'ts-pattern';

await createDemoSeed();

const accounts = new RPCHandler(accountsRouter, { errorStatuses: ERROR_STATUS_MAP });
const url = new URL(process.env['ACCOUNTS_SERVICE_URL'] ?? 'http://localhost:3002');

Bun.serve({
  fetch: handleRequest,

  // never the wildcard interface: the router accepts unverified bearer subjects and exposes
  // mutating procedures, so nothing beyond this host may reach it
  hostname: url.hostname,
  port: Number(url.port),
});

console.log(`mock accounts listening on ${url.origin}`);

async function handleRequest(request: Request): Promise<Response> {
  const pathname = new URL(request.url).pathname;

  if (pathname === '/health') {
    return Response.json({ ok: true });
  }

  if (pathname === '/test/verification-code') {
    return serveVerificationCode(request);
  }

  const handled = await accounts.handle(request, {
    context: resolveSessionContext(request),
    prefix: '/services',
  });

  return match(handled)
    .with({ matched: true }, (answered) => answered.response)
    .with({ matched: false }, () => new Response(null, { status: 404 }))
    .exhaustive();
}

function serveVerificationCode(request: Request): Response {
  const searchParams = new URL(request.url).searchParams;

  const target = searchParams.get('target');
  const type = VerificationTypeSchema.safeParse(searchParams.get('type'));

  if (target === null || !type.success) {
    return new Response(null, { status: 400 });
  }

  const verification = verificationCollection.findFirst((query) =>
    query.where({ target, type: type.data }),
  );

  return verification === undefined
    ? new Response(null, { status: 404 })
    : Response.json({ code: verification.code });
}

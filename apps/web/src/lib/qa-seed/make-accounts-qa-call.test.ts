import { expect, mock, onTestFinished, test } from 'bun:test';
import * as jose from 'jose';
import { makeAccountsQACall } from './make-accounts-qa-call';

test('it answers 503 to a redirect, and sends the password to no other address', async () => {
  const answerOther = mock(() => new Response('{}'));
  const other = Bun.serve({ fetch: answerOther, hostname: '127.0.0.1', port: 0 });

  onTestFinished(() => other.stop(true));

  const accounts = Bun.serve({
    fetch: () => new Response(null, { status: 307, headers: { location: other.url.href } }),
    hostname: '127.0.0.1',
    port: 0,
  });

  onTestFinished(() => accounts.stop(true));

  const keys = await jose.generateKeyPair('Ed25519', { extractable: true });

  const call = makeAccountsQACall({
    address: accounts.url.href,
    signingKey: await jose.exportPKCS8(keys.privateKey),
    readTrace: () => {},
  });

  const request = new Request('http://app.test/api/qa/qa/createUser', {
    body: JSON.stringify({ json: { password: 'placeholder-password' } }),
    method: 'POST',
  });

  const reply = await call(request, 'qa/createUser');

  expect(reply.status).toBe(503);
  expect(answerOther).not.toHaveBeenCalled();
});

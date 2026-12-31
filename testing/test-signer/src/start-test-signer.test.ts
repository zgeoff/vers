import { expect, onTestFinished, test } from 'bun:test';
import { createAccountsClient } from '@vers/accounts-http';
import { openLink } from '@vers/caller';
import { startListener } from '@vers/service-http';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import { startTestSigner } from './start-test-signer';

test('it signs a token that a service reads as its player', async () => {
  const clock = { now: () => 100_000 };

  const signer = await startTestSigner({ clock, port: 0, gameKeys: [] });

  onTestFinished(signer.stop);

  const session = signer.startSession('ada');

  const token = await signer.createToken(session, 'play');

  const services = {
    game: [],
    operator: [],
    features: [],
    web: [],
    release: [],
  };

  const server = await startListener(
    {
      clock,
      hostname: '127.0.0.1',
      settings: {
        service: 'features',
        port: 0,
        release: 'test',
        file: ':memory:',
        fightsAtOnce: 1,
        threads: 1,
        publicKeys: { ...signer.publicKeys, services },
        root: new Uint8Array(),
        urls: {},
      },
    },
    (link) =>
      openLink(link, {
        handlePlayerCall: (_request: unknown, player: unknown) =>
          Promise.resolve(Response.json(player)),
      }),
  );

  onTestFinished(server.stop);

  const result = await fetch(new URL('/players/callFeature', server.url), {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
  });

  await expect(result.json()).resolves.toStrictEqual({ ...session, use: 'play' });
});

test('it signs a yes for a live session alone', async () => {
  const signer = await startTestSigner({ clock: { now: () => 100_000 }, port: 0, gameKeys: [] });

  onTestFinished(signer.stop);

  const session = signer.startSession('ada');
  const input = { feature: 'trial', by: 'a', key: 'one', moves: [] };

  const live = await signer.signYes(session, input);

  signer.endSession(session.sessionID);

  const ended = await signer.signYes(session, input);

  const signature: unknown = expect.stringMatching(/^[\w-]{86}$/u);

  expect([live, ended]).toMatchObject([
    { kind: 'signed', consent: { by: 'a', untilMs: 400_000, signature } },
    { kind: 'signed-out' },
  ]);
});

test('it tells the game that a session is live only for its own account, until it ends', async () => {
  const clock = { now: () => 100_000 };

  const keys = await generateKeyPair('Ed25519', { extractable: true });

  const gameKeys = [await exportSPKI(keys.publicKey)];

  const signer = await startTestSigner({ clock, port: 0, gameKeys });

  onTestFinished(signer.stop);

  const client = createAccountsClient({
    from: 'game',
    origin: signer.url,
    privateKey: await exportPKCS8(keys.privateKey),
    clock,
    send: (request) => fetch(request),
    readTrace: () => {},
  });

  const session = signer.startSession('ada');

  const live = await client.readSession(session);
  const other = await client.readSession({ ...session, accountID: 'bea' });

  signer.endSession(session.sessionID);

  const ended = await client.readSession(session);

  expect([live, other, ended]).toStrictEqual([
    { kind: 'live', isQA: false },
    { kind: 'ended' },
    { kind: 'ended' },
  ]);
});

import { expect, onTestFinished, test } from 'bun:test';
import { openLink } from '@vers/caller';
import { startListener } from '@vers/service-http';
import { startTestSigner } from './start-test-signer';

test('it passes only the signed player to a feature call', async () => {
  const clock = { now: () => 100_000 };

  const signer = await startTestSigner({ clock, port: 0, gameKeys: [] });

  onTestFinished(signer.stop);

  const session = signer.startSession('ada');

  const token = await signer.createToken(session);

  const services = {
    accounts: [],
    game: [],
    operator: [],
    features: [],
    publisher: [],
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
        call: (player: unknown, sent: unknown) =>
          Promise.resolve({ kind: 'answered', answer: { player, sent } }),
      }),
  );

  onTestFinished(server.stop);

  const sent = { feature: 'trial', name: 'read', avatarID: 'a', input: null };

  const send = (args: unknown) =>
    fetch(new URL('/players/call', server.url), {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify(args),
    });

  const result = await send([sent]);

  expect(result.status).toBe(200);

  await expect(result.json()).resolves.toStrictEqual({
    kind: 'answered',
    answer: { player: session, sent },
  });

  const extra = await send([{ ...sent, accountID: 'ben' }]);

  expect(extra.status).toBe(400);
});

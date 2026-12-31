import { expect, onTestFinished, test } from 'bun:test';
import { openLink } from '@vers/caller';
import { startListener } from '@vers/service-http';
import { startTestSigner } from './start-test-signer';

test('it signs a token that a service reads as its player', async () => {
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
        handlePlayerCall: (_request: unknown, player: unknown) =>
          Promise.resolve(Response.json(player)),
      }),
  );

  onTestFinished(server.stop);

  const result = await fetch(new URL('/players/callFeature', server.url), {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
  });

  await expect(result.json()).resolves.toStrictEqual(session);
});

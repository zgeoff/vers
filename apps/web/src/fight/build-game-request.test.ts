import { expect, onTestFinished, test } from 'bun:test';
import { APP_NUMBER } from '@vers/device';
import { makeForwarder } from '../forwarding';
import { buildGameRequest } from './build-game-request';
import { createGameClient } from './create-game-client';

test('it forwards the device app number and reward cursor to the game', async () => {
  const input = { avatarID: 'avatar', cursor: null };

  const game = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: async (request) => {
      const args: unknown = await request.json();

      return Response.json({
        path: new URL(request.url).pathname,
        app: request.headers.get('x-vers-app'),
        args,
      });
    },
  });

  onTestFinished(() => game.stop(true));

  const forward = makeForwarder({ game: game.url.origin }, Date, fetch);
  const request = buildGameRequest('http://web.test', 'readRewards', [input]);

  const response = await forward(request, '127.0.0.1');
  const received: unknown = await response.json();

  expect(received).toStrictEqual({
    path: '/players/readRewards',
    app: String(APP_NUMBER),
    args: [input],
  });
});

test('it rejects malformed successful game replies before use', async () => {
  for (const value of [
    null,
    { kind: 'created', avatar: { name: 'Sage' } },
    { kind: 'too-many', most: 6 },
  ]) {
    const game = createGameClient('http://web.test', () => Promise.resolve(Response.json(value)));

    const reply = await game.createAvatar({ name: 'Sage', way: 'trade', requestID: 'one' });

    expect(reply.kind).toBe('no-answer');
  }
});

test('it rejects zero attack time on a successful content response', async () => {
  const content = {
    contentVersion: '1',
    activities: [],
    items: { bases: [], affixes: [], crafts: [] },
    counted: [],
    drops: [],
    encounter: {
      contentVersion: '1',
      archetypes: [
        {
          id: 'wolf',
          name: 'Wolf',
          baseLevel: 1,
          baseLife: 30,
          baseXP: 10,
          lines: [],
          skills: [{ id: 'weapon', damageMilli: 10_000 }],
        },
      ],
      pools: [{ id: 'woods', entries: [{ archetypeID: 'wolf', weight: 1 }] }],
      tuning: {
        waveCountMin: 1,
        waveCountMax: 1,
        waveSizeMin: 1,
        waveSizeMax: 1,
        difficultyScalingFactor: 1,
      },
    },
  };

  for (const attackMs of [0, 25]) {
    const archetypes = content.encounter.archetypes.map((enemy) => ({
      ...enemy,
      skills: enemy.skills.map((skill) => ({ ...skill, attackMs })),
    }));

    const data = { ...content, encounter: { ...content.encounter, archetypes } };
    const client = createGameClient('http://web.test', () => Promise.resolve(Response.json(data)));

    const result = await client.readContent({ contentVersion: content.contentVersion });

    const expected = attackMs === 0 ? 'no-answer' : 'answered';

    expect(result.kind).toBe(expected);
  }
});

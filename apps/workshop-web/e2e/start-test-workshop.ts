import { startWorld } from '@vers/core-simulator';
import invariant from 'tiny-invariant';
import { startApp } from '../src/start-app';
import { startPage } from '../src/start-page';
import { createPlayer } from './create-player';

// Serves the page over a whole running game, with one player whom the tests move with these calls.
// this seed's first fight drops a vest
const world = await startWorld(21);

const workshop = await startApp({
  folder: process.env['WORKSHOP_FOLDER'],
  game: {
    name: 'the test game',
    content: world.readContentStore(),
    readRulesFile: async (fileHash) => {
      const file = await world.callGame((client) => client.readRulesFile({ fileHash }));

      return file.source;
    },
  },
});

await startPage({ ...workshop, port: Number(process.env['WORKSHOP_PORT']) });

const player = await createPlayer(world);

const calls = new Map<string, () => Promise<unknown>>([
  ['/start-fight', player.startFight],
  ['/finish-fight', player.finishFight],
  ['/state', player.readState],
]);

Bun.serve({
  hostname: '127.0.0.1',
  port: Number(process.env['PLAYER_PORT']),
  fetch: async (request) => {
    const call = calls.get(new URL(request.url).pathname);

    invariant(call, 'The player has no such call');

    const answer = await call();

    return Response.json(answer);
  },
});

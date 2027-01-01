import { SourceTextModule } from 'node:vm';
import { createChainPlayer } from './create-chain-player';
import { createFightPlayer } from './create-fight-player';

async function importRules(source: string) {
  const rules = new SourceTextModule(source);

  await rules.link(() => {
    throw new Error('Rules must be self-contained');
  });

  await rules.evaluate();

  return rules.namespace;
}

const playChains = createChainPlayer(importRules);
const play = createFightPlayer(importRules);

type Request = { fight: Parameters<typeof play>[0] } | { chains: Parameters<typeof playChains> };

const request = Promise.withResolvers<Request>();

addEventListener('message', (event: MessageEvent<Request>) => {
  request.resolve(event.data);
});

const data = await request.promise;

try {
  const answer = 'fight' in data ? await play(data.fight) : await playChains(...data.chains);

  postMessage(answer);
} catch (error) {
  const played = 'fight' in data ? data.fight.entry.id : 'the shared chains';

  console.error('Rules crashed', played, error);

  const stopped = 'fight' in data ? { kind: 'stopped', reason: 'crashed' } : { kind: 'stopped' };

  postMessage(stopped);
}

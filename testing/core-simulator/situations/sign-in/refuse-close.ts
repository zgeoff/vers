import type { GameClient } from '@vers/device';
import type { World } from '../../start-world';

type Deliver = GameClient['deliver'];

// Lands a request's links up to its first close, and answers that the game never takes that close.
export async function refuseClose(
  world: World,
  input: Parameters<Deliver>[0],
  send: () => ReturnType<Deliver>,
): ReturnType<Deliver> {
  const index = input.links.findIndex(
    (link) => link.kind === 'entry' && link.entry.role === 'closes',
  );

  const refused = input.links[index];

  if (refused?.kind !== 'entry') {
    return send();
  }

  const reply = await world.deliver({ ...input, links: input.links.slice(0, index) });

  return {
    kind: 'answered',
    value: {
      ...reply,
      outcome: { kind: 'never', reason: 'malformed', fromID: refused.entry.id },
    },
  };
}

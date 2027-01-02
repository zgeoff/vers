import type { Link } from '@vers/caller';
import { z } from 'zod';
import { pagePlayer } from './page-player';
import { PortRefusalError } from './ports/port-refusal-error';
import { serveHealth } from './ports/serve-health';
import { servePortCalls } from './ports/serve-port-calls';
import type { PagePlayer, SaveCalls } from './types';

const reply = z.promise(z.unknown());
const call = z.function({ input: [pagePlayer, z.unknown()], output: reply });
const featureCalls = z.object({ call });

interface FeaturesLinkParts {
  readonly pagePort: MessagePort;
  readonly accountID: string;
  readonly release: string;

  // what the device asks about the save itself, each with one value
  readonly saveCalls?: SaveCalls;
}

export function createFeaturesLink(parts: FeaturesLinkParts): Link<unknown> {
  const saves = new Map(Object.entries(parts.saveCalls ?? {}));

  const player: PagePlayer = { accountID: parts.accountID, sessionID: null };

  return {
    open: (given) => {
      const calls = featureCalls.parse(given);

      const page = servePortCalls(parts.pagePort, (name, args) => {
        const saveCall = saves.get(name);

        if (saveCall) {
          return saveCall(args[0]);
        }

        if (name !== 'call') {
          throw new PortRefusalError('not-found');
        }

        return calls.call(player, args[0]);
      });

      serveHealth(parts.pagePort, 'features', parts.release);

      return Promise.resolve(page);
    },
  };
}

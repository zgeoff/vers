import { match } from 'ts-pattern';
import type { Trick } from '../types';
import { readChangedRequest } from './read-changed-request';
import { readInflatedRequest } from './read-inflated-request';
import { readOverstatedStart } from './read-overstated-start';
import { readSentFightID } from './read-sent-fight-id';

interface ForgedRequest {
  // a trick stays armed until the game takes a request that carries it
  readonly onAnswer: (isAccepted: boolean) => void;
  readonly request: Request;
}

export interface RequestForger {
  // the server turns away the next fight that starts, each time the device sends it
  readonly armRefusal: () => void;
  readonly armTrick: (trick: Trick) => void;
  readonly readRequest: (request: Request, procedure: string) => Promise<ForgedRequest>;
  readonly recordFight: (fightID: string) => void;
}

// Changes what one device sends, between the honest client and the server.
export function createRequestForger(): RequestForger {
  let trick: null | Trick = null;
  let isRefusalArmed = false;

  const refusedFightIDs = new Set<string>();

  return {
    armRefusal: () => {
      isRefusalArmed = true;
    },
    armTrick: (next) => {
      trick = next;
    },
    readRequest: async (request, procedure) => {
      if (procedure === 'advanceActivity') {
        const fightID = await readSentFightID(request.clone());

        const sent = refusedFightIDs.has(fightID) ? await readOverstatedStart(request) : request;

        return { onAnswer: () => {}, request: sent };
      }

      if (trick === null || procedure !== 'trackActivityProgress') {
        return { onAnswer: () => {}, request };
      }

      const forged = await match(trick)
        .with('change-fight', () => readChangedRequest(request))
        .with('claim-extra-xp', () => readInflatedRequest(request))
        .exhaustive();

      return {
        onAnswer: (isAccepted) => {
          if (isAccepted) {
            trick = null;
          }
        },
        request: forged,
      };
    },
    recordFight: (fightID) => {
      if (isRefusalArmed) {
        isRefusalArmed = false;

        refusedFightIDs.add(fightID);
      }
    },
  };
}

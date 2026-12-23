import { CheckpointBatchEntrySchema } from '@vers/contract-activity';
import { isOneOf } from '@zgeoff/std';
import { z } from 'zod';
import type { DeliveryTrick, StartTrick, Trick } from '../types';
import { buildForgedRequest } from './build-forged-request';
import { buildForgedStart } from './build-forged-start';
import { buildForgedSteps } from './build-forged-steps';
import { StartBodySchema } from './start-body-schema';

interface ForgedRequest {
  // a trick stays armed until the game knows the fight and has judged a request that carries it
  readonly onAnswer: (status: number) => void;
  readonly request: Request;
}

export interface RequestForger {
  // the server turns away the next fight that starts, each time the device sends it
  readonly armRefusal: () => void;
  readonly armTrick: (trick: Trick) => void;

  // what was armed and never sent
  readonly collectUnspent: () => ReadonlyArray<string>;
  readonly readRequest: (request: Request, procedure: string) => Promise<ForgedRequest>;
  readonly recordFight: (fightID: string) => void;
}

const START_TRICKS = [
  'change-enemy',
  'change-luck',
  'claim-more-strength',
  'follow-next-fight',
] as const satisfies ReadonlyArray<StartTrick>;

const DeliveryBodySchema = z.looseObject({
  json: z.looseObject({ checkpoints: z.array(CheckpointBatchEntrySchema) }),
});

const NOT_FOUND_STATUS = 404;

// Changes what one device sends, between the honest client and the server.
export function createRequestForger(): RequestForger {
  let startTrick: null | StartTrick = null;
  let deliveryTrick: DeliveryTrick | null = null;
  let isRefusalArmed = false;
  const fightIDs: Array<string> = [];

  // a forged start is sent the same way each time, as a device that believed in it would
  const forgedStarts = new Map<string, StartTrick>();

  const readForgedStart = async (request: Request): Promise<Request | undefined> => {
    const sent: unknown = await request.json();

    const body = StartBodySchema.parse(sent);
    const start = body.json.activityStart;
    const fightID = body.json.activityID;
    const trick = forgedStarts.get(fightID) ?? startTrick;

    if (start === undefined || trick === null) {
      return undefined;
    }

    const forged = buildForgedStart(start, trick, fightIDs[fightIDs.indexOf(fightID) + 1]);

    if (forged === undefined) {
      return undefined;
    }

    forgedStarts.set(fightID, trick);

    startTrick = trick === startTrick ? null : startTrick;

    return buildForgedRequest(request, { ...body, json: { ...body.json, activityStart: forged } });
  };

  const readForgedDelivery = async (request: Request): Promise<Request | undefined> => {
    if (deliveryTrick === null) {
      return undefined;
    }

    const sent: unknown = await request.json();

    const body = DeliveryBodySchema.parse(sent);
    const checkpoints = buildForgedSteps(body.json.checkpoints, deliveryTrick);

    return checkpoints === undefined
      ? undefined
      : buildForgedRequest(request, { ...body, json: { ...body.json, checkpoints } });
  };

  return {
    armRefusal: () => {
      isRefusalArmed = true;
    },
    armTrick: (trick) => {
      if (isOneOf(trick, START_TRICKS)) {
        startTrick = trick;
      } else {
        deliveryTrick = trick;
      }
    },
    collectUnspent: () => [
      ...(startTrick === null ? [] : [startTrick]),
      ...(deliveryTrick === null ? [] : [deliveryTrick]),
      ...(isRefusalArmed ? ['refuse-next-fight'] : []),
    ],
    readRequest: async (request, procedure) => {
      if (procedure === 'advanceActivity') {
        const forged = await readForgedStart(request.clone());

        return { onAnswer: () => {}, request: forged ?? request };
      }

      if (procedure === 'trackActivityProgress') {
        const forged = await readForgedDelivery(request.clone());

        return {
          onAnswer: (status) => {
            deliveryTrick =
              forged === undefined || status === NOT_FOUND_STATUS ? deliveryTrick : null;
          },
          request: forged ?? request,
        };
      }

      return { onAnswer: () => {}, request };
    },
    recordFight: (fightID) => {
      fightIDs.push(fightID);

      if (isRefusalArmed) {
        isRefusalArmed = false;

        forgedStarts.set(fightID, 'claim-more-strength');
      }
    },
  };
}

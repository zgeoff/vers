import { AdvanceBodySchema } from './advance-body-schema';
import type { PlayLedger } from './create-play-ledger';
import { TrackBodySchema } from './track-body-schema';

interface AnsweredRequest {
  readonly body: Request;
  readonly isAccepted: boolean;
  readonly procedure: string;
}

export async function recordRequest(
  ledger: PlayLedger,
  answered: Readonly<AnsweredRequest>,
): Promise<void> {
  if (answered.procedure === 'trackActivityProgress' && answered.isAccepted) {
    const sent: unknown = await answered.body.json();

    const body = TrackBodySchema.parse(sent);

    ledger.recordDelivered(body.json.activityID, body.json.checkpoints);
  }

  if (answered.procedure === 'advanceActivity') {
    const sent: unknown = await answered.body.json();

    const body = AdvanceBodySchema.parse(sent);
    let fightID = body.json.activityID;

    if (body.json.activityStart !== undefined) {
      ledger.recordFight(fightID, body.json.activityStart.scopeID);
    }

    for (const continuation of body.json.continuations) {
      if (answered.isAccepted) {
        ledger.recordDelivered(fightID, continuation.checkpoints);
      } else {
        // the server stores one continuation at a time, so a refusal can follow some it kept
        ledger.recordUnclear(fightID, continuation.checkpoints);
      }

      ledger.recordContinued(fightID, continuation.id);

      fightID = continuation.id;
    }
  }
}

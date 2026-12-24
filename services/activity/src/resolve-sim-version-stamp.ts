import type { DB } from '@vers/db';
import type { SimVersionRow } from '@vers/sim-registry';
import { isSimVersionEnded, readCurrentSimVersion, readSimVersion } from '@vers/sim-registry';
import type { Kysely } from 'kysely';
import invariant from 'tiny-invariant';
import { recordContentIncompatibleRejection } from './metrics/record-content-incompatible-rejection';
import type { SimVersionProblemPayload } from './types';

interface SimVersionStampErrors {
  readonly SIM_VERSION_EXPIRED: (payload: SimVersionProblemPayload) => Error;
  readonly SIM_VERSION_UNKNOWN: (payload: SimVersionProblemPayload) => Error;
}

export async function resolveSimVersionStamp(
  db: Kysely<DB>,
  requested: string | undefined,
  contentVersion: string,
  errors: SimVersionStampErrors,
): Promise<string> {
  // read before the requested row: a deploy that lands between the two reads restarts the replaced
  // version's days, so a start under either version still passes
  const current = await readCurrentSimVersion(db);

  const currentSimVersion = current?.engineHash ?? null;

  if (requested === undefined) {
    if (current === undefined) {
      throw errors.SIM_VERSION_UNKNOWN({ data: { currentSimVersion } });
    }

    if (!isContentVersionSupported(current, contentVersion)) {
      recordContentIncompatibleRejection('fallback');
      throw errors.SIM_VERSION_EXPIRED({ data: { currentSimVersion } });
    }

    return current.engineHash;
  }

  const version = await readSimVersion(db, requested);

  if (version === undefined) {
    throw errors.SIM_VERSION_UNKNOWN({ data: { currentSimVersion } });
  }

  if (isSimVersionEnded(version, { currentEngineHash: current?.engineHash, now: new Date() })) {
    throw errors.SIM_VERSION_EXPIRED({ data: { currentSimVersion } });
  }

  if (!isContentVersionSupported(version, contentVersion)) {
    recordContentIncompatibleRejection('requested');
    throw errors.SIM_VERSION_EXPIRED({ data: { currentSimVersion } });
  }

  return requested;
}

function isContentVersionSupported(row: SimVersionRow, contentVersion: string): boolean {
  const requested = Number(contentVersion);
  const supported = Number(row.maxContentVersion);

  invariant(
    !Number.isNaN(requested) && !Number.isNaN(supported),
    'content versions are numeric strings',
  );

  return requested <= supported;
}

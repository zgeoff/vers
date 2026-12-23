import type { DB } from '@vers/db';
import { buildCurrentEngineHashQuery } from '@vers/sim-registry';
import type { Kysely } from 'kysely';
import type { RestoreDrillCheck } from './types';

export async function readSimVersionChecks(
  db: Kysely<DB>,
  runningEngineHash: string,
): Promise<ReadonlyArray<RestoreDrillCheck>> {
  const currentEngineHash = buildCurrentEngineHashQuery(db);

  const [unverifiedWorkWithoutEngine, activitiesWithoutContent] = await Promise.all([
    db
      .selectFrom('activities')
      .leftJoin('simVersions as engine', 'engine.engineHash', 'activities.simVersion')
      .select(['activities.id', 'activities.simVersion'])
      .whereRef('activities.appendedHead', '>', 'activities.verifiedHead')

      // a parked activity already waits on an operator for its engine
      .where('activities.status', 'not in', ['parked', 'rejected'])
      .where((eb) => {
        // the replay service runs its own engine in-process, before it reads the registry
        const ended = eb.and([
          eb('engine.retainedUntil', '<=', new Date()),
          eb('engine.engineHash', 'is distinct from', currentEngineHash),
        ]);

        const unreplayable = eb.or([
          eb('engine.engineHash', 'is', null),
          eb('engine.status', '!=', 'active'),
          ended,
        ]);

        return eb.and([eb('activities.simVersion', '!=', runningEngineHash), unreplayable]);
      })
      .orderBy('activities.id')
      .execute(),
    db
      .selectFrom('activities')
      .leftJoin('contentVersions as content', 'content.contentVersion', 'activities.contentVersion')
      .select(['activities.id', 'activities.contentVersion'])
      .where('content.contentVersion', 'is', null)
      .orderBy('activities.id')
      .execute(),
  ]);

  return [
    {
      area: 'retained-sim-versions',
      name: 'unverified work pins a retained sim version',
      violations: unverifiedWorkWithoutEngine.map(
        (row) => `activity ${row.id} on sim version ${row.simVersion}`,
      ),
    },
    {
      area: 'retained-sim-versions',
      name: 'every activity’s content version is published',
      violations: activitiesWithoutContent.map(
        (row) => `activity ${row.id} on content version ${row.contentVersion}`,
      ),
    },
  ];
}

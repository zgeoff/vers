import { createId } from '@paralleldrive/cuid2';
import { readContentDocument, readCurrentContentVersion } from '@vers/content-registry';
import type { QAAccount } from '@vers/contract-activity';
import type { SecretRef } from '@vers/contract-keys';
import type { DB } from '@vers/db';
import { toJSON } from '@vers/db';
import { buildLevelFromXP, buildXPThreshold } from '@vers/idle-core';
import { isUniqueViolation } from '@vers/service-utils';
import { readCurrentSimVersion } from '@vers/sim-registry';
import type { Kysely } from 'kysely';
import { planQARuns } from './plan-qa-runs';
import type { AvatarKeys, QARunsPlan, SeedEntropy } from './types';

export interface ApplyQASeedDeps {
  readonly db: Kysely<DB>;
  readonly readAvatarKeys: (avatarID: string) => Promise<AvatarKeys>;
}

export interface ApplyQASeedInput {
  readonly avatarName: string;
  readonly entropy: SeedEntropy;
  readonly keyVersion: number;
  readonly level: number;
  readonly now: Date;
  readonly runs: number;
  readonly secretRef: SecretRef;
  readonly secretVersion: number;
  readonly userID: string;
}

export type QASeedOutcome =
  | { readonly account: QAAccount; readonly kind: 'created' }
  | { readonly kind: 'avatar-name-taken' };

export async function applyQASeed(
  deps: Readonly<ApplyQASeedDeps>,
  input: Readonly<ApplyQASeedInput>,
): Promise<QASeedOutcome> {
  const holder = await readAvatarByName(deps.db, input.avatarName);

  if (holder !== undefined) {
    return { kind: 'avatar-name-taken' };
  }

  const avatarID = createId();
  const startXP = buildXPThreshold(input.level);
  const plan = input.runs > 0 ? await planRuns(deps, input, avatarID, startXP) : undefined;
  const finalXP = plan?.finalXP ?? startXP;

  try {
    await writeAccount(deps.db, { avatarID, finalXP, input, plan });
  } catch (error) {
    // a concurrent seed of the same name commits between the read above and this write
    const raced = isUniqueViolation(error)
      ? await readAvatarByName(deps.db, input.avatarName)
      : undefined;

    if (raced === undefined) {
      throw error;
    }

    return { kind: 'avatar-name-taken' };
  }

  return {
    account: {
      avatar: {
        id: avatarID,
        level: buildLevelFromXP(finalXP),
        name: input.avatarName,
        xp: finalXP,
      },
      runs: (plan?.runs ?? []).map((run) => ({
        checkpoints: run.checkpoints.length,
        id: run.activity.id,
        items: run.items.length,
        outcome: run.outcome,
        xpDelta: run.xpDelta,
      })),
    },
    kind: 'created',
  };
}

function readAvatarByName(db: Kysely<DB>, name: string): Promise<{ id: string } | undefined> {
  return db.selectFrom('avatars').select('id').where('name', '=', name).executeTakeFirst();
}

async function planRuns(
  deps: Readonly<ApplyQASeedDeps>,
  input: Readonly<ApplyQASeedInput>,
  avatarID: string,
  startXP: number,
): Promise<QARunsPlan> {
  const simVersion = await readCurrentSimVersion(deps.db);

  if (simVersion === undefined) {
    throw new Error('the sim_versions registry has no active version to stamp on a run');
  }

  const contentVersion = await readCurrentContentVersion(deps.db);

  if (contentVersion === undefined) {
    throw new Error('the content registry has no current version to run against');
  }

  const document = await readContentDocument(deps.db, contentVersion);

  if (document === undefined) {
    throw new Error(`current content version ${contentVersion} is not published`);
  }

  const keys = await deps.readAvatarKeys(avatarID);

  return planQARuns({
    activityIDs: Array.from({ length: input.runs }, () => `act_${createId()}`),
    avatarID,
    document,
    genesisSeed: input.entropy.genesisSeed,
    keyVersion: input.keyVersion,
    now: input.now,
    rollKey: keys.rollKey,
    scopeSecret: keys.scopeSecret,
    secretRef: input.secretRef,
    secretVersion: input.secretVersion,
    simVersion: simVersion.engineHash,
    startXP,
    userSeed: input.entropy.userSeed,
  });
}

interface WriteAccountInput {
  readonly avatarID: string;
  readonly finalXP: number;
  readonly input: Readonly<ApplyQASeedInput>;
  readonly plan: QARunsPlan | undefined;
}

async function writeAccount(db: Kysely<DB>, account: Readonly<WriteAccountInput>): Promise<void> {
  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('avatars')
      .values({
        id: account.avatarID,
        isQa: true,
        level: buildLevelFromXP(account.finalXP),
        name: account.input.avatarName,
        seed: account.input.entropy.userSeed,
        userId: account.input.userID,
        xp: account.finalXP,
      })
      .execute();

    await trx
      .insertInto('activeAvatars')
      .values({ avatarId: account.avatarID, userId: account.input.userID })
      .execute();

    if (account.plan !== undefined) {
      await writeRuns(trx, account.plan, account.avatarID);
    }
  });
}

async function writeRuns(trx: Kysely<DB>, plan: QARunsPlan, avatarID: string): Promise<void> {
  await trx.insertInto('activityChains').values(plan.chain).execute();

  for (const run of plan.runs) {
    await trx.insertInto('activities').values(run.activity).execute();

    await trx
      .insertInto('activityCheckpoints')
      .values(
        run.checkpoints.map((checkpoint) => ({
          activityId: run.activity.id,
          hash: checkpoint.hash,
          payload: toJSON(checkpoint.payload),
          prevHash: checkpoint.prevHash,
          version: checkpoint.version,
        })),
      )
      .execute();

    if (run.items.length > 0) {
      await trx.insertInto('avatarItems').values(run.items).execute();
    }
  }

  if (plan.clearedNodeIDs.length > 0) {
    await trx
      .insertInto('avatarGrants')
      .values(plan.clearedNodeIDs.map((key) => ({ avatarId: avatarID, key, kind: 'first_clear' })))
      .execute();
  }
}

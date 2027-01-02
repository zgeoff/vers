import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pickTokenUse } from '@vers/caller';
import { featureAnswerSchema } from '@vers/feature-contract';
import type { FeatureCall } from '@vers/feature-contract';
import type { Ask, Consent } from '@vers/ledger-contract';
import { openBunEngine } from '@vers/sqlite-bun';
import { callWithYes } from '@vers/test-signer/call-with-yes';
import { isRecord } from '@zgeoff/std';
import { sendPlayerCall } from './calls/send-player-call';
import { playForItem } from './play-for-item';
import { startProcesses } from './processes/start-processes';

type Json = FeatureCall['input'];

type Step =
  | { kind: 'call'; feature: string; name: string; sent: Json }
  | { kind: 'pass-time'; durationMs: number }
  | { kind: 'fight'; activityID: string; nodeID: string };

export async function playExampleFight(first: string | null, fight: () => Promise<string | null>) {
  const dropped = await fight();

  return first ?? dropped;
}

export async function startOnlineExample() {
  const services = await startProcesses(() => {});

  try {
    const session = services.signer.startSession();

    const post = async (service: 'game' | 'features', name: string, input?: unknown) => {
      const token = await services.signer.createToken(session, pickTokenUse(name));

      return sendPlayerCall({ url: services.current(service).url, token }, name, input);
    };

    const created = await post('game', 'createAvatar', {
      requestID: crypto.randomUUID(),
      name: 'Sage',
      way: 'trade',
    });

    assert.ok(isRecord(created) && isRecord(created['avatar']));

    const avatarID = created['avatar']['avatarID'];

    assert.ok(typeof avatarID === 'string');

    const issued = await post('game', 'createSignInNumber');

    assert.ok(isRecord(issued));

    const taken = await post('game', 'takeDevice', {
      deviceID: 'one',
      signInNumber: issued['signInNumber'],
      histories: [],
    });

    assert.ok(isRecord(taken) && taken['kind'] === 'taken');

    let nowMs = Date.now();
    let drop: string | null = null;
    let fights = 0;
    const time = join(services.directory, 'example-time');

    writeFileSync(time, String(nowMs));

    const rows = openBunEngine(services.featuresBoot.settings.file);

    const runFight = async (activityID: string, nodeID: string) => {
      drop = await playExampleFight(drop, () =>
        playForItem(services, session, avatarID, activityID, nodeID),
      );

      fights++;

      const deadline = Date.now() + 8000;

      for (;;) {
        const [state] = rows.all(
          `SELECT number, NOT EXISTS (
 SELECT 1 FROM feature_reports AS report JOIN feature_cursors AS cursor ON cursor.reader != 'play' AND cursor.position < report.position
 WHERE report.stream='play' AND report.avatar_id=? AND report.number=?
) AS delivered FROM feature_numbers WHERE stream='play' AND avatar_id=?`,
          [avatarID, fights, avatarID],
        );

        if (state?.['number'] === fights && state['delivered'] === 1) {
          break;
        }

        assert.ok(Date.now() < deadline, 'Timed out waiting for the example fight report');

        await Bun.sleep(25);
      }
    };

    // A wolf rarely drops an item, and each change to an entry's hash rolls its drops anew.
    const fightForDrop = async () => {
      for (let extra = 0; extra < 40; extra++) {
        if (drop !== null) {
          return drop;
        }

        await runFight('map-fight', '0_0');
      }

      throw new Error('No item after 40 more fights');
    };

    // the examples name the first sword with room for a line that the avatar wins
    const resolveDrop = async (sent: Json): Promise<Json> => {
      if (!isRecord(sent) || !Object.values(sent).includes('drop-0')) {
        return sent;
      }

      const itemID = await fightForDrop();

      return Object.fromEntries(
        Object.entries(sent).map(([key, value]) => [key, value === 'drop-0' ? itemID : value]),
      );
    };

    return {
      avatarID,

      // the rows that players share have an empty owner
      readRows: (feature: string, owner: string) =>
        rows.all("SELECT id FROM feature_rows WHERE feature = ? AND avatar_id IN (?, '')", [
          feature,
          owner,
        ]).length,
      runStep: async (step: Step) => {
        if (step.kind === 'fight') {
          await runFight(step.activityID, step.nodeID);

          return;
        }

        if (step.kind === 'pass-time') {
          nowMs += step.durationMs;

          assert.ok(Number.isSafeInteger(nowMs));

          writeFileSync(time, String(nowMs));

          return;
        }

        const feature = step.feature;
        const name = step.name;

        const call = async (input: Json) => {
          const reply = await post('features', 'callFeature', { avatarID, feature, name, input });

          return featureAnswerSchema.parse(reply);
        };

        const sent = await resolveDrop(step.sent);

        let yes: Consent | undefined;

        const signYes = async (ask: Ask) => {
          const signed = await services.signer.signYes(session, { by: avatarID, feature, ...ask });

          assert.ok(signed.kind === 'signed');

          yes = signed.consent;

          return yes;
        };

        const paid = await callWithYes(call, signYes, sent);

        assert.equal(paid.kind, 'answered');

        if (!yes || !isRecord(sent)) {
          return;
        }

        assert.ok(isRecord(paid.answer));
        assert.equal(paid.answer['kind'], 'done', JSON.stringify(paid.answer));

        // a call that took goods gives the same answer again, with its yes and without
        const repeated = await call({ ...sent, yes: { ...yes } });

        assert.deepEqual(repeated, paid);

        const recovered = await call({ ...sent, yes: null });

        assert.deepEqual(recovered, paid);
      },
      close: async () => {
        try {
          rows.close();
        } finally {
          await services.stop();
        }
      },
    };
  } catch (error) {
    await services.stop();

    throw error;
  }
}

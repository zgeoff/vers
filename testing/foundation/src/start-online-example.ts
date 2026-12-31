import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pickTokenUse } from '@vers/caller';
import { isJson } from '@vers/rules/fixtures';
import { openBunEngine } from '@vers/sqlite-bun';
import { sendPlayerCall } from './calls/send-player-call';
import { playForItem } from './play-for-item';
import { startProcesses } from './start-processes';

type Step =
  | { kind: 'call'; feature: string; name: string; sent: unknown }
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

    assert.ok(isRow(created) && isRow(created['avatar']));

    const avatarID = created['avatar']['avatarID'];

    assert.ok(typeof avatarID === 'string');

    const issued = await post('game', 'createSignInNumber');

    assert.ok(isRow(issued));

    const taken = await post('game', 'takeDevice', {
      deviceID: 'one',
      signInNumber: issued['signInNumber'],
      histories: [],
    });

    assert.ok(isRow(taken) && taken['kind'] === 'taken');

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

    return {
      avatarID,
      readRows: (feature: string, owner: string) =>
        rows.all('SELECT id FROM feature_rows WHERE feature = ? AND avatar_id = ?', [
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
        const sent = step.sent;

        const call = async (input: unknown) => {
          const reply = await post('features', 'callFeature', { avatarID, feature, name, input });

          assert.ok(isRow(reply));
          assert.equal(reply['kind'], 'answered');

          return reply['answer'];
        };

        if (!isRow(sent) || sent['itemID'] !== 'drop-0') {
          await call(sent);

          return;
        }

        const itemID = await fightForDrop();

        const input = { ...sent, itemID, yes: null };

        const answer = await call(input);

        assert.ok(isRow(answer) && answer['kind'] === 'needs-yes');

        const ask = answer['ask'];

        assert.ok(isRow(ask) && typeof ask['key'] === 'string' && isJson(ask['moves']));

        const signed = await services.signer.signYes(session, {
          by: avatarID,
          feature,
          key: ask['key'],
          moves: ask['moves'],
        });

        assert.ok(signed.kind === 'signed');

        const approved = { ...input, yes: signed.consent };

        const paid = await call(approved);

        assert.ok(isRow(paid));
        assert.equal(paid['kind'], 'done', String(paid['why']));

        const repeated = await call(approved);

        assert.deepEqual(repeated, paid);

        const recovered = await call(input);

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

function isRow(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

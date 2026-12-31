import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isJson } from '@vers/rules/fixtures';
import { openBunEngine } from '@vers/sqlite-bun';
import { sendGameCall } from './calls/send-game-call';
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

    const callGame = async (name: string, input?: unknown) => {
      const token = await services.signer.createToken(session);

      return sendGameCall({ url: services.current('game').url, token }, name, input);
    };

    const callFeature = async (input: object): Promise<unknown> => {
      const token = await services.signer.createToken(session);

      const response = await fetch(new URL('/players/call', services.current('features').url), {
        method: 'POST',
        redirect: 'error',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify([input]),
        signal: AbortSignal.timeout(5000),
      });

      assert.equal(response.status, 200);

      return response.json();
    };

    const created = await callGame('createAvatar', {
      requestID: crypto.randomUUID(),
      name: 'Sage',
      way: 'trade',
    });

    assert.ok(isRow(created) && isRow(created['avatar']));

    const avatarID = created['avatar']['avatarID'];

    assert.ok(typeof avatarID === 'string');

    const issued = await callGame('createSignInNumber');

    assert.ok(isRow(issued));

    const taken = await callGame('takeDevice', {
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

    return {
      avatarID,
      readRows: (feature: string, owner: string) =>
        rows.all('SELECT id FROM feature_rows WHERE feature = ? AND avatar_id = ?', [
          feature,
          owner,
        ]).length,
      runStep: async (step: Step) => {
        if (step.kind === 'fight') {
          drop = await playExampleFight(drop, () =>
            playForItem(services, session, avatarID, step.activityID, step.nodeID),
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
          const reply = await callFeature({ avatarID, feature, name, input });

          assert.ok(isRow(reply));
          assert.equal(reply['kind'], 'answered');

          return reply['answer'];
        };

        if (!isRow(sent) || sent['itemID'] !== 'drop-0') {
          await call(sent);

          return;
        }

        assert.ok(drop !== null);

        const input = { ...sent, itemID: drop, yes: null };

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

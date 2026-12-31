import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pickTokenUse } from '@vers/caller';
import { rulesFileSchema } from '@vers/game-contract';
import { isRecord } from '@zgeoff/std';
import { z } from 'zod';
import { sendPlayerCall } from '../calls/send-player-call';
import { runJourney } from '../play-for-item';
import type { startProcesses } from '../start-processes';

type Services = Awaited<ReturnType<typeof startProcesses>>;

const recordingSchema = z.object({ results: rulesFileSchema.shape.results });

export async function checkTools(services: Services) {
  const operator = services.createTools('operator');
  const release = services.createTools('release');

  const first = await operator.content.readLive();
  const pulled = await operator.content.readContent(null);

  assert.ok(pulled.kind === 'found');

  const encounter = pulled.content.encounter;

  // an open fight that took the new version would pay twice the experience, and be held
  const archetypes = encounter.archetypes.map((archetype) => ({
    ...archetype,
    baseXP: archetype.baseXP * 2,
  }));

  const edited = { ...pulled.content, encounter: { ...encounter, archetypes } };

  const file = await operator.readRulesFile(first.fileHash);

  assert.ok(file.kind === 'found');

  const recording: unknown = await Bun.file(
    new URL('../../../../modules/rules/chains/results.json', import.meta.url),
  ).json();

  const results = recordingSchema.parse(recording).results;
  const rulesFile = { hash: first.fileHash, source: file.source, results };

  await assert.rejects(
    release.content.publishContent(edited, first.number),
    /refused publishContent \(403\)/u,
  );

  await assert.rejects(operator.addVersion(first.number, rulesFile), /refused addVersion \(403\)/u);

  const journey = await startPlayer(services);

  await runJourney({
    ...journey,
    activity: ['map-fight', '0_0'],
    mode: 'example',
    duringFight: async () => {
      const published = await operator.content.publishContent(edited, first.number);

      assert.ok(published.kind === 'published');
      assert.notEqual(published.version, first.contentVersion);

      const repeated = await operator.content.publishContent(edited, first.number);

      assert.deepEqual(repeated, published);
    },
  });

  const live = await operator.content.readLive();

  assert.equal(live.number, first.number + 1);

  await services.kill('game');
  await services.restart('game');

  const restarted = await operator.content.readLive();

  assert.deepEqual(restarted, live);

  const old = await operator.content.publishContent({ ...pulled.content, drops: [] }, live.number);

  assert.deepEqual(old, { kind: 'stale', live: live.contentVersion });

  const stale = await release.addVersion(first.number, rulesFile);

  assert.deepEqual(stale, { kind: 'stale', live: live.number });

  const unchanged = await release.addVersion(live.number, rulesFile);

  assert.deepEqual(unchanged, { kind: 'unchanged', number: live.number });

  const current = await runWorkshop(services, 'pull', '');

  assert.ok(isRecord(current));
  assert.equal(current['contentVersion'], live.contentVersion);

  const sent = await runWorkshop(services, 'publish', JSON.stringify({ ...current, drops: [] }));
  const last = await operator.content.readLive();

  assert.deepEqual(sent, { version: last.contentVersion });
  assert.equal(last.number, live.number + 1);
}

async function startPlayer(services: Services) {
  const player = services.signer.startSession();

  const call = async (name: string, input?: unknown) => {
    const token = await services.signer.createToken(player, pickTokenUse(name));

    return sendPlayerCall({ url: services.current('game').url, token }, name, input);
  };

  const made = await call('createAvatar', {
    requestID: crypto.randomUUID(),
    name: 'Heron',
    way: 'trade',
  });

  await call('createSignInNumber');
  await call('takeDevice', { deviceID: 'one', signInNumber: 1, histories: [] });

  assert.ok(made !== null && typeof made === 'object' && 'avatar' in made);

  const avatar = made.avatar;

  assert.ok(avatar !== null && typeof avatar === 'object' && 'avatarID' in avatar);
  assert.ok(typeof avatar.avatarID === 'string');

  return { services, player, avatarID: avatar.avatarID };
}

async function runWorkshop(services: Services, command: 'publish' | 'pull', content: string) {
  const flags = command === 'publish' ? ['--content-file', '-'] : [];

  const child = Bun.spawn([process.execPath, 'workshop', 'content', command, ...flags], {
    cwd: resolve(import.meta.dir, '../../../..'),
    env: {
      ...process.env,
      WORKSHOP_GAME_URL: services.current('game').url,
      WORKSHOP_OPERATOR_KEY: services.operatorKey,
    },
    stdin: Buffer.from(content),
    stdout: 'pipe',
    stderr: 'inherit',
  });

  const [text, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);

  assert.equal(code, 0);

  const answer: unknown = JSON.parse(text);

  return answer;
}

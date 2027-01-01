import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { pickTokenUse } from '@vers/caller';
import { rulesFileSchema } from '@vers/game-contract';
import { createLiveGameStubs } from '@vers/scripts/test-utils/create-live-game-stubs';
import { isRecord } from '@zgeoff/std';
import { z } from 'zod';
import { sendPlayerCall } from '../calls/send-player-call';
import { runJourney } from '../play-for-item';
import type { startProcesses } from '../processes/start-processes';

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

  const carried = await release.readReleasedContent();

  assert.deepEqual(carried, pulled);

  await assert.rejects(
    operator.addVersion(first.number, rulesFile, pulled.content),
    /refused addVersion \(403\)/u,
  );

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

      assert.deepEqual(repeated, { kind: 'stale', live: published.version });
    },
  });

  const stale = await release.addVersion(first.number, rulesFile, pulled.content);

  assert.deepEqual(stale, { kind: 'stale', live: first.number + 1 });

  const source = `${rulesFile.source}\n`;

  const hash = new Bun.CryptoHasher('sha256').update(source).digest('hex');

  const released = { ...rulesFile, source, hash };
  const gem = { name: 'gem', title: 'Gem', trades: true, most: 10 };
  const changed = { ...pulled.content, counted: [...pulled.content.counted, gem] };

  const added = await release.addVersion(first.number + 1, released, changed);

  assert.ok(added.kind === 'added');

  const merged = await operator.content.readContent(null);

  // the release adds its own change, and leaves the experience that was published
  assert.deepEqual(merged, {
    kind: 'found',
    content: { ...edited, counted: changed.counted, contentVersion: added.contentVersion },
  });

  const live = await operator.content.readLive();

  assert.deepEqual(live, {
    number: first.number + 2,
    fileHash: hash,
    contentVersion: added.contentVersion,
  });

  await services.kill('game');
  await services.restart('game');

  const restarted = await operator.content.readLive();

  // the image holds the older rules and the older content
  assert.deepEqual(restarted, live);

  const old = await operator.content.publishContent({ ...pulled.content, drops: [] }, live.number);

  assert.deepEqual(old, { kind: 'stale', live: live.contentVersion });

  const unchanged = await release.addVersion(live.number, released, changed);

  assert.deepEqual(unchanged, { kind: 'unchanged', number: live.number });

  const current = await runWorkshop(services, 'pull', '');

  assert.ok(isRecord(current));
  assert.equal(current['contentVersion'], live.contentVersion);

  const sent = await runWorkshop(services, 'publish', JSON.stringify({ ...current, drops: [] }));
  const last = await operator.content.readLive();

  assert.deepEqual(sent, { game: 'the live game', version: last.contentVersion });
  assert.equal(last.number, live.number + 1);

  // the longer file is live, so this checkout's own rules count as new ones
  const checked = await runRelease(services, 'check');
  const shipped = await runRelease(services, 'add');
  const again = await runRelease(services, 'add');
  const ended = await operator.content.readLive();

  assert.deepEqual([checked, shipped, again], ['passed', 'added', 'is-live']);

  // the last content that a release carried has a gem, and this checkout's has none
  assert.deepEqual(ended, {
    number: last.number + 1,
    fileHash: first.fileHash,
    contentVersion: String(Number(last.contentVersion) + 1),
  });
}

async function startPlayer(services: Services) {
  const player = services.signer.startSession(`qa-${crypto.randomUUID()}`);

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

  const readTimeLeft = async () => {
    const taken = await call('takeDevice', { deviceID: 'one', signInNumber: 1, histories: [] });

    assert.ok(isRecord(taken) && typeof taken['timeLeftMs'] === 'number');

    return taken['timeLeftMs'];
  };

  const startedAtMs = performance.now();

  const beforeMs = await readTimeLeft();

  await Bun.sleep(100);

  const gainedMs = (await readTimeLeft()) - beforeMs;
  const passedMs = performance.now() - startedAtMs;

  // at the normal rate, a slow machine could gain this much, but never more than the time that passed
  assert.ok(gainedMs >= 2000 && gainedMs > passedMs, 'A QA account plays 20 times as fast');
  assert.ok(made !== null && typeof made === 'object' && 'avatar' in made);

  const avatar = made.avatar;

  assert.ok(avatar !== null && typeof avatar === 'object' && 'avatarID' in avatar);
  assert.ok(typeof avatar.avatarID === 'string');

  return { services, player, avatarID: avatar.avatarID };
}

function runWorkshop(services: Services, command: 'publish' | 'pull', content: string) {
  const flags = command === 'publish' ? ['--content-file', '-'] : [];
  const programs = join(services.directory, 'programs');

  // the command opens the live game on its own, and these programs lead it to the local one
  createLiveGameStubs(programs, {
    url: services.current('game').url,
    operatorKey: services.operatorKey,
  });

  const settings = { PATH: `${programs}:${process.env['PATH'] ?? ''}` };

  return runScript(['workshop', 'content', command, '--live', ...flags], settings, content);
}

async function runScript(
  args: ReadonlyArray<string>,
  settings: Record<string, string>,
  content = '',
) {
  const child = Bun.spawn([process.execPath, ...args], {
    cwd: resolve(import.meta.dir, '../../../..'),
    env: { ...process.env, ...settings },
    stdin: Buffer.from(content),
    stdout: 'pipe',
    stderr: 'inherit',
  });

  const [text, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);

  assert.equal(code, 0);

  const answer: unknown = JSON.parse(text);

  return answer;
}

async function runRelease(services: Services, step: 'add' | 'check') {
  const settings = {
    RELEASE_GAME_URL: services.current('game').url,
    RELEASE_SIGNING_KEY: services.releaseKey,
  };

  const answer = await runScript(['rules:release', step], settings);

  return z.object({ kind: z.string() }).parse(answer).kind;
}

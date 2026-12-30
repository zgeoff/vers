import assert from 'node:assert/strict';
import { createGameClient } from '@vers/game-http';
import { buildContent } from '@vers/rules/fixtures';
import { createClientOptions } from '@vers/service-http';
import { openBunEngine } from '@vers/sqlite-bun';
import { statNames } from '@vers/stats/names';
import { runJourney } from './play-for-item';
import type { startProcesses } from './start-processes';

export async function checkGame(services: Awaited<ReturnType<typeof startProcesses>>) {
  const session = services.signer.startSession();

  const token = await services.signer.createToken(session);

  const send = (name: string, ...args: ReadonlyArray<unknown>) =>
    fetch(new URL(`/players/${name}`, services.current('game').url), {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify(args),
      redirect: 'error',
      signal: AbortSignal.timeout(2000),
    });

  const call = async (name: string, ...args: ReadonlyArray<unknown>): Promise<unknown> => {
    const response = await send(name, ...args);

    assert.equal(response.status, 200, name);

    return response.json();
  };

  const input = { requestID: crypto.randomUUID(), name: 'Sage', way: 'trade' };

  const first = await call('createAvatar', input);

  assert.ok(first !== null && typeof first === 'object' && 'avatar' in first);

  await services.kill('game');
  await services.restart('game');

  const duplicate = await call('createAvatar', input);

  assert.deepEqual(duplicate, first);

  const listed = await call('listAvatars');

  assert.deepEqual(listed, [first.avatar]);

  const issued = await call('createSignInNumber');

  assert.deepEqual(issued, { signInNumber: 1 });

  const take = { deviceID: 'one', signInNumber: 1, histories: [] };

  const taken = await call('takeDevice', take);

  assert.deepEqual(taken, { kind: 'taken', timeLeftMs: null, restoredToMs: null });

  const repeated = await call('takeDevice', take);

  assert.deepEqual(repeated, taken);

  const avatar = first.avatar;

  assert.ok(avatar !== null && typeof avatar === 'object' && 'avatarID' in avatar);

  const avatarID = avatar.avatarID;
  const request = { avatarID, deviceID: take.deviceID, unsentIDs: [] };

  const open = await call('openAvatar', request);

  assert.ok(open !== null && typeof open === 'object' && 'news' in open);

  const news = open.news;

  assert.ok(
    news !== null && typeof news === 'object' && 'versions' in news && Array.isArray(news.versions),
  );

  assert.equal(news.versions.length, 1);

  const fileHash = 'c908a8bd2de3282c4d7ffd367cdc535bc76e05b9b2c1b5bfb4850fbf5b3f4205';

  const checkImage = async () => {
    const content = buildContent();
    const contentVersion = 'step8-gold-1';

    const served = await call('readContent', { contentVersion });

    assert.deepEqual(served, {
      ...content,
      contentVersion,
      counted: [
        ...content.counted,
        { name: 'gold', title: 'Gold', trades: true, most: 1_000_000_000_000 },
      ],
    });

    const file = await call('readRulesFile', { fileHash });

    assert.ok(
      file !== null &&
        typeof file === 'object' &&
        'source' in file &&
        typeof file.source === 'string',
    );

    assert.equal(new Bun.CryptoHasher('sha256').update(file.source).digest('hex'), fileHash);
  };

  await checkImage();

  await services.kill('game');
  await services.restart('game');

  await checkImage();

  const reopened = await call('openAvatar', request);

  assert.deepEqual(reopened, open);

  const rewards = await call('readRewards', { avatarID, cursor: null });

  assert.deepEqual(rewards, {
    kind: 'page',
    rewards: [],
    nextCursor: null,
  });

  assert.ok('historyID' in open);

  const delivery = {
    avatarID,
    deviceID: take.deviceID,
    historyID: open.historyID,
    afterID: null,
    links: [],
    plan: null,
  };

  const landed = await call('deliver', delivery);

  assert.deepEqual(landed, {
    lastStoredID: null,
    planNumber: 0,
    news,
    outcome: { kind: 'landed' },
  });

  const revealed = await call('revealNodes', { avatarID, nodeIDs: ['0_0', '1_0', '3_0'] });

  assert.ok(Array.isArray(revealed) && revealed.length === 2);

  const records = await call('readRecords', { avatarID, lastStoredID: null, afterID: null });

  assert.deepEqual(records, {
    kind: 'page',
    records: [],
    nextID: null,
  });

  const options = createClientOptions(services.featuresBoot, 'game');
  const reports = createGameClient(options, statNames).readReports;

  const initialReports = await reports(0, 500);

  assert.deepEqual(initialReports, { kind: 'reports', reports: [], last: 0 });
  assert.ok(typeof avatarID === 'string');

  const journey: Pick<
    Parameters<typeof runJourney>[0],
    'services' | 'player' | 'avatarID' | 'activity'
  > = { services, player: session, avatarID, activity: ['map-fight', '0_0'] };

  const item = await runJourney({ ...journey, mode: 'restart' });

  assert.ok(item !== null && item !== undefined && item.length > 0);

  const paid = await call('readRewards', { avatarID, cursor: null });

  assert.ok(
    paid !== null && typeof paid === 'object' && 'rewards' in paid && Array.isArray(paid.rewards),
  );

  const page = await reports(0, 500);

  assert.ok(page.kind === 'reports');
  assert.equal(page.last, paid.rewards.length);
  assert.equal(page.reports.length, page.last);

  const held = await runJourney({ ...journey, mode: 'mismatch' });

  assert.equal(held, null);

  await services.kill('game');
  await services.restart('game');

  const restartedPage = await reports(0, 500);

  assert.deepEqual(restartedPage, page);

  const restartedRewards = await call('readRewards', { avatarID, cursor: null });

  assert.deepEqual(restartedRewards, paid);

  const copy = openBunEngine(services.featuresBoot.settings.file);

  try {
    const cursor = () =>
      copy.all("SELECT position FROM feature_cursors WHERE reader='play'", [])[0]?.['position'];

    const deadline = Date.now() + 5000;

    while (cursor() !== page.last && Date.now() < deadline) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 25);
      });
    }

    assert.equal(cursor(), page.last, 'features copied the signed game report page');
  } finally {
    copy.close();
  }

  services.signer.endSession(session.sessionID);

  const ended = await send('createSignInNumber');

  assert.equal(ended.status, 401);
}

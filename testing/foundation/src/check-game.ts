import assert from 'node:assert/strict';
import { pickTokenUse } from '@vers/caller';
import { createGameClient } from '@vers/game-http';
import woods from '@vers/play/starting-content.json';
import { createClientOptions } from '@vers/service-http';
import { openBunEngine } from '@vers/sqlite-bun';
import { statNames } from '@vers/stats/names';
import { maskTimeLeft } from './calls/mask-time-left';
import { sendPlayerCall } from './calls/send-player-call';
import { runJourney } from './play-for-item';
import type { startProcesses } from './processes/start-processes';

export async function checkGame(
  services: Awaited<ReturnType<typeof startProcesses>>,
  fileHash: string,
) {
  const session = services.signer.startSession();

  const call = async (name: string, input?: unknown) => {
    const token = await services.signer.createToken(session, pickTokenUse(name));

    return sendPlayerCall({ url: services.current('game').url, token }, name, input);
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

  assert.deepEqual(maskTimeLeft(taken), {
    kind: 'taken',
    timeLeftMs: 'number',
    restoredToMs: null,
  });

  const repeated = await call('takeDevice', take);

  assert.deepEqual(maskTimeLeft(repeated), maskTimeLeft(taken));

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

  const version: unknown = news.versions[0];

  assert.ok(version !== null && typeof version === 'object' && 'fileHash' in version);
  assert.equal(version.fileHash, fileHash);

  const checkImage = async () => {
    const served = await call('readContent', { contentVersion: woods.contentVersion });

    assert.deepEqual(served, woods);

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

  assert.deepEqual(maskTimeLeft(reopened), maskTimeLeft(open));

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
    rights: [],
  };

  const landed = await call('deliver', delivery);

  const expected = {
    lastStoredID: null,
    planNumber: 0,
    news,
    outcome: { kind: 'landed' },
  };

  assert.deepEqual(maskTimeLeft(landed), maskTimeLeft(expected));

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

  const play = await services.signer.createToken(session, 'play');
  const account = await services.signer.createToken(session, 'createSignInNumber');

  const url = services.current('game').url;

  await sendPlayerCall({ url, token: play }, 'createSignInNumber', undefined, 403);

  services.signer.endSession(session.sessionID);

  await sendPlayerCall({ url, token: account }, 'createSignInNumber', undefined, 401);
  await sendPlayerCall({ url, token: play }, 'listAvatars');
}

import assert, { AssertionError } from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pickTokenUse } from '@vers/caller';
import { isRecord } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import { sendPlayerCall } from '../calls/send-player-call';
import { runJourney } from '../play-for-item';
import { startProcesses } from '../processes/start-processes';
import { holdCloses } from './hold-closes';
import { startAccounts } from './start-accounts';

type Accounts = Awaited<ReturnType<typeof startAccounts>>;

export async function checkSignIn() {
  let accounts: Accounts | undefined;
  const closes = holdCloses();

  try {
    const services = await startProcesses(() => {}, {
      startAccounts: async (gameKey) => {
        accounts = await startAccounts(gameKey);

        return accounts;
      },
      routeReplay: closes.route,
    });

    assert.ok(accounts);

    try {
      const replaced = await checkTakeover({ accounts, services, closes });

      await checkTwoTakeovers({ accounts, services, closes });
      await checkSignOut({ accounts, services, closes });
      await checkExpiry(services, replaced);
    } finally {
      await services.stop();
    }
  } finally {
    await accounts?.stop();
    await closes.stop();
  }

  console.log('Sign-in, takeover and sign-out passed on the real accounts service and game');
}

type Services = Awaited<ReturnType<typeof startProcesses>>;

interface Running {
  readonly accounts: Accounts;
  readonly services: Services;
  readonly closes: ReturnType<typeof holdCloses>;
}

async function checkTakeover(running: Running) {
  const accounts = running.accounts;
  const url = running.services.current('game').url;

  const account = await accounts.createAccount('mira');
  const first = await accounts.startSession(account);

  const call = createCaller(running, first);

  const avatar = await createAvatar(call, 'Mira');

  const avatarID = avatar.avatarID;

  const issued = await call('createSignInNumber');

  assert.deepEqual(issued, { signInNumber: 1 });

  await call('takeDevice', { deviceID: 'one', signInNumber: 1, histories: [] });

  const opened = await call('openAvatar', { avatarID, deviceID: 'one', unsentIDs: [] });

  assert.ok(isRecord(opened) && opened['kind'] === 'opened');

  const yes = await accounts.signYes({
    refreshToken: first.refreshToken,
    by: avatarID,
    feature: 'market',
    key: 'sale-1',
    moves: [{ kind: 'release', holdID: 'hold' }],
  });

  assert.equal(yes.kind, 'signed');

  const delivery = {
    avatarID,
    deviceID: 'one',
    historyID: opened['historyID'],
    afterID: null,
    links: [],
    plan: null,
    rights: [],
  };

  const stranger = await accounts.createAccount('sage');
  const strangerSession = await accounts.startSession(stranger);

  const strangerCall = createCaller(running, strangerSession);

  await strangerCall('openAvatar', { avatarID, deviceID: 'one', unsentIDs: [] }, 404);
  await strangerCall('deliver', delivery, 404);
  await strangerCall('readRewards', { avatarID, cursor: null }, 404);
  await strangerCall('deleteAvatar', { avatarID, name: 'Mira' }, 404);

  const playToken = await accounts.createToken(first, 'play');

  await checkEnded(running, first, avatar, async () => {
    await accounts.startSession(account);
  });

  const refused = await accounts.readToken({ refreshToken: first.refreshToken, use: 'play' });

  assert.deepEqual(refused, { kind: 'signed-out' });

  await runJourney({
    ...asPlayer(running, first, playToken),
    avatarID,
    activity: ['map-fight', '0_0'],
    mode: 'landed',
  });

  const outdated = await fetch(new URL('/players/listAvatars', url), {
    method: 'POST',
    headers: { authorization: `Bearer ${playToken}`, 'x-vers-app': '1' },
  });

  assert.equal(outdated.status, 426);

  const outdatedAnswer: unknown = await outdated.json();

  assert.ok(isRecord(outdatedAnswer) && isRecord(outdatedAnswer['json']));
  assert.equal(outdatedAnswer['json']['code'], 'APP_OUTDATED');

  return { token: playToken, delivery };
}

type Session = Awaited<ReturnType<Accounts['startSession']>>;

function createCaller(running: Running, session: Session) {
  return async (name: string, input?: unknown, status?: number) => {
    const token = await running.accounts.createToken(session, pickTokenUse(name));

    return sendPlayerCall(
      { url: running.services.current('game').url, token },
      name,
      input,
      status,
    );
  };
}

async function createAvatar(call: ReturnType<typeof createCaller>, name: string) {
  const answer = await call('createAvatar', { requestID: crypto.randomUUID(), name, way: 'trade' });

  assert.ok(isRecord(answer) && isRecord(answer['avatar']));

  const avatarID = answer['avatar']['avatarID'];

  assert.ok(typeof avatarID === 'string');

  return { avatarID, name };
}

async function checkEnded(
  running: Running,
  session: Session,
  avatar: Awaited<ReturnType<typeof createAvatar>>,
  end: () => Promise<void>,
) {
  const url = running.services.current('game').url;

  const losing = [
    ['createSignInNumber', undefined],
    ['takeDevice', { deviceID: 'two', signInNumber: 1, histories: [] }],
    ['leaveDevice', { deviceID: 'one', signInNumber: 1, keep: [] }],
    ['deleteAvatar', { avatarID: avatar.avatarID, name: avatar.name }],
  ] as const;

  const tokens = await Promise.all(
    losing.map(([name]) => running.accounts.createToken(session, pickTokenUse(name))),
  );

  await end();

  for (const [index, [name, input]] of losing.entries()) {
    await sendPlayerCall({ url, token: tokens[index] ?? '' }, name, input, 401);
  }
}

// the journey asks the signer for its tokens, so the real accounts service answers in its place
function asPlayer(running: Running, session: Session, token?: string) {
  const signer: Services['signer'] = {
    ...running.services.signer,
    createToken: (_, use) =>
      token === undefined ? running.accounts.createToken(session, use) : Promise.resolve(token),
  };

  return { player: session, services: { ...running.services, signer } };
}

async function checkTwoTakeovers(running: Running) {
  const accounts = running.accounts;

  const account = await accounts.createAccount('wren');

  const attempts = await Promise.allSettled([
    accounts.startSession(account),
    accounts.startSession(account),
  ]);

  const sessions = attempts.flatMap((attempt) =>
    attempt.status === 'fulfilled' ? [attempt.value] : [],
  );

  // the other sign-in ended this one before it was complete
  for (const attempt of attempts) {
    assert.ok(attempt.status === 'fulfilled' || isNotFound(attempt.reason));
  }

  const answers = await Promise.all(
    sessions.map((session) =>
      accounts.readToken({ refreshToken: session.refreshToken, use: 'play' }),
    ),
  );

  const live = sessions.filter((_, index) => answers[index]?.kind === 'token');
  const [winner] = live;

  assert.ok(winner);
  assert.equal(live.length, 1);

  const call = createCaller(running, winner);

  const avatar = await createAvatar(call, 'Wren');

  await call('createSignInNumber');
  await call('createSignInNumber');

  const earlier = { deviceID: 'one', signInNumber: 1, histories: [] };
  const later = { deviceID: 'two', signInNumber: 2, histories: [] };

  const claims = await Promise.allSettled([call('takeDevice', earlier), call('takeDevice', later)]);

  const results = claims.map((claim) => readClaim(claim));

  assert.ok(results.includes('taken'));

  // a refused device asks again
  const laterAnswer = await call('takeDevice', later);
  const earlierAnswer = await call('takeDevice', earlier);

  assert.ok(isRecord(laterAnswer) && isRecord(earlierAnswer));
  assert.equal(laterAnswer['kind'], 'taken');
  assert.equal(earlierAnswer['kind'], 'later-sign-in-won');

  const asked = { avatarID: avatar.avatarID, unsentIDs: [] };

  const first = await call('openAvatar', { ...asked, deviceID: 'one' });
  const second = await call('openAvatar', { ...asked, deviceID: 'two' });

  assert.ok(isRecord(first) && isRecord(second));
  assert.equal(first['kind'], 'not-your-device');
  assert.equal(second['kind'], 'opened');
}

function isNotFound(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 'NOT_FOUND';
}

function readClaim(claim: PromiseSettledResult<unknown>) {
  if (claim.status === 'fulfilled') {
    assert.ok(isRecord(claim.value));
    assert.ok(claim.value['kind'] === 'taken' || claim.value['kind'] === 'later-sign-in-won');

    return claim.value['kind'];
  }

  assert.ok(claim.reason instanceof AssertionError);
  assert.equal(claim.reason.actual, 401);

  return 'refused';
}

async function checkSignOut(running: Running) {
  const accounts = running.accounts;

  const account = await accounts.createAccount('rook');
  const session = await accounts.startSession(account);

  const call = createCaller(running, session);

  const avatar = await createAvatar(call, 'Rook');

  const avatarID = avatar.avatarID;

  await call('createSignInNumber');
  await call('takeDevice', { deviceID: 'one', signInNumber: 1, histories: [] });

  const opened = await call('openAvatar', { avatarID, deviceID: 'one', unsentIDs: [] });

  assert.ok(isRecord(opened) && opened['kind'] === 'opened');

  const journey = { avatarID, activity: ['map-fight', '0_0'] satisfies [string, string] };
  const held = running.closes.hold(avatarID);

  await runJourney({ ...journey, ...asPlayer(running, session), mode: 'landed' });

  const proof = await held.arrived;

  assert.ok(isRecord(proof) && isRecord(proof['json']), String(proof));
  assert.equal(proof['json']['kind'], 'proved');

  const before = await call('openAvatar', { avatarID, deviceID: 'one', unsentIDs: [] });

  assert.ok(isRecord(before) && isRecord(before['news']));

  // the replay service proved the fight's start before its end
  const settledID = before['news']['settledID'];

  assert.ok(typeof settledID === 'string');

  const keep = [{ avatarID, historyID: opened['historyID'], lastStoredID: null }];

  const left = await call('leaveDevice', { deviceID: 'one', signInNumber: 1, keep });

  assert.ok(isRecord(left) && left['kind'] === 'left' && Array.isArray(left['kept']));

  const kept: unknown = left['kept'][0];

  assert.ok(isRecord(kept));
  assert.equal(kept['lastEntryID'], settledID);

  await checkEnded(running, session, avatar, () => accounts.endSession(session));

  const next = await accounts.startSession(account);

  const nextCall = createCaller(running, next);

  await nextCall('createSignInNumber');
  await nextCall('takeDevice', { deviceID: 'one', signInNumber: 2, histories: [] });

  const paidID = await runJourney({ ...journey, ...asPlayer(running, next), mode: 'landed' });

  // the void fight's proof now meets the next fight's unpaid start
  held.release();

  const rewards = await waitFor(async () => {
    const page = await nextCall('readRewards', { avatarID, cursor: null });

    assert.ok(isRecord(page) && Array.isArray(page['rewards']) && page['rewards'].length > 0);

    const found: ReadonlyArray<unknown> = page['rewards'];

    return found;
  });

  const [reward] = rewards;

  assert.equal(rewards.length, 1);
  assert.ok(isRecord(reward) && Array.isArray(reward['items']));
  assert.equal(reward['entryID'], paidID);

  const goods = await nextCall('readGoods', { avatarID, afterID: null });

  assert.ok(isRecord(goods) && Array.isArray(goods['gear']));
  assert.equal(goods['gear'].length, reward['items'].length);

  // whatever the void fight had paid would be here as well, and each list has an order of its own
  assert.deepEqual(
    new Set(goods['gear']),
    new Set(reward['items'].map((item: unknown) => ({ kind: 'free', item }))),
  );
}

type Replaced = Awaited<ReturnType<typeof checkTakeover>>;

async function checkExpiry(services: Services, replaced: Replaced) {
  const target = { url: services.current('game').url, token: replaced.token };

  await sendPlayerCall(target, 'deliver', replaced.delivery);

  // the game reads its clock from this file while it exists, and a play token lasts 5 minutes
  writeFileSync(join(services.directory, 'example-time'), String(Date.now() + 360_000));

  await sendPlayerCall(target, 'deliver', replaced.delivery, 401);
}

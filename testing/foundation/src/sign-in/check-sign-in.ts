import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pickTokenUse } from '@vers/caller';
import { isRecord } from '@zgeoff/std';
import { sendPlayerCall } from '../calls/send-player-call';
import { runJourney } from '../play-for-item';
import { startProcesses } from '../start-processes';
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
      await checkTakeover({ accounts, services, closes });
      await checkTwoTakeovers({ accounts, services, closes });
      await checkSignOut({ accounts, services, closes });
      await checkExpiry({ accounts, services, closes });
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

// A session that another one ended can't throw play away. Its play token still sends play, until it
// runs out. Another account reaches nothing.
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
  };

  const losing = [
    ['createSignInNumber', undefined],
    ['takeDevice', { deviceID: 'two', signInNumber: 1, histories: [] }],
    ['leaveDevice', { deviceID: 'one', signInNumber: 1, keep: [] }],
    ['deleteAvatar', { avatarID, name: 'Mira' }],
  ] as const;

  const stranger = await accounts.createAccount('sage');
  const strangerSession = await accounts.startSession(stranger);

  const strangerCall = createCaller(running, strangerSession);

  await strangerCall('openAvatar', { avatarID, deviceID: 'one', unsentIDs: [] }, 404);
  await strangerCall('deliver', delivery, 404);
  await strangerCall('readRewards', { avatarID, cursor: null }, 404);
  await strangerCall('deleteAvatar', { avatarID, name: 'Mira' }, 404);

  const playToken = await accounts.createToken(first, 'play');

  const tokens = new Map<string, string>();

  for (const [name] of losing) {
    const token = await accounts.createToken(first, pickTokenUse(name));

    tokens.set(name, token);
  }

  await accounts.startSession(account);

  for (const [name, input] of losing) {
    await sendPlayerCall({ url, token: tokens.get(name) ?? '' }, name, input, 401);
  }

  const refused = await accounts.readToken({ refreshToken: first.refreshToken, use: 'play' });

  assert.deepEqual(refused, { kind: 'signed-out' });

  const landed = await sendPlayerCall({ url, token: playToken }, 'deliver', delivery);

  assert.ok(isRecord(landed));
  assert.deepEqual(landed['outcome'], { kind: 'landed' });

  const outdated = await fetch(new URL('/players/listAvatars', url), {
    method: 'POST',
    headers: { authorization: `Bearer ${playToken}`, 'x-vers-app': '0' },
  });

  const outdatedAnswer: unknown = await outdated.json();

  assert.ok(isRecord(outdatedAnswer) && isRecord(outdatedAnswer['json']));
  assert.equal(outdatedAnswer['json']['code'], 'APP_OUTDATED');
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

  return { avatarID };
}

// Two devices sign in to one account at once. One session is left, and one device holds the account.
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

  // a claim that waited while the other one landed gets a refusal, and a real device asks again
  await Promise.allSettled([
    call('takeDevice', { deviceID: 'one', signInNumber: 1, histories: [] }),
    call('takeDevice', { deviceID: 'two', signInNumber: 2, histories: [] }),
  ]);

  const asked = { avatarID: avatar.avatarID, unsentIDs: [] };

  const first = await call('openAvatar', { ...asked, deviceID: 'one' });
  const second = await call('openAvatar', { ...asked, deviceID: 'two' });

  assert.ok(isRecord(first) && isRecord(second));

  const opened = [first, second].filter((answer) => answer['kind'] === 'opened');

  assert.equal(opened.length, 1);
}

// The player signs out while the replay service checks a fight that the sign-out makes void. The
// proof then comes back and pays nothing, and play on the next device pays once.
async function checkSignOut(running: Running) {
  const accounts = running.accounts;
  const url = running.services.current('game').url;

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
  const held = running.closes.hold();

  const closeID = await runJourney({
    ...journey,
    ...asPlayer(running, session),
    mode: 'landed',
  });

  await held.arrived;

  const keep = [{ avatarID, historyID: opened['historyID'], lastStoredID: null }];

  const left = await call('leaveDevice', { deviceID: 'one', signInNumber: 1, keep });

  // the fight's start is proved already, so it stays
  assert.ok(isRecord(left) && left['kind'] === 'left' && Array.isArray(left['kept']));

  const kept: unknown = left['kept'][0];

  assert.ok(isRecord(kept) && typeof kept['lastEntryID'] === 'string');
  assert.notEqual(kept['lastEntryID'], closeID);
  held.release();

  const spent = await accounts.createToken(session, 'createSignInNumber');

  await accounts.endSession(session);

  await sendPlayerCall({ url, token: spent }, 'createSignInNumber', undefined, 401);

  const next = await accounts.startSession(account);

  const nextCall = createCaller(running, next);

  await nextCall('createSignInNumber');
  await nextCall('takeDevice', { deviceID: 'one', signInNumber: 2, histories: [] });
  await runJourney({ ...journey, ...asPlayer(running, next), mode: 'example' });

  const rewards = await nextCall('readRewards', { avatarID, cursor: null });

  assert.ok(isRecord(rewards) && Array.isArray(rewards['rewards']));
  assert.equal(rewards['rewards'].length, 1);
}

// the journey asks the signer for its tokens, so the real accounts service answers in its place
function asPlayer(running: Running, session: Session) {
  const signer: Services['signer'] = {
    ...running.services.signer,
    createToken: (_, use) => running.accounts.createToken(session, use),
  };

  return { player: session, services: { ...running.services, signer } };
}

async function checkExpiry(running: Running) {
  const services = running.services;
  const url = services.current('game').url;

  const account = await running.accounts.createAccount('lark');
  const session = await running.accounts.startSession(account);
  const token = await running.accounts.createToken(session, 'play');

  await sendPlayerCall({ url, token }, 'listAvatars');

  // the game reads its clock from this file while it exists, and a play token lasts 5 minutes
  writeFileSync(join(services.directory, 'example-time'), String(Date.now() + 360_000));

  await sendPlayerCall({ url, token }, 'listAvatars', undefined, 401);
}

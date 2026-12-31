import type { DeliverInput, DeliverReply, PlayerCalls } from '@vers/play/contract';
import { createWriter } from './create-memory-play-store';
import { buildDelivery } from './delivery/build-delivery';
import { collectNamedRights } from './delivery/collect-named-rights';
import { readPayments } from './delivery/read-payments';
import { buildSignIn } from './sign-in/build-sign-in';
import type { ServerAvatar } from './sign-in/types';
import type { PlayStore, UnsentFight } from './types';

interface Session {
  readonly isCurrent: () => boolean;
  readonly accountID: string;
  readonly deviceID: string;
}

interface Attachment {
  readonly createSignInNumber: () => Promise<{ signInNumber: number } | null>;
  readonly takeDevice: (
    input: Parameters<PlayerCalls['takeDevice']>[1],
  ) => Promise<Awaited<ReturnType<PlayerCalls['takeDevice']>> | null>;
  readonly readServerAvatar: (
    avatarID: string,
    fights: ReadonlyArray<UnsentFight>,
  ) => Promise<ServerAvatar>;

  // runs a task while no play is saved
  readonly holdPlay: <T>(task: () => Promise<T>) => Promise<T>;
}

type Deliver = (input: DeliverInput) => Promise<DeliverReply | null>;

const active = new WeakMap<PlayStore, symbol>();
const pending = new WeakMap<PlayStore, Map<string, number>>();

export function createDeviceWriter(root: PlayStore, session: Session, now: () => number) {
  const accountID = session.accountID;
  const deviceID = session.deviceID;
  const token = Symbol('device');
  const current = () => active.get(root) === token && session.isCurrent();

  active.set(root, token);

  const store = createWriter(root, accountID, current);
  const numbers = pending.get(root) ?? new Map<string, number>();

  pending.set(root, numbers);

  const key = JSON.stringify([accountID, deviceID]);

  // A device that has the account saved plays on with no call, unless the player signed in again. When
  // a sign-out got no answer before the restart, the game may have ended the saved histories.
  const attach = async (calls: Attachment, isNew = false) => {
    const saved = await store.readAccount(accountID);

    if (!current()) {
      return 'moved';
    }

    if (saved && !saved.isLeaving && !isNew) {
      return 'signed-in';
    }

    let signInNumber = numbers.get(key);

    if (signInNumber === undefined) {
      const issued = await calls.createSignInNumber();

      if (!current()) {
        return 'moved';
      }

      if (!issued) {
        return 'no-answer';
      }

      signInNumber = issued.signInNumber;

      numbers.set(key, signInNumber);
    }

    const avatars = await store.readAvatars(accountID);

    const histories = avatars.map((avatar) => ({
      avatarID: avatar.identity.avatarID,
      historyID: avatar.identity.historyID,
      afterID: avatar.identity.historyAfterID,
    }));

    const taken = await calls.takeDevice({ deviceID, signInNumber, histories });

    if (!current()) {
      return 'moved';
    }

    if (!taken) {
      return 'no-answer';
    }

    if (taken.kind === 'later-sign-in-won') {
      numbers.delete(key);

      return taken.kind;
    }

    const opened: Array<Pick<Parameters<typeof buildSignIn>[0][number], 'answer' | 'avatar'>> = [];

    for (const avatar of avatars) {
      const avatarID = avatar.identity.avatarID;

      const unsent = await store.readUnsentFights(avatarID);
      const answer = await calls.readServerAvatar(avatarID, unsent);

      if (!current()) {
        return 'moved';
      }

      if (answer.kind === 'no-answer') {
        return 'no-answer';
      }

      if (answer.kind === 'not-your-device') {
        numbers.delete(key);

        return 'later-sign-in-won';
      }

      opened.push({ avatar, answer });
    }

    const answer = await calls.holdPlay(async () => {
      const account = await store.readAccount(accountID);

      const returning = [];

      // play went on during the calls, so what is lost counts from here
      for (const one of opened) {
        const avatarID = one.avatar.identity.avatarID;

        const lastStoredID =
          one.answer.kind === 'opened' ? one.answer.base.sent.lastStoredID : null;

        const fights = await store.readUnsentFights(avatarID);
        const canSendOn = await store.probeLinksAfter(avatarID, lastStoredID);

        returning.push({ ...one, fights, canSendOn });
      }

      return store.writeSignIn({
        accountID,
        signInNumber,
        timeLeftMs: taken.timeLeftMs,
        nowMs: Math.max(now(), account?.clockSeenMs ?? 0),
        ...buildSignIn(returning, {
          accountID,
          restoredToMs: taken.restoredToMs,
          isLeaving: account?.isLeaving ?? false,
        }),
      });
    });

    if (answer.kind !== 'saved') {
      return answer.kind;
    }

    numbers.delete(key);

    return 'signed-in';
  };

  let attaching: ReturnType<typeof attach> | undefined;
  let sending = false;

  const send = async (avatarID: string, deliver: Deliver) => {
    if (sending || !current()) {
      return 'moved';
    }

    sending = true;

    try {
      const avatar = await store.readAvatar(avatarID);

      if (!avatar || avatar.identity.accountID !== accountID || avatar.sent.endedBy !== null) {
        return 'ended';
      }

      const links = await store.readUnsent(avatarID);
      const rights = await store.readRights(avatarID);
      const account = await store.readAccount(accountID);

      if (!current() || !account || account.isLeaving) {
        return 'moved';
      }

      const historyID = avatar.identity.historyID;
      const plan = avatar.play.plan;

      const request = buildDelivery({
        deviceID,
        avatarID,
        historyID,
        afterID: avatar.sent.lastStoredID,
        links,
        plan: plan && plan.number > avatar.sent.planNumber ? plan : null,
        rights: collectNamedRights(links, rights),
      });

      const reply = await deliver(request);

      if (!current()) {
        return 'moved';
      }

      if (!reply) {
        return 'no-answer';
      }

      if (reply.outcome.kind === 'history-unknown') {
        return 'history-unknown';
      }

      const answer = await store.writeReply({
        avatarID,
        historyID,
        generation: avatar.summary.generation,
        reply,
        nowMs: now(),
      });

      if (answer.kind !== 'saved') {
        return answer.kind;
      }

      const ids = request.links.map((link) =>
        link.kind === 'entry' ? link.entry.id : link.step.id,
      );

      const through = reply.lastStoredID === null ? -1 : ids.indexOf(reply.lastStoredID);

      return {
        ...reply.outcome,
        askAgainMs: reply.news.askAgainMs,
        confirmed: ids.slice(0, through + 1),
      };
    } finally {
      sending = false;
    }
  };

  const scan = async (avatarID: string, read: Parameters<typeof readPayments>[0]) => {
    const avatar = await store.readAvatar(avatarID);

    if (!current() || !avatar || avatar.identity.accountID !== accountID) {
      return null;
    }

    const eligible = avatar.summary.closes.filter(
      (close) => close.state === 'stored' || close.state === 'paid',
    );

    if (avatar.sent.endedBy !== null || !eligible.some((close) => close.state === 'stored')) {
      return null;
    }

    const rewards = await readPayments(
      read,
      eligible.map((close) => close.entryID),
    );

    if (!rewards || !current()) {
      return null;
    }

    const result = await store.writePaid({
      accountID,
      avatarID,
      historyID: avatar.identity.historyID,
      generation: avatar.summary.generation,
      paidEntryIDs: rewards.map((reward) => reward.entryID),
    });

    return current() && result.kind === 'saved' ? rewards : null;
  };

  return {
    store,
    current,
    stop: () => {
      if (active.get(root) === token) {
        active.delete(root);
      }
    },
    send,
    scan,
    attach: async (calls: Attachment, isNew = false) => {
      if (attaching) {
        return attaching;
      }

      attaching = attach(calls, isNew);

      try {
        return await attaching;
      } finally {
        attaching = undefined;
      }
    },
  };
}

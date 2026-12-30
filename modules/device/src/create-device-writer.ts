import type { DeliverInput, DeliverReply, PlayerCalls } from '@vers/play/contract';
import { createWriter } from './create-memory-play-store';
import { buildDelivery } from './delivery/build-delivery';
import { readPayments } from './delivery/read-payments';
import type { PlayStore } from './types';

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

  const attach = async (calls: Attachment) => {
    const saved = await store.readAccount(accountID);

    if (!current()) {
      return 'moved';
    }

    if (saved) {
      return saved.isLeaving ? 'ended' : 'signed-in';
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

    const taken = await calls.takeDevice({ deviceID, signInNumber, histories: [] });

    if (!current()) {
      return 'moved';
    }

    if (!taken) {
      return 'no-answer';
    }

    if (taken.kind === 'later-sign-in-won') {
      return taken.kind;
    }

    const answer = await store.writeSignIn({
      accountID,
      signInNumber,
      timeLeftMs: taken.timeLeftMs,
      nowMs: now(),
      bases: [],
      kept: [],
      notices: [],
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
      (close) =>
        close.historyID === avatar.identity.historyID &&
        (close.state === 'stored' || close.state === 'paid'),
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
    attach: async (calls: Attachment) => {
      if (attaching) {
        return attaching;
      }

      attaching = attach(calls);

      try {
        return await attaching;
      } finally {
        attaching = undefined;
      }
    },
  };
}

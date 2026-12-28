import { buildEntry, buildStep } from '@vers/chain';
import type { Entry, Step } from '@vers/chain';
import type {
  ChainLink,
  DeliverInput,
  DeliverReply,
  PlayerCalls,
  Reward,
  RulesVersion,
} from '@vers/play/contract';
import { createWriter } from './create-memory-play-store';
import type {
  Device,
  LinksWrite,
  PlayPorts,
  PlayStore,
  Run,
  SavedAvatar,
  TapAnswer,
} from './types';

interface Session {
  readonly accountID: string;
  readonly deviceID: string;
}

interface Attachment {
  readonly createSignInNumber: () => Promise<{ signInNumber: number } | null>;
  readonly takeDevice: (
    input: Parameters<PlayerCalls['takeDevice']>[1],
  ) => Promise<Awaited<ReturnType<PlayerCalls['takeDevice']>> | null>;
}

type Page =
  | {
      readonly kind: 'page';
      readonly rewards: ReadonlyArray<Reward>;
      readonly nextCursor: string | null;
    }
  | { readonly kind: 'restart' };

type ReadPage = (cursor: string | null) => Promise<Page | null>;

type Frame = Pick<Step, 'atMs' | 'result'>;

type Deliver = (input: DeliverInput) => Promise<DeliverReply | null>;

const active = new WeakMap<PlayStore, symbol>();
const pending = new WeakMap<PlayStore, Map<string, number>>();

export function createDeviceWriter(root: PlayStore, session: Session, now: () => number) {
  const accountID = session.accountID;
  const deviceID = session.deviceID;
  const token = Symbol('device');
  const store = createWriter(root, accountID);

  active.set(root, token);

  const current = () => active.get(root) === token;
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

      const answer = await store.writeReply({ avatarID, historyID, reply, nowMs: now() });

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

  const scan = async (avatarID: string, read: ReadPage) => {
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
    stop: () => {
      if (current()) {
        active.delete(root);

        createWriter(root, accountID);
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

export async function readPayments(read: ReadPage, ids: ReadonlyArray<string>) {
  const wanted = new Set(ids);
  const payments = new Map<string, Reward>();
  const seen = new Set<string>();

  let cursor: string | null = null;

  do {
    const page: Page | null = await read(cursor);

    if (!page || page.kind === 'restart') {
      return null;
    }

    for (const reward of page.rewards) {
      if (wanted.has(reward.entryID)) {
        payments.set(reward.entryID, reward);
      }
    }

    cursor = page.nextCursor;

    if (cursor !== null) {
      if (seen.has(cursor)) {
        return null;
      }

      seen.add(cursor);
    }
  } while (cursor !== null);

  return [...payments.values()];
}

export function hasMatchingSteps(saved: ReadonlyArray<Frame>, played: ReadonlyArray<Frame>) {
  return (
    saved.length === played.length &&
    saved.every(
      (step, index) => step.atMs === played[index]?.atMs && step.result === played[index]?.result,
    )
  );
}

export function buildDelivery(input: DeliverInput): DeliverInput {
  const encoder = new TextEncoder();

  const links: Array<ChainLink> = [];
  let bytes = encoder.encode(JSON.stringify({ ...input, links })).length;

  for (const link of input.links) {
    bytes += encoder.encode(JSON.stringify(link)).length + (links.length > 0 ? 1 : 0);

    if (bytes > 256 * 1024 || links.length === 500) {
      break;
    }

    links.push(link);
  }

  return { ...input, links };
}

export function buildSteps(
  avatar: SavedAvatar,
  frames: ReadonlyArray<Frame>,
  nowMs: number,
): LinksWrite | null {
  const stage = avatar.play.openStage;

  if (!stage || avatar.play.lastLinkID === null || frames.length === 0) {
    return null;
  }

  let previousID = avatar.play.lastLinkID;
  const links: Array<ChainLink> = [];

  for (const frame of frames) {
    const step = buildStep({
      openEntryID: stage.entryID,
      previousID,
      atMs: frame.atMs,
      result: frame.result,
    });

    links.push({ kind: 'step', step });

    previousID = step.id;
  }

  return { links, nowMs, puts: [], play: { ...avatar.play, lastLinkID: previousID } };
}

type Applied = Pick<Entry, 'kind' | 'role' | 'body' | 'facts' | 'playedMs' | 'stated'>;

export function buildPlay(
  avatar: SavedAvatar,
  applied: Applied,
  version: RulesVersion,
  nowMs: number,
): LinksWrite {
  const entry = buildEntry({
    ...applied,
    avatarID: avatar.identity.avatarID,
    historyID: avatar.identity.historyID,
    previousID: avatar.play.tipEntryID ?? avatar.identity.historyID,
    deviceAtMs: nowMs,
    version: version.number,
  });

  let openStage = avatar.play.openStage;

  if (entry.role === 'opens') {
    openStage = { entryID: entry.id, version };
  }

  if (entry.role === 'closes') {
    openStage = null;
  }

  const play = {
    ...avatar.play,
    core: entry.stated.core,
    tipEntryID: entry.id,
    lastLinkID: entry.id,
    openStage,
    playedUntilMs: avatar.play.playedUntilMs + entry.playedMs,
  };

  return { links: [{ kind: 'entry', entry }], nowMs, puts: entry.stated.puts, play };
}

export async function sendAll(
  run: Run,
  clock: PlayPorts['clock'],
  playThrough: (cutoff: number) => Promise<TapAnswer | { kind: 'idle' | 'step-differs' }>,
  send: (id: string) => ReturnType<Run['writer']['send']>,
): ReturnType<Device['sendAll']> {
  const cutoff = clock.now();
  const deadline = Promise.withResolvers<void>();
  let expired = false;

  const cancel = clock.schedule(() => {
    expired = true;

    deadline.resolve();
  }, 15_000);

  const available = () => !run.signal.aborted && !expired;

  const flush = async () => {
    while (available()) {
      const result = await playThrough(cutoff);

      if (result.kind === 'written') {
        continue;
      }

      if (
        result.kind !== 'idle' &&
        !(result.kind === 'refused' && result.reason === 'no-avatar-chosen')
      ) {
        return false;
      }

      break;
    }

    const targets = await run.writer.store.readAvatars(run.accountID);

    for (const target of targets) {
      const id = target.identity.avatarID;
      const targetID = target.play.lastLinkID;

      if (
        target.sent.endedBy !== null ||
        (targetID === null && target.sent.lastStoredID !== null)
      ) {
        return false;
      }

      if (targetID === null || targetID === target.sent.lastStoredID) {
        continue;
      }

      while (available()) {
        const before = await run.writer.store.readAvatar(id);

        if (
          !before ||
          before.identity.historyID !== target.identity.historyID ||
          before.sent.endedBy !== null
        ) {
          return false;
        }

        if (before.sent.lastStoredID === targetID) {
          break;
        }

        const answer = await send(id);

        if (typeof answer === 'string' || answer.kind !== 'landed') {
          return false;
        }

        if (answer.confirmed.includes(targetID)) {
          break;
        }

        if (answer.confirmed.length === 0) {
          return false;
        }
      }
    }

    return !run.signal.aborted && !expired;
  };

  try {
    const sent = await Promise.race([flush(), deadline.promise, run.stopped]);

    return { kind: sent === true ? 'sent' : 'no-answer' };
  } finally {
    cancel();
  }
}

export async function sendAvatars(
  run: Run,
  send: (run: Run, avatarID: string) => ReturnType<Run['writer']['send']>,
  retryMs = 1000,
) {
  let delayMs = Number.POSITIVE_INFINITY;
  let unanswered = false;

  const avatars = await run.writer.store.readAvatars(run.accountID);

  for (const avatar of avatars) {
    if (run.signal.aborted) {
      break;
    }

    const result = await send(run, avatar.identity.avatarID);

    if (typeof result === 'string') {
      unanswered = true;
      delayMs = Math.min(delayMs, retryMs);
    } else if (result.kind === 'wait') {
      delayMs = Math.min(delayMs, result.retryAfterMs);
    } else if (result.kind === 'landed' || result.kind === 'resend') {
      const remainingLinks = await run.writer.store.readUnsent(avatar.identity.avatarID);

      const next = remainingLinks.length > 0 ? 0 : (result.askAgainMs ?? 60_000);

      delayMs = Math.min(delayMs, next);
    }
  }

  return { delayMs: Number.isFinite(delayMs) ? delayMs : 60_000, unanswered };
}

import { collectRevealCandidates } from '@vers/node-grid';
import type { PlayPorts, Run, SavedAvatar } from './types';

export const APP_NUMBER = 1;

export function collectVersions(avatar: SavedAvatar, nowMs: number) {
  const versions = avatar.sent.news?.versions ?? [];

  return versions
    .filter(
      (version) =>
        version.lowestAppNumber <= APP_NUMBER && version.goodForMs > nowMs - avatar.sent.newsAtMs,
    )
    .toSorted((left, right) => right.number - left.number);
}

export async function prepareVersions(ports: PlayPorts, run: Run, avatarID: string) {
  const store = run.writer.store;

  const avatar = await store.readAvatar(avatarID);

  if (!avatar || avatar.identity.accountID !== run.accountID || avatar.sent.endedBy !== null) {
    return;
  }

  for (const version of collectVersions(avatar, ports.clock.now())) {
    if (run.signal.aborted || !run.writer.current()) {
      return;
    }

    const cached = await store.readContent(version.contentVersion);

    if (run.signal.aborted || !run.writer.current()) {
      return;
    }

    const prepared = await ports.rulesFiles.prepare(version);

    if (prepared.kind !== 'ready' || run.signal.aborted || !run.writer.current()) {
      continue;
    }

    if (cached) {
      return;
    }

    const content = await ports.game.readContent({ contentVersion: version.contentVersion });

    if (!(run.signal.aborted || !run.writer.current()) && content.kind === 'answered') {
      const result = await store.writeContent(version.contentVersion, content.value);

      if (result.kind === 'saved') {
        return;
      }
    }
  }
}

export async function openAvatar(ports: PlayPorts, run: Run, avatarID: string) {
  const response = await ports.game.openAvatar({ avatarID, deviceID: run.deviceID, unsentIDs: [] });

  if (
    response.kind !== 'answered' ||
    response.value.kind !== 'opened' ||
    run.signal.aborted ||
    !run.writer.current()
  ) {
    return false;
  }

  const opened = response.value;
  const store = run.writer.store;

  const page = await readMap(ports, run, avatarID, opened.lastStoredID);

  if (!page) {
    return false;
  }

  const nowMs = ports.clock.now();
  const news = opened.news;
  const steps = opened.openStage?.steps ?? [];

  const play: SavedAvatar['play'] = {
    lastLinkID: opened.lastStoredID,
    tipEntryID: opened.tipEntryID,
    core: opened.core,
    openStage: opened.openStage
      ? { entryID: opened.openStage.entryID, version: opened.openStage.version }
      : null,
    plan: opened.plan,
    playedUntilMs:
      nowMs -
      (opened.openStage || opened.plan?.repeats ? (opened.sinceLastLinkMs ?? 0) : 0) -
      (steps.at(-1)?.atMs ?? 0),
  };

  const saved = await store.writeBase(null, {
    identity: {
      accountID: run.accountID,
      avatarID,
      historyID: opened.historyID,
      historyAfterID: opened.historyAfterID,
      mapSeed: opened.mapSeed,
      name: opened.name,
      way: opened.way,
    },
    play,
    sent: {
      lastStoredID: opened.lastStoredID,
      news,
      newsAtMs: nowMs,
      planNumber: opened.plan?.number ?? 0,
      endedBy: null,
    },
    notices: [],
    nowMs,
    steps,
    records: page.records,
    timeLeftMs: news.timeLeftMs,
  });

  if (saved.kind !== 'saved') {
    return false;
  }

  await refreshReveals(ports, run, avatarID, page.clears);
  await prepareVersions(ports, run, avatarID);

  return !(run.signal.aborted || !run.writer.current());
}

async function readMap(ports: PlayPorts, run: Run, avatarID: string, lastStoredID: string | null) {
  const records = [];
  const clears: Array<string> = [];
  let afterID: string | null = null;

  do {
    const result: Awaited<ReturnType<PlayPorts['game']['readRecords']>> =
      await ports.game.readRecords({ avatarID, lastStoredID, afterID });

    if (
      result.kind !== 'answered' ||
      result.value.kind === 'moved' ||
      run.signal.aborted ||
      !run.writer.current()
    ) {
      return null;
    }

    for (const record of result.value.records) {
      records.push({ key: { ...record.key }, value: record.value });

      const value = record.value;

      if (
        record.key.kind === 'node' &&
        value !== null &&
        typeof value === 'object' &&
        'isCleared' in value &&
        value['isCleared'] === true
      ) {
        clears.push(record.key.id);
      }
    }

    afterID = result.value.nextID;
  } while (afterID !== null);

  return { records, clears };
}

const revealedAt = new WeakMap<Run, Map<string, string>>();

export async function refreshReveals(
  ports: PlayPorts,
  run: Run,
  avatarID: string,
  openedClears?: Array<string>,
) {
  const store = run.writer.store;

  const avatar = await store.readAvatar(avatarID);

  if (
    !avatar ||
    avatar.sent.endedBy !== null ||
    avatar.identity.accountID !== run.accountID ||
    run.signal.aborted ||
    !run.writer.current()
  ) {
    return;
  }

  const key = JSON.stringify([
    avatar.identity.historyID,
    avatar.summary.generation,
    avatar.sent.news?.settledID,
  ]);

  const completed = revealedAt.get(run) ?? new Map<string, string>();

  revealedAt.set(run, completed);

  if (completed.get(avatarID) === key) {
    return;
  }

  const page = openedClears
    ? { clears: openedClears }
    : await readMap(ports, run, avatarID, avatar.sent.lastStoredID);

  const clears = page?.clears;

  if (!clears || run.signal.aborted || !run.writer.current()) {
    return;
  }

  const nodeIDs = collectRevealCandidates(clears);

  const revealed = await ports.game.revealNodes({ avatarID, nodeIDs });

  if (revealed.kind !== 'answered' || run.signal.aborted || !run.writer.current()) {
    return;
  }

  const current = await store.readAvatar(avatarID);

  if (
    !current ||
    current.sent.endedBy !== null ||
    current.summary.generation !== avatar.summary.generation ||
    current.sent.news?.settledID !== avatar.sent.news?.settledID
  ) {
    return;
  }

  const answer = await store.writeFacts(avatarID, revealed.value);

  if (answer.kind === 'saved') {
    completed.set(avatarID, key);
  }
}

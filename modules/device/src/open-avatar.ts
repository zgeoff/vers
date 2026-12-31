import { APP_NUMBER } from '@vers/game-contract/constants';
import type { RulesVersion } from '@vers/play/contract';
import { collectRevealCandidates } from './collect-reveal-candidates';
import { readAnswer } from './delivery/read-answer';
import { readMap } from './sign-in/read-map';
import { readServerAvatar } from './sign-in/read-server-avatar';
import type { PlayPorts, Run, SavedAvatar } from './types';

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

  const open = avatar.play.openStage?.version;

  // an open fight ends on the version that it started on, which may take no new fight any more
  if (open) {
    await prepareVersion(ports, run, open);
  }

  for (const version of collectVersions(avatar, ports.clock.now())) {
    if (version.number === open?.number) {
      return;
    }

    const isReady = await prepareVersion(ports, run, version);

    if (isReady) {
      return;
    }
  }
}

export async function openAvatar(ports: PlayPorts, run: Run, avatarID: string) {
  const answer = await readServerAvatar(ports, run, avatarID);

  if (answer.kind !== 'opened') {
    return false;
  }

  const saved = await run.writer.store.writeBase(null, { ...answer.base, notices: [] });

  if (saved.kind !== 'saved') {
    return false;
  }

  await refreshReveals(ports, run, avatarID, answer.clears);
  await prepareVersions(ports, run, avatarID);

  return !(run.signal.aborted || !run.writer.current());
}

const revealedAt = new WeakMap<Run, Map<string, string>>();

export async function refreshReveals(
  ports: PlayPorts,
  run: Run,
  avatarID: string,
  openedClears?: ReadonlyArray<string>,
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

  const revealed = await readAnswer(run, ports.game.revealNodes({ avatarID, nodeIDs }));

  if (!revealed || run.signal.aborted || !run.writer.current()) {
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

  const answer = await store.writeFacts(avatarID, revealed);

  if (answer.kind === 'saved') {
    completed.set(avatarID, key);
  }
}

async function prepareVersion(ports: PlayPorts, run: Run, version: RulesVersion): Promise<boolean> {
  const store = run.writer.store;
  const isStopped = () => run.signal.aborted || !run.writer.current();

  if (isStopped()) {
    return false;
  }

  const cached = await store.readContent(version.contentVersion);

  if (isStopped()) {
    return false;
  }

  const prepared = await ports.rulesFiles.prepare(version);

  if (prepared.kind !== 'ready' || isStopped()) {
    return false;
  }

  if (cached) {
    return true;
  }

  const content = await readAnswer(
    run,
    ports.game.readContent({ contentVersion: version.contentVersion }),
  );

  if (!content || isStopped()) {
    return false;
  }

  const result = await store.writeContent(version.contentVersion, content);

  return result.kind === 'saved';
}

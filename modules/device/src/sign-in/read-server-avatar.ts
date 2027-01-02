import { isWearFact } from '@vers/rules/contract';
import { readAnswer } from '../delivery/read-answer';
import { pickNextRun } from '../play/plan/pick-next-run';
import type { PlayPorts, Run, UnsentFight } from '../types';
import { readMap } from './read-map';
import type { ServerAvatar } from './types';

// a request holds 500 links at most, so nothing after them can be stored without the device knowing
const MOST_IDS = 500;

export async function readServerAvatar(
  ports: PlayPorts,
  run: Run,
  avatarID: string,
  fights: ReadonlyArray<UnsentFight> = [],
): Promise<ServerAvatar> {
  const isCurrent = () => !run.signal.aborted && run.writer.current();
  const unsentIDs = fights.slice(0, MOST_IDS).map((fight) => fight.entryID);

  const response = await run.game.openAvatar({ avatarID, deviceID: run.deviceID, unsentIDs });

  if (!isCurrent()) {
    return { kind: 'no-answer' };
  }

  if (response.kind === 'not-found') {
    return { kind: 'not-found' };
  }

  const opened = await readAnswer(run, response);

  if (!opened) {
    return { kind: 'no-answer' };
  }

  if (opened.kind !== 'opened') {
    return opened;
  }

  const map = await readMap(run, avatarID, opened.lastStoredID);
  const account = await run.writer.store.readAccount(run.accountID);

  if (!map || !isCurrent()) {
    return { kind: 'no-answer' };
  }

  // the saved clock never goes back here. The next play moves every saved time back at once
  const nowMs = Math.max(ports.clock.now(), account?.clockSeenMs ?? 0);
  const news = opened.news;
  const openStage = opened.openStage;
  const steps = openStage?.steps ?? [];
  const sinceMs = openStage || pickNextRun(opened) ? (opened.sinceLastLinkMs ?? 0) : 0;

  const base = {
    identity: {
      accountID: run.accountID,
      avatarID,
      historyID: opened.historyID,
      historyAfterID: opened.historyAfterID,
      mapSeed: opened.mapSeed,
      name: opened.name,
      way: opened.way,
    },
    play: {
      lastLinkID: opened.lastStoredID,
      tipEntryID: opened.tipEntryID,
      core: opened.core,
      openStage: openStage && { entryID: openStage.entryID, version: openStage.version },
      plan: opened.plan,
      playedUntilMs: nowMs - sinceMs - (steps.at(-1)?.atMs ?? 0),
    },
    sent: {
      lastStoredID: opened.lastStoredID,
      news,
      newsAtMs: nowMs,
      planNumber: opened.plan?.number ?? 0,
      endedBy: null,
    },
    storedIDs: opened.storedIDs,
    gear: opened.gear.filter((fact) => isWearFact(fact)),
    nowMs,
    steps,
    records: map.records,
    timeLeftMs: news.timeLeftMs,
  };

  return { kind: 'opened', base, clears: map.clears };
}

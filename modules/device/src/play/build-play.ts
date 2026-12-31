import { buildEntry, buildStep } from '@vers/chain';
import type { Entry, Step } from '@vers/chain';
import type { ChainLink, RulesVersion } from '@vers/play/contract';
import type { LinksWrite, SavedAvatar } from '../types';

type Frame = Pick<Step, 'atMs' | 'result'>;

export function hasMatchingSteps(saved: ReadonlyArray<Frame>, played: ReadonlyArray<Frame>) {
  return (
    saved.length === played.length &&
    saved.every(
      (step, index) => step.atMs === played[index]?.atMs && step.result === played[index]?.result,
    )
  );
}

export function buildSteps(
  avatar: SavedAvatar,
  lastStepID: string | null,
  frames: ReadonlyArray<Frame>,
  nowMs: number,
): LinksWrite | null {
  const stage = avatar.play.openStage;

  if (!stage || frames.length === 0) {
    return null;
  }

  // a choice between two steps is no part of the fight
  let previousID = lastStepID ?? stage.entryID;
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

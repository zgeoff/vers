import { isJson } from '@vers/canonical-json';
import type { Json } from '@vers/canonical-json';
import type { DeviceRefusal } from '@vers/device-contract';
import type { ChainLink, Plan, RulesVersion } from '@vers/play/contract';
import type { ApplyInput, EntryDraft, WornItems } from '@vers/rules';
import {
  collectWornIDs,
  hashReadFact,
  parseBuildRecord,
  parseRecordKey,
} from '@vers/rules/contract';
import { findUsableRight } from './gear/find-usable-right';
import { pickRightUses } from './gear/pick-right-uses';
import type { ChoiceTap, SavedRight } from './gear/types';
import { collectVersions } from './open-avatar';
import { buildPlay, buildSteps, hasMatchingSteps } from './play/build-play';
import { CATCH_UP_MS } from './play/constants';
import type { FrameFeed, PlayedStage, StageMoment } from './play/create-frame-feed';
import { findStartTime } from './play/find-start-time';
import { stopRepeat } from './play/plan/stop-repeat';
import { readWorn } from './play/read-worn';
import type { FightNews, PlayTap } from './play/types';
import type { LinksWrite, PlayPorts, SavedAvatar, TapAnswer } from './types';

const LAST_FRAME_AGE_MS = 1000;

interface Turn {
  readonly frames: FrameFeed;
  readonly stopped: Promise<void>;
  readonly clockSeenMs: number;
  readonly ports: Pick<PlayPorts, 'faults' | 'rulesFiles' | 'screens' | 'store'>;
  readonly avatar: SavedAvatar;
  readonly deviceID: string;
  readonly signInNumber: number;
  readonly nowMs: number;
  readonly action: PlayTap | null;
  readonly current: () => boolean;

  // the longest that the open fight can last
  readonly onStage: (maximumMs: number) => void;
}

export async function playStage(
  turn: Turn,
): Promise<TapAnswer | { kind: 'idle' | 'step-differs' } | { kind: 'moved' }> {
  const ports = turn.ports;
  const avatar = turn.avatar;
  const nowMs = turn.nowMs;
  const action = turn.action;
  const saved = avatar.play;
  const open = saved.openStage;
  const start = action && 'run' in action ? action : null;
  const leave = action && 'stageID' in action ? action : null;
  const choice = action && 'kind' in action ? action : null;
  const id = avatar.identity.avatarID;

  if (avatar.sent.endedBy !== null) {
    return refused('waiting-for-server');
  }

  if (
    open &&
    action &&
    !choice &&
    (start ? start.leavesStageID : leave?.stageID) !== (open.stageID ?? pickStageID(saved.core))
  ) {
    return refused('another-fight-is-open');
  }

  if (!open && leave && saved.plan?.repeats) {
    return stopRepeat({
      store: ports.store,
      publishChange: ports.screens.publishChange,
      avatar,
      plan: saved.plan,
      stageID: leave.stageID,
    });
  }

  if (!open && ((start && start.leavesStageID !== null) || leave)) {
    return refused('another-fight-is-open');
  }

  if (nowMs < turn.clockSeenMs) {
    if (!turn.current()) {
      return refused('signed-out');
    }

    const point = {
      ...avatar.identity,
      generation: avatar.summary.generation,
      lastLinkID: saved.lastLinkID,
      signInNumber: turn.signInNumber,
    };

    const changed = await ports.store.writeClock(avatar.identity.accountID, nowMs, point);

    if (changed.kind === 'moved') {
      return { kind: 'moved' };
    }

    if (changed.kind !== 'saved') {
      return { kind: 'stopped', reason: 'cannot-save' };
    }
  }

  if (choice) {
    return playChoice(turn, choice);
  }

  let current = avatar;
  let pending: LinksWrite | null = null;
  let finished: PlayedStage | null = null;
  let repeats = saved.plan?.repeats ?? null;
  const news: Array<FightNews> = [];

  const loaded = open
    ? await Promise.race([ports.rulesFiles.load(open.version.number), turn.stopped])
    : null;

  if (open && loaded?.kind !== 'loaded' && !start) {
    return refused('needs-connection');
  }

  if (open && loaded?.kind === 'loaded') {
    if (saved.core === null) {
      return refused('needs-connection');
    }

    const rules = loaded.rules;
    const stage = rules.readCore(saved.core).openStage;

    if (
      !stage ||
      (start && start.leavesStageID !== stage.id) ||
      (leave && leave.stageID !== stage.id)
    ) {
      return refused('another-fight-is-open');
    }

    turn.onStage(stage.input.maximumMs);

    const elapsed = Math.max(0, nowMs - saved.playedUntilMs);

    const steps = await ports.store.readSteps(id, open.entryID);

    const moments: Array<StageMoment> = [];

    const fight = rules.createStage(stage.input, {
      onMoment: (moment) => {
        moments.push(moment);
      },
    });

    const played = {
      avatarID: id,
      openEntryID: open.entryID,
      stageID: stage.id,
      activityID: stage.activityID,
      closeID: null,
      fight,
      moments,
    };

    const replay = fight.advance(steps.at(-1)?.atMs ?? 0);
    const differs = !hasMatchingSteps(steps, replay);

    if (differs) {
      if (turn.current()) {
        ports.faults.recordFault({
          kind: 'step-differs',
          openEntryID: open.entryID,
          version: open.version.number,
        });
      }

      if (!start) {
        return { kind: 'step-differs' };
      }
    } else {
      const frames = fight.advance(elapsed);
      const savedStepID = steps.at(-1)?.id ?? null;
      const stepped = buildSteps(avatar, savedStepID, frames, nowMs);

      if (stepped) {
        current = { ...avatar, play: stepped.play };
      }

      const outcome = fight.readOutcome();

      if (outcome.end === 'running' && !action) {
        const result = stepped ? await writeTurn(turn, stepped) : null;

        if (result && result.kind !== 'written') {
          return result;
        }

        if (turn.current()) {
          turn.frames.publish(played);
        }

        return { kind: 'idle' };
      }

      const lastStepID = stepped ? stepped.play.lastLinkID : savedStepID;

      const close = await apply(turn, current, {
        version: open.version,
        draft: {
          kind: 'close-stage',
          body: {
            stageID: stage.id,
            lastStepID,
            end: outcome.end === 'running' ? 'left' : 'ended',
            atMs: outcome.atMs,
          },
        },
        stage: fight,
        puts: [],
      });

      if (close.kind === 'refused') {
        return close;
      }

      if (leave || (outcome.end === 'defeated' && saved.plan?.afterDefeat !== 'retry')) {
        repeats = null;
      }

      const endedAgoMs = elapsed - outcome.atMs;

      // time away ends many fights at once, and nobody watched those
      if (endedAgoMs <= LAST_FRAME_AGE_MS) {
        finished = { ...played, closeID: close.write.play.tipEntryID };
      }

      if (outcome.end === 'won' && endedAgoMs <= CATCH_UP_MS) {
        news.push({ kind: 'fight-won', openID: open.entryID });
      }

      pending = { ...close.write, links: [...(stepped?.links ?? []), ...close.write.links] };
      current = { ...avatar, play: pending.play };
    }
  }

  const run = start?.run ?? repeats;

  if (run && (start || !open)) {
    const versions = collectVersions(avatar, nowMs);

    if (versions.length === 0 && (avatar.sent.news?.versions.length ?? 0) > 0) {
      return refused('update-needed');
    }

    // read before the items' facts, as for a choice
    const rights = await ports.store.readRights(id);
    const worn = await readWorn(ports.store, id);

    for (const version of versions) {
      const draft = {
        kind: 'open-stage',
        body: {
          run: { ...run },
          worn: { ...worn },
          marks: (avatar.sent.news?.marks ?? []).map((mark) => ({
            name: mark.name,
            grantID: mark.grantID,
          })),
        },
      };

      const opened = await apply(turn, current, {
        version,
        draft,
        stage: null,
        puts: pending?.puts ?? [],
      });

      if (opened.kind === 'refused') {
        if (opened.reason === 'needs-connection') {
          continue;
        }

        const isGone = opened.reason === 'unknown-activity' && version === versions[0];

        if (isGone && !start && saved.plan) {
          return stopRepeat({
            store: ports.store,
            publishChange: ports.screens.publishChange,
            avatar,
            plan: saved.plan,
            stageID: run.nodeID,
          });
        }

        return opened;
      }

      const cost = opened.write.play.playedUntilMs - current.play.playedUntilMs;
      let from = start && !pending ? nowMs : current.play.playedUntilMs;

      const account = await ports.store.readAccount(avatar.identity.accountID);

      if (!account || account.isLeaving) {
        return refused('waiting-for-server');
      }

      if (account.timeLeftMs !== null) {
        const candidate = await Promise.race([ports.rulesFiles.load(version.number), turn.stopped]);

        if (candidate?.kind !== 'loaded' || opened.write.play.core === null) {
          return refused('needs-connection');
        }

        const maximum =
          candidate.rules.readCore(opened.write.play.core).openStage?.input.maximumMs ?? 0;

        const usedMs =
          account.undeliveredMs +
          (pending?.links ?? []).reduce(
            (sum, link) => sum + (link.kind === 'entry' ? link.entry.playedMs : 0),
            0,
          );

        const covered = { timeLeftMs: account.timeLeftMs, repliedAtMs: account.repliedAtMs };

        const startTime = findStartTime(covered, {
          nowMs,
          fromMs: from,
          usedMs,
          lengthMs: cost + maximum,
          isRepeat: !start,
        });

        if (startTime === null) {
          return refused('no-time-left');
        }

        from = startTime;
      }

      if (!start && from + cost > nowMs) {
        return { kind: 'idle' };
      }

      const links: Array<ChainLink> = [...(pending?.links ?? []), ...opened.write.links];

      pending = {
        ...opened.write,
        ...pickGearUses(opened.write, rights, worn),
        links,
        puts: [...(pending?.puts ?? []), ...opened.write.puts],
        play: { ...opened.write.play, playedUntilMs: from + cost },
        ...(start ? {} : { skippedMs: from - current.play.playedUntilMs }),
      };

      repeats = run;
      break;
    }

    if (!pending?.play.openStage) {
      return refused('needs-connection');
    }
  }

  if (!pending) {
    return { kind: 'idle' };
  }

  const plan: Plan = {
    number: Math.max(saved.plan?.number ?? 0, avatar.sent.planNumber) + 1,
    afterDefeat: saved.plan?.afterDefeat ?? 'stop',
    repeats,
  };

  if (start && pending.play.openStage) {
    news.push({
      kind: 'fight-started',
      openID: pending.play.openStage.entryID,
      nodeID: start.run.nodeID,
    });
  }

  return writeTurn(turn, { ...pending, play: { ...pending.play, plan } }, finished, news);
}

function refused(reason: DeviceRefusal) {
  return { kind: 'refused', reason } as const;
}

function pickStageID(core: Json) {
  if (core === null || typeof core !== 'object' || !('openStage' in core)) {
    return null;
  }

  const stage = core['openStage'];

  return stage !== null && typeof stage === 'object' && 'id' in stage ? stage['id'] : undefined;
}

// A choice changes no fight that is open, so it goes in as it comes and counts from the next start.
async function playChoice(turn: Turn, choice: ChoiceTap): Promise<TapAnswer | { kind: 'moved' }> {
  const avatar = turn.avatar;
  const store = turn.ports.store;
  const avatarID = avatar.identity.avatarID;
  const open = avatar.play.openStage;
  const versions = open ? [open.version] : collectVersions(avatar, turn.nowMs);

  if (versions.length === 0 && (avatar.sent.news?.versions.length ?? 0) > 0) {
    return refused('update-needed');
  }

  const draft = { kind: choice.kind, body: { ...choice.body } };
  const newID = choice.kind === 'wear' ? choice.body.itemID : null;

  // read before the item's fact, so the save refuses a right that goes back in between
  const rights = await store.readRights(avatarID);

  if (newID !== null && !findUsableRight(rights, newID)) {
    return refused('needs-connection');
  }

  for (const version of versions) {
    const applied = await apply(turn, avatar, { version, draft, stage: null, puts: [] });

    if (applied.kind === 'built') {
      const worn = await readWorn(store, avatarID);

      return writeTurn(turn, { ...applied.write, ...pickGearUses(applied.write, rights, worn) });
    }

    if (applied.reason !== 'needs-connection') {
      return applied;
    }
  }

  return refused('needs-connection');
}

type Built = { kind: 'built'; write: LinksWrite } | { kind: 'refused'; reason: DeviceRefusal };

interface EntryInput {
  readonly version: RulesVersion;
  readonly draft: EntryDraft;
  readonly stage: ApplyInput['stage'];
  readonly puts: LinksWrite['puts'];
}

async function apply(turn: Turn, avatar: SavedAvatar, entry: EntryInput): Promise<Built> {
  const version = entry.version;
  const draft = entry.draft;
  const stage = entry.stage;
  const puts = entry.puts;
  const store = turn.ports.store;
  const id = avatar.identity.avatarID;

  const content = await store.readContent(version.contentVersion);
  const loaded = await Promise.race([turn.ports.rulesFiles.load(version.number), turn.stopped]);

  if (!content || loaded?.kind !== 'loaded') {
    return refused('needs-connection');
  }

  const rules = loaded.rules;
  const core = avatar.play.core === null ? rules.createCore() : rules.readCore(avatar.play.core);

  if (
    draft.kind === 'open-stage' &&
    avatar.play.openStage &&
    turn.action &&
    'run' in turn.action &&
    core.openStage?.id !== turn.action.leavesStageID
  ) {
    return refused('another-fight-is-open');
  }

  const keys = rules.collectFacts(core, draft);

  const facts = await store.readFacts(id, keys);

  const sources = { content, facts, mapSeed: avatar.identity.mapSeed };
  const reads = rules.collectReads(sources, core, draft);

  const records = await store.readRecords(id, reads);

  const input: ApplyInput = {
    ...sources,
    stage,
    avatarID: id,
    version: version.number,
    records: {
      read: (key) => {
        const put = puts.find((candidate) => {
          const stored = parseRecordKey(candidate.key);

          return stored?.kind === key.kind && stored.id === key.id;
        });

        return put ? (put.value ?? undefined) : records.read(key);
      },
    },
  };

  const refs = [];

  for (const key of keys) {
    const fact = facts.read(key);

    if (!fact) {
      return refused('needs-connection');
    }

    refs.push({ id: `${key.kind}:${key.id}`, hash: hashReadFact(fact) });
  }

  const completed = rules.completeDraft(input, core, draft);
  const result = rules.applyEntry(input, core, completed);

  if (result.kind === 'refused') {
    return result;
  }

  const next = result.core;
  const pay = result.pay;

  if (!isJson(next) || !isJson(pay)) {
    throw new Error('Invalid rules result');
  }

  const stated = {
    core: next,
    pay,
    puts: result.puts.map((put) => ({ key: { ...put.key }, value: put.value })),
  };

  const write = buildPlay(
    avatar,
    {
      ...completed,
      playedMs: result.playedMs,
      role: rules.pickEntryRole(completed.kind),
      facts: refs,
      stated,
    },
    version,
    turn.nowMs,
  );

  if (write.play.openStage && next.openStage) {
    return {
      kind: 'built',
      write: {
        ...write,
        play: { ...write.play, openStage: { ...write.play.openStage, stageID: next.openStage.id } },
      },
    };
  }

  return { kind: 'built', write };
}

async function writeTurn(
  turn: Turn,
  write: LinksWrite,
  finished: PlayedStage | null = null,
  news: ReadonlyArray<FightNews> = [],
): Promise<TapAnswer | { kind: 'moved' }> {
  if (!turn.current()) {
    return refused('signed-out');
  }

  const avatar = turn.avatar;

  const result = await turn.ports.store.writeLinks(
    {
      ...avatar.identity,
      generation: avatar.summary.generation,
      signInNumber: turn.signInNumber,
      lastLinkID: avatar.play.lastLinkID,
    },
    write,
  );

  if (result.kind === 'cannot-save') {
    return { kind: 'stopped', reason: 'cannot-save' };
  }

  if (result.kind !== 'saved') {
    return { kind: 'moved' };
  }

  if (turn.current()) {
    // the killing blow, while the screen still shows this stage
    if (finished) {
      turn.frames.publish(finished);
    }

    turn.ports.screens.publishChange(avatar.identity.avatarID);

    for (const fight of news) {
      turn.ports.screens.publishFight(avatar.identity.avatarID, fight);
    }
  }

  return { kind: 'written' };
}

// A choice changes what the avatar wears, and so does a start on content that took a slot away.
function pickGearUses(
  write: LinksWrite,
  rights: ReadonlyArray<SavedRight>,
  worn: WornItems,
): Pick<LinksWrite, 'rights'> {
  const put = write.puts.find((one) => parseRecordKey(one.key)?.kind === 'build');

  if (!put) {
    return {};
  }

  const next = parseBuildRecord(put.value ?? undefined).worn;

  return { rights: pickRightUses(rights, collectWornIDs(worn), collectWornIDs(next)) };
}

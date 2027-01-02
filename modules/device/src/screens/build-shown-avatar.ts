import type { Json } from '@vers/canonical-json';
import type { ShownAvatar } from '@vers/device-contract';
import type { SavedAvatar } from '../types';
import type { SavedRules } from './read-saved-rules';
import type { SavedGear, ShownLevelUps } from './types';

interface ShownParts {
  readonly gear: SavedGear;

  // what the next fight starts on
  readonly next: SavedRules | null;
  readonly levelUps: ReadonlyArray<ShownLevelUps>;
}

export function buildShownAvatar(avatar: SavedAvatar, parts: ShownParts): ShownAvatar {
  const { news, ...sent } = avatar.sent;

  return {
    ...avatar,
    summary: { ...avatar.summary, levelUps: parts.levelUps },
    sent: {
      ...sent,
      settledID: news?.settledID ?? null,
      marks: (news?.marks ?? []).map((mark) => mark.name),
    },
    gear: parts.gear.shown,
    build: parts.next && pickBuild(avatar, parts.gear, parts.next),
  };
}

// Only the rules know how a build comes from the core and the gear, and they say so by filling in a
// start.
function pickBuild(avatar: SavedAvatar, gear: SavedGear, saved: SavedRules): Json {
  const rules = saved.rules;
  const core = avatar.play.core === null ? rules.createCore() : rules.readCore(avatar.play.core);
  const activityID = saved.content.activities[0]?.id ?? '';

  const started = rules.completeDraft(
    {
      content: saved.content,
      mapSeed: avatar.identity.mapSeed,
      avatarID: avatar.identity.avatarID,
      version: saved.number,
      stage: null,
      facts: gear.facts,
      records: gear.records,
    },
    core,
    {
      kind: 'open-stage',
      body: {
        run: { kind: 'start', activityID, nodeID: '0_0' },
        marks: [],
        worn: gear.shown.worn,
      },
    },
  );

  const body = started.body;

  return typeof body === 'object' && body !== null && 'build' in body
    ? (body['build'] ?? null)
    : null;
}

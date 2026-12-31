import type { Json } from '@vers/canonical-json';
import type { SavedAvatar } from '../types';
import type { SavedRules } from './read-saved-rules';
import type { SavedGear, ShownAvatar } from './types';

export function buildShownAvatar(
  avatar: SavedAvatar,
  gear: SavedGear,
  saved: SavedRules | null,
): ShownAvatar {
  const { news: _, ...sent } = avatar.sent;

  return { ...avatar, sent, gear: gear.shown, build: saved && pickBuild(avatar, gear, saved) };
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
      body: { run: { kind: 'start', activityID, nodeID: '0_0' }, marks: [], ...gear.shown.worn },
    },
  );

  const body = started.body;

  return typeof body === 'object' && body !== null && 'build' in body
    ? (body['build'] ?? null)
    : null;
}

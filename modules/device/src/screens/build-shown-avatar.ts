import type { Json } from '@vers/canonical-json';
import type { RevealedNode } from '@vers/rules';
import type { SavedAvatar } from '../types';
import type { SavedRules } from './read-saved-rules';
import type { ShownAvatar } from './types';

export function buildShownAvatar(avatar: SavedAvatar, saved: SavedRules | null): ShownAvatar {
  const { news: _, ...sent } = avatar.sent;

  return { ...avatar, sent, build: saved && pickBuild(avatar, saved) };
}

// a build needs no fact and no record
const noFacts = new Map<string, RevealedNode>();
const noRecords = new Map<string, Json>();

// Only the rules know how a build comes from the core, and they say so by filling in a start.
function pickBuild(avatar: SavedAvatar, saved: SavedRules): Json {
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
      facts: { read: (key) => noFacts.get(key.id) },
      records: { read: (key) => noRecords.get(key.id) },
    },
    core,
    {
      kind: 'open-stage',
      body: { run: { kind: 'start', activityID, nodeID: '0_0' }, marks: [] },
    },
  );

  const body = started.body;

  return typeof body === 'object' && body !== null && 'build' in body
    ? (body['build'] ?? null)
    : null;
}

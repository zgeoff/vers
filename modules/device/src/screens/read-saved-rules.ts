import { APP_NUMBER } from '@vers/game-contract/constants';
import type { ContentDocument, Rules } from '@vers/rules';
import type { PlayPorts, SavedAvatar } from '../types';

export interface SavedRules {
  readonly rules: Rules;
  readonly number: number;
  readonly content: ContentDocument;
}

// The rules that a screen reads the avatar with: those of its open fight, or the newest saved here.
// Reading needs no version that still takes a new fight.
export async function readSavedRules(
  ports: Pick<PlayPorts, 'rulesFiles' | 'store'>,
  avatar: SavedAvatar,
): Promise<SavedRules | null> {
  const open = avatar.play.openStage?.version;

  const known = (avatar.sent.news?.versions ?? [])
    .filter((version) => version.lowestAppNumber <= APP_NUMBER)
    .toSorted((left, right) => right.number - left.number);

  for (const version of open ? [open, ...known] : known) {
    const loaded = await ports.rulesFiles.load(version.number);
    const content = await ports.store.readContent(version.contentVersion);

    if (loaded.kind === 'loaded' && content) {
      return { rules: loaded.rules, number: version.number, content };
    }
  }

  return null;
}

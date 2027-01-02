import type { Run, StoreAnswer } from '../../types';
import { pickRunChoice } from './pick-run-choice';
import type { RunChoice } from './pick-run-choice';

interface RunChoiceWrite {
  readonly run: Run;
  readonly choice: RunChoice;
  readonly nowMs: number;
  readonly isCurrent: () => boolean;
  readonly publishChange: (avatarID: string) => void;
}

// what the avatar that plays does after a defeat or at a break, which its run keeps to
export async function writeRunChoice(input: RunChoiceWrite): Promise<StoreAnswer> {
  const store = input.run.writer.store;

  const account = await store.readAccount(input.run.accountID);

  if (!account || account.playingAvatarID === null) {
    return { kind: 'moved' };
  }

  const avatarID = account.playingAvatarID;

  const avatar = await store.readAvatar(avatarID);

  if (!avatar || !input.isCurrent()) {
    return { kind: 'moved' };
  }

  const next = pickRunChoice(avatar, input.choice, input.nowMs);

  const answer = await store.writePlan(
    avatarID,
    avatar.identity.historyID,
    next.plan,
    next.playedUntilMs,
  );

  if (answer.kind === 'saved' && input.isCurrent()) {
    input.publishChange(avatarID);
  }

  return answer;
}

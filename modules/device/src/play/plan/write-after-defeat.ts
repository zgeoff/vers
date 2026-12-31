import type { Device, Run, StoreAnswer } from '../../types';

interface AfterDefeatWrite {
  readonly run: Run;
  readonly afterDefeat: Parameters<Device['setAfterDefeat']>[0];
  readonly isCurrent: () => boolean;
  readonly publishChange: (avatarID: string) => void;
}

// what the avatar that plays does after a defeat, which its run keeps to
export async function writeAfterDefeat(input: AfterDefeatWrite): Promise<StoreAnswer> {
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

  const plan = avatar.play.plan;

  const saved = await store.writePlan(avatarID, avatar.identity.historyID, {
    afterDefeat: input.afterDefeat,
    number: Math.max(plan?.number ?? 0, avatar.sent.planNumber) + 1,
    repeats: plan?.repeats ?? null,
  });

  if (saved.kind === 'saved' && input.isCurrent()) {
    input.publishChange(avatarID);
  }

  return saved;
}

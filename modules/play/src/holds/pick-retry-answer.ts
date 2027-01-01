import type { HeldAvatar, RetryAnswer, RetryInput } from '../types';

type Held = Pick<HeldAvatar, 'avatarID' | 'version'>;

export function pickRetryAnswer(holds: ReadonlyArray<Held>, input: RetryInput): RetryAnswer {
  const retried = holds
    .filter((held) =>
      'avatar' in input ? held.avatarID === input.avatar : held.version === input.version,
    )
    .map((held) => held.avatarID);

  if (retried.length > 0) {
    return { kind: 'retried', retried };
  }

  return {
    kind: 'not-held',
    held: holds.map((held) => ({ avatarID: held.avatarID, version: held.version })),
  };
}

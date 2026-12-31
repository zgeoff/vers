import { createWriter } from '../create-memory-play-store';
import type { PlayPorts, StoreAnswer } from '../types';

// Removes a notice while no play runs here. It waits for no other tab: one that plays shows the
// notice too.
export async function removeStoppedNotice(
  ports: Pick<PlayPorts, 'session' | 'store' | 'writer'>,
  noticeID: string,
): Promise<StoreAnswer> {
  const session = await ports.session.readSession();

  if (!session) {
    return { kind: 'moved' };
  }

  let answer: StoreAnswer = { kind: 'moved' };

  await ports.writer.runIfFree(async () => {
    const store = createWriter(ports.store, session.accountID, session.isCurrent);

    answer = await store.removeNotice(noticeID);
  });

  return answer;
}

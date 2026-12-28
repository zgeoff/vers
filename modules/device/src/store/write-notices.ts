import type { PlayNotice, State } from '../types';

export function writeNotices(state: State, notices: ReadonlyArray<PlayNotice>) {
  for (const notice of notices) {
    state.notices.set(notice.id, notice);
  }
}

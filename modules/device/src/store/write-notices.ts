import type { Draft, PlayNotice } from '../types';

export function writeNotices(draft: Draft, notices: ReadonlyArray<PlayNotice>) {
  for (const notice of notices) {
    draft.puts.push({ table: 'notice', id: [notice.id], value: notice });
  }
}

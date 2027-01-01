import { css } from '@vers/styled-system/css';
import { useAvatarList } from '../../device/reads/use-avatar-list';
import { usePlayStore } from '../../device/state/use-play-store';
import { RespitePanel } from '../../respite';
import { AVATARS_FAILED } from '../avatars/constants';

const page = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '4',
  padding: '6',
  textAlign: 'center',
});

export function RespitePage() {
  const list = useAvatarList();
  const hasAvatar = usePlayStore((state) => state.activeAvatarID !== null);

  return (
    <main className={page}>
      <RespitePanel state={pickState(list, hasAvatar)} />
    </main>
  );
}

function pickState(list: ReturnType<typeof useAvatarList>, hasAvatar: boolean) {
  // the chosen avatar isn't saved here either
  if (list.hasFailed) {
    return { kind: 'failed', message: AVATARS_FAILED } as const;
  }

  if (hasAvatar) {
    return { kind: 'ready' } as const;
  }

  if (list.avatars === undefined) {
    return { kind: 'loading' } as const;
  }

  return { kind: list.avatars.length === 0 ? 'no-avatars' : 'none-chosen' } as const;
}

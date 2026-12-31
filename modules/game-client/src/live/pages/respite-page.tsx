import { css } from '@vers/styled-system/css';
import { useAvatarList } from '../../device/reads/use-avatar-list';
import { usePlayStore } from '../../device/state/use-play-store';
import { RespitePanel } from '../../respite';

const page = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '4',
  padding: '6',
  textAlign: 'center',
});

export function RespitePage() {
  const avatars = useAvatarList().avatars;
  const hasAvatar = usePlayStore((state) => state.activeAvatarID !== null);

  return (
    <main className={page}>
      <RespitePanel state={pickState(avatars, hasAvatar)} />
    </main>
  );
}

function pickState(avatars: ReturnType<typeof useAvatarList>['avatars'], hasAvatar: boolean) {
  if (hasAvatar) {
    return { kind: 'ready' } as const;
  }

  if (avatars === undefined) {
    return { kind: 'loading' } as const;
  }

  return { kind: avatars.length === 0 ? 'no-avatars' : 'none-chosen' } as const;
}

import { Heading, Text } from '@vers/design-system';
import { css, cx } from '@vers/styled-system/css';
import { GameLink } from '../address/game-link';

const screen = css({
  alignItems: 'center',
  display: 'flex',
  flexDirection: 'column',
  gap: '6',
  padding: '8',
});

const grid = css({
  display: 'grid',
  gap: '4',
  gridTemplateColumns: '[repeat(auto-fill,minmax(12rem,1fr))]',
  width: 'full',
});

const card = css({
  alignItems: 'flex-start',
  backgroundColor: 'bg.panel',
  borderColor: 'border',
  borderRadius: 'lg',
  borderWidth: '[1px]',
  color: 'text.primary',
  cursor: '[pointer]',
  display: 'flex',
  flexDirection: 'column',
  gap: '2',
  minHeight: 'tileMin',
  padding: '5',
  textAlign: 'left',
  transitionDuration: 'fast',
  transitionProperty: '[border-color]',
  _hover: { borderColor: 'border.strong' },
});

const activeCard = css({ borderColor: 'border.strong' });

const createSlot = css({
  alignItems: 'center',
  borderColor: 'border.strong',
  borderRadius: 'lg',
  borderStyle: '[dashed]',
  borderWidth: '[1px]',
  color: 'text.muted',
  cursor: '[pointer]',
  display: 'flex',
  justifyContent: 'center',
  minHeight: 'tileMin',
  padding: '5',
  transitionDuration: 'fast',
  transitionProperty: '[color, border-color]',
  _hover: { borderColor: 'border.strong', color: 'text.primary' },
});

const cardName = css({ fontSize: 'lg', fontWeight: 'semibold' });
const cardMeta = css({ color: 'text.muted', fontSize: 'sm' });
const cardActiveMark = css({ color: 'text.primary', fontSize: 'sm' });

const rejection = css({
  borderColor: 'border.danger',
  borderWidth: '[1px]',
  color: 'text.danger',
  fontSize: 'sm',
  padding: '3',
});

interface AvatarRosterProps {
  readonly activeAvatarID: null | string;
  readonly avatars: ReadonlyArray<{
    readonly id: string;
    readonly name: string;

    // null until this device can work it out
    readonly level: number | null;
    readonly way: 'self-found' | 'trade';
  }>;
  readonly isAtCap: boolean;
  readonly isPending: boolean;
  readonly message: null | string;
  readonly onSelect: (avatarID: string) => void;
}

export function AvatarRoster(props: AvatarRosterProps) {
  return (
    <main className={screen}>
      <Heading level={1}>Choose your avatar</Heading>
      {props.message !== null && (
        <Text className={rejection} role="alert">
          {props.message}
        </Text>
      )}
      <div className={grid}>
        {props.avatars.map((avatar) => {
          const isActive = avatar.id === props.activeAvatarID;

          return (
            <button
              key={avatar.id}
              className={cx(card, isActive && activeCard)}
              disabled={props.isPending}
              type="button"
              onClick={() => {
                props.onSelect(avatar.id);
              }}
            >
              <span className={cardName}>{avatar.name}</span>
              <span className={cardMeta}>
                Level {avatar.level ?? '?'} · {avatar.way === 'self-found' ? 'Self-Found' : 'Trade'}
              </span>
              {isActive && <span className={cardActiveMark}>Active</span>}
            </button>
          );
        })}
        {!props.isAtCap && (
          <GameLink className={createSlot} to="/avatars/create">
            <Text>+ Create avatar</Text>
          </GameLink>
        )}
      </div>
    </main>
  );
}

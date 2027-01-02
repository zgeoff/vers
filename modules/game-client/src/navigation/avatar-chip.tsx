import { css } from '@vers/styled-system/css';
import { GameLink } from '../address/game-link';

const chip = css({
  alignItems: 'center',
  alignSelf: 'center',
  backgroundColor: 'bg.panel',
  borderColor: 'border.strong',
  borderRadius: 'full',
  borderWidth: '[1px]',
  color: 'text.primary',
  cursor: '[pointer]',
  display: 'flex',
  fontSize: 'lg',
  fontWeight: 'semibold',
  height: { base: '[3.25rem]', md: '[3.5rem]' },
  justifyContent: 'center',
  transitionDuration: 'fast',
  transitionProperty: '[color, border-color]',
  width: { base: '[3.25rem]', md: '[3.5rem]' },
  _hover: { borderColor: 'text.primary' },
});

interface AvatarChipProps {
  readonly avatarName: string | null;
}

export function AvatarChip(props: Readonly<AvatarChipProps>) {
  if (props.avatarName !== null) {
    return (
      <GameLink aria-label={`Switch avatar (${props.avatarName})`} className={chip} to="/avatars">
        {props.avatarName.slice(0, 1).toUpperCase()}
      </GameLink>
    );
  }

  return (
    <GameLink aria-label="Create avatar" className={chip} to="/avatars/create">
      +
    </GameLink>
  );
}

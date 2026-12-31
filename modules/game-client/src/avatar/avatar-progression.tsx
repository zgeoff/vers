import { Text } from '@vers/design-system';

interface AvatarProgressionProps {
  readonly isSettling: boolean;
  readonly level: number;
  readonly xp: number;
}

export function AvatarProgression(props: Readonly<AvatarProgressionProps>) {
  return (
    <>
      <Text data-testid="avatar-level">Level {props.level}</Text>
      <Text data-testid="avatar-xp">XP: {props.xp}</Text>
      {props.isSettling && <Text data-testid="avatar-progression-settling">Settling…</Text>}
    </>
  );
}

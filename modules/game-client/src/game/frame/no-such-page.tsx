import { Text } from '@vers/design-system';
import { GameLink } from '../../address/game-link';
import { ScreenLayout } from '../../layout';

// an address in the game with no screen of its own, such as one that was typed wrong
export function NoSuchPage() {
  return (
    <ScreenLayout title="This page doesn’t exist">
      <Text>Check the address, or go back to the map.</Text>
      <GameLink look="button" to="/explore">
        Open the map
      </GameLink>
    </ScreenLayout>
  );
}

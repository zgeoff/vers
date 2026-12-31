import { featuresShape } from '@vers/feature/tables';
import { APP_NUMBER, LOWEST_SENDING_APP } from '@vers/game-contract/constants';
import { gameShape } from '@vers/play/tables';
import { PLAY_FORMAT } from '@vers/rules/fixtures';

// Every number and migration that one wipe of the avatars has to raise or add.
export function collectWipeNumbers() {
  return {
    playFormat: PLAY_FORMAT,
    appNumber: APP_NUMBER,
    lowestSendingApp: LOWEST_SENDING_APP,
    game: findWipe(gameShape),
    features: findWipe(featuresShape),
  };
}

function findWipe(shape: typeof featuresShape | typeof gameShape) {
  return shape.migrations.findLast((migration) => migration.name.startsWith('wipe-'))?.name;
}

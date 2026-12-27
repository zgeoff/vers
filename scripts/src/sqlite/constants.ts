import { accountsShape } from '@vers/accounts-tables';
import { featuresShape } from '@vers/features-tables';
import { gameShape } from '@vers/game-tables';
import { saveShape } from '@vers/save-tables';

export const fileShapes = {
  game: gameShape,
  accounts: accountsShape,
  features: featuresShape,
  save: saveShape,
};

export const owners = {
  'game.db': ['play', 'ledger', 'reports'],
  'features.db': ['feature'],
  'accounts.db': ['accounts'],
  'save.db': ['device'],
};

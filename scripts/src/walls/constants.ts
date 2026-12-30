import { featuresShape } from '@vers/feature/tables';
import { saveShape } from '@vers/local-game/tables';
import { gameShape } from '@vers/play/tables';

export const fileShapes = [gameShape, featuresShape, saveShape];

export const owners = {
  'game.db': ['play', 'ledger', 'reports'],
  'features.db': ['feature'],
  'accounts.db': ['accounts'],
  'save.db': ['save'],
};

export const rowTypePaths: Readonly<Record<string, string>> = {
  feature: 'modules/feature/src/tables/feature.generated.ts',
  ledger: 'modules/ledger/src/tables/ledger.generated.ts',
  play: 'modules/play/src/tables/play.generated.ts',
  reports: 'modules/play/src/tables/reports.generated.ts',
  save: 'modules/local-game/src/tables/save.generated.ts',
};

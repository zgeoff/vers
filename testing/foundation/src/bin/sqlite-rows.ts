import { accountsShape } from '@vers/accounts/tables';
import { featuresShape } from '@vers/feature/tables';
import { saveShape } from '@vers/local-game/tables';
import { gameShape } from '@vers/play/tables';
import { runRowTypes } from '@vers/scripts/run-row-types';

process.exitCode = await runRowTypes(process.argv.slice(2), [
  gameShape,
  featuresShape,
  accountsShape,
  saveShape,
]);

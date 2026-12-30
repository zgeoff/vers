import { collectStoreCases } from '@vers/device/examples/store';

for (const storeCase of collectStoreCases()) {
  console.log(storeCase.name);
}

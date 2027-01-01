import { collectStoreCases } from '@vers/device/test-utils/collect-store-cases';

for (const storeCase of collectStoreCases()) {
  console.log(storeCase.name);
}

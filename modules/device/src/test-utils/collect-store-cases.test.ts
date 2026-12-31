import { expect, test } from 'bun:test';
import { createMemoryStorage } from '../store/create-memory-storage';
import { createPlayStore } from '../store/create-play-store';
import { collectStoreCases } from './collect-store-cases';
import { createFaultyStorage } from './create-faulty-storage';

test.each([...collectStoreCases()])('#createPlayStore $name', async (storeCase) => {
  const faulty = createFaultyStorage(createMemoryStorage());

  const open = (playFormat?: number) =>
    Promise.resolve(createPlayStore(faulty.storage, playFormat));

  await storeCase.run({ expect, open, reopen: open, failPut: faulty.failPut });
});

import { createMemoryStorage } from './store/create-memory-storage';
import { createPlayStore } from './store/create-play-store';

export function createMemoryPlayStore() {
  return createPlayStore(createMemoryStorage());
}

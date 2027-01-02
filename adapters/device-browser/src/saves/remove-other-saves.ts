import { deleteDB } from 'idb';

// Removes what a replaced save or a copy that was cut off left behind. Call it only while no other
// worker has a save open.
export async function removeOtherSaves(root: string, current: string): Promise<void> {
  const isOther = (name: string) =>
    name.startsWith(`${root}-`) && name !== `${root}-current` && !name.startsWith(current);

  const databases = await indexedDB.databases();

  for (const database of databases) {
    if (database.name !== undefined && isOther(database.name)) {
      await deleteDB(database.name);
    }
  }

  const storage = await navigator.storage.getDirectory();

  for await (const name of storage.keys()) {
    if (isOther(name)) {
      await storage.removeEntry(name, { recursive: true });
    }
  }
}

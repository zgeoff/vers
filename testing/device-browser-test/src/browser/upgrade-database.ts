// Opens the next version of a database, as a newer build does.
export function upgradeDatabase(name: string): Promise<null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 2);

    request.addEventListener('success', () => {
      request.result.close();

      resolve(null);
    });

    request.addEventListener('error', () => {
      reject(request.error ?? new Error('The upgrade failed'));
    });
  });
}

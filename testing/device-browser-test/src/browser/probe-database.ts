// Tells whether this page can open a database now, without the adapter.
export function probeDatabase(): Promise<boolean> {
  return new Promise((resolve) => {
    const request = indexedDB.open('probe');

    request.addEventListener('success', () => {
      request.result.close();

      resolve(true);
    });

    request.addEventListener('error', () => {
      resolve(false);
    });
  });
}

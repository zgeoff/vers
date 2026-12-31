// Reads again on each call. While one read runs, any number of calls ask for one more after it, so a
// device that says something on every link can't stop a read from ever ending.
export function createRefresh(readAgain: () => Promise<unknown>) {
  let isReading = false;
  let isStale = false;

  return async (): Promise<void> => {
    isStale = true;

    if (isReading) {
      return;
    }

    isReading = true;

    try {
      while (isStale) {
        isStale = false;

        await readAgain();
      }
    } finally {
      isReading = false;
    }
  };
}

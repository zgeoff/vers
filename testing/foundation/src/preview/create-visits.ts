export function createVisits<T extends { stop: () => Promise<void> }>(
  start: () => Promise<T>,
  now: () => number,
) {
  interface Entry {
    key: string;
    expires: number;

    ready: Promise<T>;
    value?: T;
    closing?: Promise<void>;
  }

  const visits = new Map<string, Entry>();

  const dispose = async (id: string, entry: Entry) => {
    let value: T;

    try {
      value = await entry.ready;
    } catch {
      visits.delete(id);

      return;
    }

    try {
      await value.stop();
    } catch {
      console.error('Preview cleanup failed');
    } finally {
      visits.delete(id);
    }
  };

  const release = (id: string, entry: Entry) => {
    entry.closing ??= dispose(id, entry);

    return entry.closing;
  };

  return {
    async open() {
      if (visits.size >= 4) {
        return null;
      }

      const id = crypto.randomUUID();

      const entry: Entry = {
        key: crypto.randomUUID(),
        expires: now() + 30_000,
        ready: start(),
      };

      visits.set(id, entry);

      try {
        entry.value = await entry.ready;

        if (entry.closing || now() >= entry.expires) {
          await release(id, entry);

          return null;
        }

        entry.expires = now() + 60_000;

        return { id, key: entry.key };
      } catch {
        await release(id, entry);

        return null;
      }
    },
    read(id: string, key: string | null | undefined) {
      const entry = visits.get(id);

      if (
        entry &&
        entry.key === key &&
        !entry.closing &&
        now() < entry.expires &&
        entry.value !== undefined
      ) {
        return entry.value;
      }

      return null;
    },
    renew(id: string, key: string) {
      const entry = visits.get(id);

      if (!entry?.value || entry.key !== key || entry.closing || now() >= entry.expires) {
        return false;
      }

      entry.expires = now() + 900_000;

      return true;
    },
    async release(id: string, key: string | null | undefined) {
      const entry = visits.get(id);

      if (entry && entry.key === key) {
        await release(id, entry);
      }
    },
    async sweep() {
      await Promise.all(
        [...visits]
          .filter(([, entry]) => now() >= entry.expires)
          .map(([id, entry]) => release(id, entry)),
      );
    },
    async close() {
      await Promise.all([...visits].map(([id, entry]) => release(id, entry)));
    },
  };
}

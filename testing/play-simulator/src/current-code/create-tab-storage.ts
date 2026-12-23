import type { Outbox } from '@vers/idle-client/headless';

type RunStorageCall = (name: string, run: () => Promise<unknown>) => Promise<unknown>;

// Every storage call of one tab, routed through a function that can refuse it or never answer it.
export function createTabStorage(outbox: Outbox, runCall: RunStorageCall): Outbox {
  return new Proxy(outbox, {
    get: (target, property) => {
      const method: unknown = Reflect.get(target, property);

      return isStorageMethod(method) ? makeStorageCall(runCall, String(property), method) : method;
    },
  });
}

type StorageMethod = (...args: ReadonlyArray<unknown>) => unknown;

function isStorageMethod(value: unknown): value is StorageMethod {
  return typeof value === 'function';
}

function makeStorageCall(runCall: RunStorageCall, name: string, method: StorageMethod) {
  return (...args: ReadonlyArray<unknown>): Promise<unknown> =>
    runCall(name, async () => {
      const result: unknown = await Reflect.apply(method, undefined, args);

      return result;
    });
}

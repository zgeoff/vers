import { implement, onError } from '@orpc/server';
import { RPCHandler } from '@orpc/server/message-port';
import type { LocalSave } from '@vers/device-contract';
import type { ProductEvent } from '@vers/product-events';
import { appContract } from './app-contract';
import type { AppState } from './app-contract';
import type { AppPort } from './types';

export interface AppParts {
  readonly settings: {
    readonly readAll: () => Readonly<Record<string, string>>;
    readonly write: (key: string, value: string | null) => void;
  };
  readonly watchState: (signal?: AbortSignal) => AsyncGenerator<AppState>;
  readonly probeSite: () => Promise<boolean>;
  readonly openSignIn: () => void;
  readonly openAccount: () => void;
  readonly endSession: (accountID: string) => Promise<boolean>;

  // null while an account's avatars play, which no file holds
  readonly findLocalSave: () => Promise<LocalSave<Blob>> | null;
  readonly writeDownload: (file: Blob) => Promise<void>;
  readonly installUpdate: () => Promise<boolean>;
  readonly wake: () => void;
  readonly sendEvent: (event: ProductEvent) => void;
  readonly recordFault: (fault: unknown) => void;
}

// Answers what one page asks of the app around the game, until its port closes.
export function serveApp(port: AppPort, parts: AppParts): void {
  const os = implement(appContract);

  // the system's browser would show its own error page in place of a site that gives no answer
  const openOnSite = async (open: () => void) => {
    const isReached = await parts.probeSite();

    if (isReached) {
      open();
    }

    return isReached;
  };

  const downloadSave = async () => {
    const save = await parts.findLocalSave();
    const answer = await save?.download();

    if (answer?.kind !== 'ready') {
      return false;
    }

    await parts.writeDownload(answer.file);

    return true;
  };

  const loadSave = async (file: Blob) => {
    const save = await parts.findLocalSave();

    return save ? save.load(file) : { kind: 'refused' as const, why: 'cannot-open' as const };
  };

  const router = os.router({
    readSettings: os.readSettings.handler(() => parts.settings.readAll()),
    writeSetting: os.writeSetting.handler((call) => {
      parts.settings.write(call.input.key, call.input.value);
    }),
    watch: os.watch.handler((call) => parts.watchState(call.signal)),
    signIn: os.signIn.handler(() => openOnSite(parts.openSignIn)),
    openAccount: os.openAccount.handler(() => openOnSite(parts.openAccount)),
    endSession: os.endSession.handler((call) => parts.endSession(call.input.accountID)),
    downloadSave: os.downloadSave.handler(downloadSave),
    loadSave: os.loadSave.handler((call) => loadSave(call.input)),
    installUpdate: os.installUpdate.handler(parts.installUpdate),
    wake: os.wake.handler(parts.wake),
    recordEvent: os.recordEvent.handler((call) => {
      parts.sendEvent(call.input);
    }),
    recordFault: os.recordFault.handler((call) => {
      const fault = new Error(call.input.message);

      if (call.input.stack !== null) {
        fault.stack = call.input.stack;
      }

      parts.recordFault(fault);
    }),
  });

  // the page hears only that the call failed
  new RPCHandler(router, { interceptors: [onError(parts.recordFault)] }).upgrade(port);
}

import type { DeviceLink } from '@vers/device-contract';

// a player who has played here can play on with no answer
const SAVED_LIMIT_MS = 3000;
const FIRST_LIMIT_MS = 15_000;

interface SignInParts {
  readonly device: Pick<DeviceLink, 'signIn' | 'watch'>;
  readonly session: {
    readonly read: () => Promise<{ readonly accountID: string } | null>;
    readonly write: (accountID: string) => Promise<void>;
  };

  // the account of the site's session, or null when no answer came in time
  readonly readAccount: (limitMs: number) => Promise<string | null>;
  readonly runLater: (task: () => Promise<void>) => void;
}

// Brings this device to the account that the site has signed in, before the game shows. With no
// answer, or when the site's session is over, the game opens as the account that played here last.
export async function prepareSignIn(parts: SignInParts): Promise<void> {
  const saved = await parts.session.read();

  const limitMs = saved ? SAVED_LIMIT_MS : FIRST_LIMIT_MS;

  const accountID = await parts.readAccount(limitMs);

  if (accountID === null) {
    return;
  }

  const isNew = accountID !== saved?.accountID;

  if (isNew) {
    await parts.session.write(accountID);
  }

  parts.runLater(async () => {
    const isOver = await readMustSignIn(parts.device);

    if (isNew || isOver) {
      await parts.device.signIn();
    }
  });
}

// A device that another tab keeps running can still hold the end of the last session.
async function readMustSignIn(device: SignInParts['device']): Promise<boolean> {
  const done = new AbortController();

  try {
    // every watch starts with the status, whichever avatar it names
    for await (const item of device.watch({ avatarID: '' }, done.signal)) {
      if (item.kind === 'status') {
        return item.status.mustSignIn;
      }
    }

    return false;
  } finally {
    done.abort();
  }
}

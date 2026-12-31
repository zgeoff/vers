import type { DeviceLink } from '@vers/device-contract';
import type { SiteAccount } from './types';

// a player who has played here can play on with no answer
const SAVED_LIMIT_MS = 3000;
const FIRST_LIMIT_MS = 15_000;

interface SignInParts {
  readonly device: Pick<DeviceLink, 'signIn' | 'watch'>;
  readonly session: {
    readonly read: () => Promise<{ readonly accountID: string } | null>;
    readonly write: (accountID: string | null) => Promise<void>;
  };
  readonly readAccount: (limitMs: number) => Promise<SiteAccount>;
  readonly runLater: (task: () => Promise<void>) => void;
}

// Brings this device to the account that the site has signed in, before the game shows. With no
// answer, the game opens as the account that is saved here. When nobody is signed in, it asks for a
// sign-in, and what was played stays saved for that account.
export async function prepareSignIn(parts: SignInParts): Promise<void> {
  const saved = await parts.session.read();

  const limitMs = saved ? SAVED_LIMIT_MS : FIRST_LIMIT_MS;

  const site = await parts.readAccount(limitMs);

  // another tab may have changed the account during that wait, on a newer answer
  const latest = await parts.session.read();

  if (site.kind === 'no-answer' || latest?.accountID !== saved?.accountID) {
    return;
  }

  if (site.kind === 'signed-out') {
    await parts.session.write(null);

    return;
  }

  const isNew = site.accountID !== saved?.accountID;

  if (isNew) {
    await parts.session.write(site.accountID);
  }

  parts.runLater(async () => {
    const mustSignIn = isNew ? true : await readMustSignIn(parts.device);

    if (mustSignIn) {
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

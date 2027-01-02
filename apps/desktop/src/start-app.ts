import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  createFolderSession,
  createFolderSettings,
  createSessionToken,
} from '@vers/device-desktop';
import { readPlayKind, writePlayKind } from '@vers/game-client/kinds';
import { createBackgroundWork } from '@zgeoff/std';
import type { Clock } from '@zgeoff/std';
import { createAppState } from './app-calls/create-app-state';
import { createWakes } from './app-calls/create-wakes';
import { probeSite } from './app-calls/probe-site';
import { serveApp } from './app-calls/serve-app';
import type { AppParts } from './app-calls/serve-app';
import type { SiteRoute } from './app-calls/types';
import { writeDownload } from './app-calls/write-download';
import { createSignIn } from './sign-in/create-sign-in';
import { createSiteSession } from './sign-in/create-site-session';
import { startAccountPlay } from './start-account-play';
import type { FolderDeviceParts } from './start-folder-device';
import { startOfflinePlay } from './start-offline-play';
import { startProgram } from './start-program';

interface DesktopParts extends SiteRoute, Pick<FolderDeviceParts, 'importRules' | 'openEngine'> {
  readonly clock: Clock;
  readonly random: (byteCount: number) => Uint8Array;

  // holds everything that the app keeps
  readonly folder: string;

  // the player's own, for a save that they take out
  readonly downloads: string;
  readonly keychain: Parameters<typeof createSessionToken>[0]['keychain'];
  readonly listen: Parameters<typeof createSignIn>[0]['listen'];

  // both hand over to the system: a page to its browser, and a file to its file manager
  readonly openPage: (address: string) => void;
  readonly showFile: (path: string) => void;
  readonly input: AsyncIterable<string>;
  readonly writeLine: (line: string) => void;
  readonly recordFault: (fault: unknown) => void;
}

// The whole program of the desktop app. One run plays one save, the account's or one offline save,
// and a page that wants another ends it. The window then starts the next run.
export async function startApp(parts: DesktopParts): Promise<void> {
  await mkdir(parts.folder, { recursive: true });

  const background = createBackgroundWork({ onError: parts.recordFault });
  const settings = createFolderSettings(parts.folder);
  const session = createFolderSession(parts.folder);
  const token = createSessionToken(parts);
  const site = createSiteSession({ site: parts.site, send: parts.send, token });
  const wakes = createWakes();
  const kind = readPlayKind(settings);
  const state = createAppState({ trouble: null, signInID: session.read()?.signInID ?? null });

  const shared = {
    clock: parts.clock,
    openEngine: parts.openEngine,
    importRules: parts.importRules,
    recordFault: parts.recordFault,
    wakes,
  };

  const running =
    kind === 'account'
      ? await startAccountPlay({
          ...shared,
          folder: join(parts.folder, 'account'),
          session,
          site: parts.site,
          send: parts.send,
          sendWithSession: site.send,
        })
      : await startOfflinePlay({
          ...shared,
          folder: join(parts.folder, 'offline'),
          writeTrouble: (trouble) => {
            state.write({ trouble });
          },
        });

  // a sign-in that the last run didn't finish goes on here
  background.run('sign in', running.takeSignIn);

  const signIn = createSignIn({
    site: parts.site,
    clock: parts.clock,
    random: parts.random,
    send: parts.send,
    listen: parts.listen,
    openPage: parts.openPage,
    onSession: async (signedIn) => {
      await token.write(signedIn.refreshToken);

      session.write(signedIn.accountID);

      // whoever signs in wants the account's avatars
      writePlayKind({ setItem: settings.write }, 'account');

      background.run('sign in', running.takeSignIn);

      // the page loads again, and asks for the kind that it now finds
      state.write({ signInID: session.read()?.signInID ?? null });
    },
  });

  const app: AppParts = {
    settings,
    watchState: state.watch,
    probeSite: () => probeSite(parts),
    openSignIn: signIn.start,
    openAccount: () => {
      parts.openPage(`${parts.site}/account`);
    },

    endSession: async (accountID) => {
      // another account has signed in since this page loaded
      if ((session.read()?.accountID ?? accountID) !== accountID) {
        return false;
      }

      const hasEnded = await site.end();

      if (hasEnded && session.read()?.accountID === accountID) {
        session.write(null);
        state.write({ signInID: null });
      }

      return hasEnded;
    },
    findLocalSave: () => running.save,
    writeDownload: async (file) => {
      const path = await writeDownload(parts.downloads, file, parts.clock.now());

      // the save is there, whether or not the system can show it
      background.run('show the save', () => {
        parts.showFile(path);

        return Promise.resolve();
      });
    },
    wake: wakes.wake,
    sendEvent: (event) => {
      background.run('send an event', () =>
        site.send(
          new Request(`${parts.site}/api/product-events`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(event),
          }),
        ),
      );
    },
    recordFault: parts.recordFault,
  };

  let hasServed = false;

  await startProgram({
    play: running.play,
    input: parts.input,
    writeLine: parts.writeLine,
    reportError: parts.recordFault,
    serveApp: (port) => {
      hasServed = true;

      serveApp(port, app);
    },

    // the first page of a run shows why it can't play, and the next one is the player's own try
    mustRestart: () => kind !== readPlayKind(settings) || (hasServed && running.isOver()),
  });

  signIn.stop();
}

import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { StatusButton, Text } from '@vers/design-system';
import { ignoreRejection } from '@zgeoff/std';
import { useState } from 'react';
import { createSignOutRequest } from '../../play/create-sign-out-request';
import { readSavedAccount } from '../../play/read-saved-account';
import { signOut } from './sign-out';

interface SignOutFormProps {
  readonly accountID: string;
  readonly action?: () => Promise<unknown>;
  readonly readGameAccount?: () => Promise<string | null>;
  readonly openGameSignOut?: (accountID: string) => void;
}

// Logs the player out of the site and the game. When the game has this account on this device, the
// game does both, because its device leaves first and may have play to ask about.
export function SignOutForm(props: Readonly<SignOutFormProps>) {
  const signOutFn = useServerFn(signOut);
  const action = props.action ?? signOutFn;
  const readGameAccount = props.readGameAccount ?? readSavedAccount;
  const openGameSignOut = props.openGameSignOut ?? openGame;
  const queryClient = useQueryClient();
  const [isPending, setIsPending] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  const handleClick = async (): Promise<void> => {
    setIsPending(true);
    setHasFailed(false);

    try {
      const gameAccountID = await readGameAccount();

      if (gameAccountID === props.accountID) {
        openGameSignOut(props.accountID);

        return;
      }

      await action();

      // the logout redirect is a client-side transition, so without this the signed-out user's
      // cached rows would outlive the session and read as a live session on the next screen
      queryClient.clear();
    } catch {
      setHasFailed(true);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <>
      <StatusButton
        disabled={isPending}
        onClick={() => {
          ignoreRejection(handleClick(), 'the handler shows a failed log out');
        }}
        status={pickButtonStatus(isPending, hasFailed)}
        type="button"
      >
        Log out
      </StatusButton>
      {hasFailed && (
        <Text role="alert">Log out didn’t finish. Check your connection and try again.</Text>
      )}
    </>
  );
}

function openGame(accountID: string) {
  createSignOutRequest(sessionStorage).write(accountID);

  location.assign('/play/settings');
}

function pickButtonStatus(isPending: boolean, hasFailed: boolean) {
  if (isPending) {
    return StatusButton.Status.Pending;
  }

  return hasFailed ? StatusButton.Status.Error : StatusButton.Status.Idle;
}

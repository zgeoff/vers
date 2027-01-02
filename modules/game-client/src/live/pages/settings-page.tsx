import { Button, Text } from '@vers/design-system';
import { useGameParts } from '../../device/use-game-parts';
import { SettingsScreen } from '../../settings';
import { LocalSavePanel } from '../session/local-save-panel';
import { ReadyOffline } from '../session/ready-offline';
import { SignOutForm } from '../session/sign-out-form';
import { useSitePage } from '../session/use-site-page';

export function SettingsPage() {
  const parts = useGameParts();
  const account = useSitePage(parts.openAccount);

  return (
    <SettingsScreen
      account={
        parts.play.kind === 'account' ? (
          <>
            <Text>Your email, password and two-factor sign-in are on the account page.</Text>
            <Button
              onClick={() => {
                account.open();
              }}
            >
              Open your account
            </Button>
            {account.failure !== null && <Text role="alert">{account.failure}</Text>}
            <SignOutForm />
          </>
        ) : null
      }
      offline={<ReadyOffline />}
      save={parts.play.localSave && <LocalSavePanel save={parts.play.localSave} />}
    />
  );
}

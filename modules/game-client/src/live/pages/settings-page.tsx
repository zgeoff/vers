import { Button, Text } from '@vers/design-system';
import { useGameParts } from '../../device/use-game-parts';
import { SettingsScreen } from '../../settings';
import { ReadyOffline } from '../session/ready-offline';
import { SignOutForm } from '../session/sign-out-form';

export function SettingsPage() {
  const openAccount = useGameParts().openAccount;

  return (
    <SettingsScreen
      account={
        <>
          <Text>Your email, password and two-factor sign-in are on the account page.</Text>
          <Button onClick={openAccount}>Open your account</Button>
          <SignOutForm />
        </>
      }
      offline={<ReadyOffline />}
    />
  );
}

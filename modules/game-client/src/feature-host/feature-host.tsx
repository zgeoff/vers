import { Spinner } from '@vers/design-system';
import type { ShownAvatar } from '@vers/device-contract';
import { ignoreRejection } from '@zgeoff/std';
import type { ReactNode } from 'react';
import { useSavedAvatar } from '../device/reads/use-saved-avatar';
import { usePlayStore } from '../device/state/use-play-store';
import { useGameParts } from '../device/use-game-parts';
import { ScreenProvider } from './use-feature';

interface FeatureHostProps {
  readonly children: ReactNode;
}

// gives a feature's page the avatar that is open, and its way to the features service
export function FeatureHost(props: Readonly<FeatureHostProps>) {
  const avatar = useSavedAvatar().data;

  return avatar ? (
    <OpenHost avatar={avatar} key={avatar.identity.avatarID}>
      {props.children}
    </OpenHost>
  ) : (
    <Spinner />
  );
}

interface OpenHostProps extends FeatureHostProps {
  readonly avatar: ShownAvatar;
}

function OpenHost(props: Readonly<OpenHostProps>) {
  const device = useGameParts().device;
  const isOffline = usePlayStore((state) => state.status?.isOffline === true);
  const accountID = props.avatar.identity.accountID;

  return (
    <ScreenProvider
      value={{
        hostID: accountID,
        avatarID: props.avatar.identity.avatarID,
        connected: !isOffline,
        call: async (request) => {
          const answer = await device.server.callFeature({ accountID, input: request });

          // the lines above each screen say when to sign in or to update
          return answer.kind === 'answered' ? answer.value : { kind: 'unknown' };
        },
        askForNews: () => {
          ignoreRejection(device.askForNews(), 'the device asks again by itself');
        },
        payWithYes: () => Promise.resolve({ kind: 'cancelled' }),
      }}
    >
      {props.children}
    </ScreenProvider>
  );
}

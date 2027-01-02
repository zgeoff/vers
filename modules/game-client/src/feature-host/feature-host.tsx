import { useQueryClient } from '@tanstack/react-query';
import { Spinner } from '@vers/design-system';
import type { DeviceOutputs, ShownAvatar } from '@vers/device-contract';
import { ignoreRejection } from '@zgeoff/std';
import type { ReactNode } from 'react';
import { SERVER_KEY } from '../device/constants';
import { useContent } from '../device/reads/use-content';
import { useSavedAvatar } from '../device/reads/use-saved-avatar';
import { usePlayStore } from '../device/state/use-play-store';
import { useGameParts } from '../device/use-game-parts';
import { useGoods } from '../live/items/use-goods';
import { AskDialog } from './ask/ask-dialog';
import { submitWithQuestion } from './ask/submit-with-question';
import { useQuestion } from './ask/use-question';
import { ScreenContext } from './use-feature';

interface FeatureHostProps {
  readonly children: ReactNode;

  // the feature's name in the generated list, and what its page is called
  readonly feature: { readonly name: string; readonly title: string };
}

// Gives a feature's page the avatar that is open, its way to the features service, and the question
// that the game asks for it.
export function FeatureHost(props: Readonly<FeatureHostProps>) {
  const avatar = useSavedAvatar().data;
  const content = useContent().data;

  return avatar && content ? (
    <OpenHost
      avatar={avatar}
      content={content}
      feature={props.feature}
      key={avatar.identity.avatarID}
    >
      {props.children}
    </OpenHost>
  ) : (
    <Spinner />
  );
}

interface OpenHostProps extends FeatureHostProps {
  readonly avatar: ShownAvatar;
  readonly content: NonNullable<DeviceOutputs['readContent']>;
}

function OpenHost(props: Readonly<OpenHostProps>) {
  const parts = useGameParts();
  const device = parts.device;
  const queryClient = useQueryClient();
  const isOffline = usePlayStore((state) => state.status?.isOffline === true);
  const identity = props.avatar.identity;
  const accountID = identity.accountID;
  const goods = useGoods(props.avatar)?.goods;
  const asking = useQuestion();

  return (
    <ScreenContext
      value={{
        avatarID: identity.avatarID,
        connected: !isOffline,
        call: async (request) => {
          const answer = await device.server.callFeature({ accountID, input: request });

          // the lines above each screen say when to sign in or to update
          return answer.kind === 'answered' ? answer.value : { kind: 'unknown' };
        },
        askForNews: () => {
          ignoreRejection(device.askForNews(), 'the device asks again by itself');

          ignoreRejection(
            queryClient.invalidateQueries({
              queryKey: [SERVER_KEY, 'readGoods', identity.avatarID],
            }),
            'the query reports its own failure',
          );
        },
        payWithYes: (call) =>
          submitWithQuestion({ clock: parts.clock, askPlayer: asking.askPlayer }, call),
      }}
    >
      {props.children}
      {asking.question && (
        <AskDialog
          avatar={identity}
          feature={props.feature}
          key={asking.question.ask.key}
          owned={goods?.gear ?? null}
          question={asking.question}
          words={props.content}
        />
      )}
    </ScreenContext>
  );
}

import { match } from 'ts-pattern';
import { useSavedCopy } from '../../device/reads/use-saved-copy';
import type { PlayTrouble } from '../../device/types';
import { useGameParts } from '../../device/use-game-parts';
import { CentredMessage } from '../../game/frame/centred-message';
import { OtherPlay } from './other-play';
import { UpdateLine } from './update-line';
import { useUpdate } from './use-update';

interface PlayTroublePageProps {
  readonly trouble: PlayTrouble;
}

// in place of the whole game, while no avatar of this kind can play on the page
export function PlayTroublePage(props: Readonly<PlayTroublePageProps>) {
  const retry = useGameParts().play.trouble.retry;

  // only a newer version opens this save, so the update is that page's one action
  if (props.trouble === 'newer') {
    return <NewerSavePage />;
  }

  const words = formatTrouble(props.trouble);

  return (
    <CentredMessage action="Reload" onAct={retry} text={words.text} title={words.title}>
      <UpdateLine />
      <OtherPlay />
    </CentredMessage>
  );
}

function NewerSavePage() {
  const update = useUpdate();
  const next = useSavedCopy().hasUpdate ? 'Update to play on.' : 'Connect, then update.';

  return (
    <CentredMessage
      action={update.action}
      failure={update.failure}
      isBusy={update.isOpening}
      onAct={() => {
        update.open();
      }}
      text={update.progress ?? `A newer version of the game saved it. It stays saved. ${next}`}
      title="Your game needs a newer version"
    >
      <OtherPlay />
    </CentredMessage>
  );
}

function formatTrouble(trouble: Exclude<PlayTrouble, 'newer'>) {
  return match(trouble)
    .with('other-tab', () => ({
      title: 'Your game is open in another tab',
      text: 'Play there, or close that tab. The game then opens here by itself.',
    }))
    .with('silent', () => ({
      title: 'Your game stopped answering',
      text: 'Everything it finished is saved. Reload to go on.',
    }))
    .with('failed', () => ({
      title: 'Your game didn’t start',
      text: 'This device couldn’t open your game. If its storage is full, free some up. Then reload to try again.',
    }))
    .exhaustive();
}

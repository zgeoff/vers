import { match } from 'ts-pattern';
import type { PlayTrouble } from '../../device/types';
import { useGameParts } from '../../device/use-game-parts';
import { CentredMessage } from '../../game/frame/centred-message';
import { OtherPlay } from './other-play';

interface PlayTroublePageProps {
  readonly trouble: PlayTrouble;
}

// in place of the whole game, while no avatar of this kind can play on the page
export function PlayTroublePage(props: Readonly<PlayTroublePageProps>) {
  const retry = useGameParts().play.trouble.retry;
  const words = formatTrouble(props.trouble);

  return (
    <CentredMessage action="Reload" onAct={retry} text={words.text} title={words.title}>
      <OtherPlay />
    </CentredMessage>
  );
}

function formatTrouble(trouble: PlayTrouble) {
  return match(trouble)
    .with('other-tab', () => ({
      title: 'Your offline game is open in another tab',
      text: 'Play there, or close that tab. The game then opens here by itself.',
    }))
    .with('newer', () => ({
      title: 'Your offline game needs a newer version',
      text: 'A newer version of the game saved it. It stays saved. Connect, then reload to update.',
    }))
    .with('silent', () => ({
      title: 'Your offline game stopped answering',
      text: 'Everything it finished is saved. Reload to go on.',
    }))
    .with('failed', () => ({
      title: 'Your offline game didn’t start',
      text: 'What you played before is still saved. Reload to try again.',
    }))
    .exhaustive();
}

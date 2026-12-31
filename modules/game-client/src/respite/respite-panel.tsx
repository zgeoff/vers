import { Heading, Text } from '@vers/design-system';
import { match } from 'ts-pattern';
import { GameLink } from '../address/game-link';
import { ScreenPanel } from '../layout/screen-panel';

interface RespitePanelProps {
  readonly state:
    | { readonly kind: 'loading' }
    | { readonly kind: 'failed'; readonly message: string }
    | { readonly kind: 'no-avatars' }
    | { readonly kind: 'none-chosen' }
    | { readonly kind: 'ready' };
}

export function RespitePanel(props: RespitePanelProps) {
  return match(props.state)
    .with({ kind: 'loading' }, () => (
      <Text data-testid="respite-loading">Loading your avatar…</Text>
    ))
    .with({ kind: 'failed' }, (failed) => <Text data-testid="respite-error">{failed.message}</Text>)
    .with({ kind: 'no-avatars' }, () => (
      <>
        <Heading level={1}>Destiny Awaits a Vessel</Heading>
        <Text>What is an Arbiter without a champion?</Text>
        <Text>Call forth your Avatar and guide their path across the World.</Text>
        <GameLink to="/avatars/create">Awaken your Avatar</GameLink>
      </>
    ))
    .with({ kind: 'none-chosen' }, () => (
      <>
        <Heading level={1}>Destiny Awaits a Vessel</Heading>
        <Text>Your champions await your word.</Text>
        <GameLink to="/avatars">Choose your Avatar</GameLink>
      </>
    ))
    .with({ kind: 'ready' }, () => (
      <>
        <Heading level={1}>Respite</Heading>
        <Text>Your refuge between expeditions.</Text>
        <ScreenPanel label="Town services — market · stash · sanctum" />
      </>
    ))
    .exhaustive();
}

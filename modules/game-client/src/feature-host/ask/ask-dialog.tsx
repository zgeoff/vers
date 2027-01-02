import { useMutation } from '@tanstack/react-query';
import { Button, Dialog, Heading, Spinner, Text } from '@vers/design-system';
import type { DeviceOutputs } from '@vers/device-contract';
import type { Ask, Consent } from '@vers/ledger-contract';
import { css } from '@vers/styled-system/css';
import { match } from 'ts-pattern';
import { useGameParts } from '../../device/use-game-parts';
import { ItemEntry } from '../../items';
import type { ItemWords } from '../../items';
import type { ContentWords, OwnedRow } from '../../live/items/types';
import { collectUnnamed } from './collect-unnamed';
import { describeAsk } from './describe-ask';
import { useNames } from './use-names';

export interface Question {
  readonly ask: Ask;

  // null when the player doesn't agree
  readonly settle: (yes: Consent | null) => void;
}

interface AskDialogProps {
  readonly avatar: {
    readonly accountID: string;
    readonly avatarID: string;
    readonly name: string;
  };
  readonly feature: { readonly name: string; readonly title: string };

  // null until the game has listed what the avatar owns
  readonly owned: ReadonlyArray<OwnedRow> | null;
  readonly question: Question;
  readonly words: ContentWords;
}

// it scrolls in a low window, where the buttons stay in view
const moves = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '4',
  maxHeight: '[50vh]',
  outline: 'none',
  overflowY: 'auto',
});

// The one place that asks for a player's yes. It says what leaves the avatar and what comes, and
// signs those moves.
export function AskDialog(props: Readonly<AskDialogProps>) {
  const device = useGameParts().device;
  const avatar = props.avatar;
  const question = props.question;
  const asked = { moves: question.ask.moves, avatarID: avatar.avatarID };

  const names = useNames(
    avatar.accountID,
    props.owned && collectUnnamed({ ...asked, owned: props.owned }),
  );

  const described =
    props.owned &&
    names.named &&
    describeAsk({
      ...asked,
      feature: props.feature.name,
      owned: props.owned,
      named: names.named,
      words: props.words,
    });

  const sign = useMutation({
    networkMode: 'always',

    // null once the yes is signed
    mutationFn: async (): Promise<string | null> => {
      const answer = await device.server.signYes({
        accountID: avatar.accountID,
        input: { by: avatar.avatarID, feature: props.feature.name, ...question.ask },
      });

      if (answer.kind === 'answered') {
        question.settle(answer.value);

        return null;
      }

      return formatFailure(answer);
    },
  });

  const failure = sign.isError ? 'Something went wrong. Try again.' : (sign.data ?? null);

  return (
    <Dialog
      closeLabel="Cancel"
      onOpenChange={(open) => {
        // a signature that is on its way can't be taken back
        if (!open && !sign.isPending) {
          question.settle(null);
        }
      }}
      open
      title={`${props.feature.title}: do you agree?`}
    >
      {/* it takes the focus, so a key that is still down from the page can't agree */}
      <div className={moves} data-autofocus tabIndex={-1}>
        {described ? (
          <>
            <Goods goods={described.leaves} title={`Leaves ${avatar.name}`} />
            <Goods goods={described.comes} title={`${avatar.name} gets`} />
            {described.others.map((line) => (
              <Text key={line}>{line}</Text>
            ))}
          </>
        ) : (
          <>
            {names.hasFailed && (
              <Text role="alert">
                The game can&apos;t say yet what you would agree to. It is asked again in a moment.
              </Text>
            )}
            <Spinner />
          </>
        )}
      </div>
      {failure !== null && <Text role="alert">{failure}</Text>}
      <Button
        disabled={sign.isPending || !described}
        onClick={() => {
          sign.mutate();
        }}
        type="button"
      >
        Agree
      </Button>
    </Dialog>
  );
}

type SignAnswer = DeviceOutputs['server']['signYes'];

function formatFailure(answer: Exclude<SignAnswer, { kind: 'answered' }>): string {
  return match(answer.kind)
    .with('no-answer', () => 'This needs a connection. Nothing has moved. Try again once online.')
    .with('session-expired', () => 'Sign in again to agree. Nothing has moved.')
    .with(
      'app-outdated',
      () => 'This game is too old. Nothing has moved. Update the game, then try again.',
    )
    .with('not-found', () => 'This avatar was deleted. Nothing has moved.')
    .exhaustive();
}

interface GoodsProps {
  readonly goods: ReadonlyArray<ItemWords>;
  readonly title: string;
}

const section = css({ display: 'flex', flexDirection: 'column', gap: '2' });

function Goods(props: Readonly<GoodsProps>) {
  return props.goods.length === 0 ? null : (
    <section aria-label={props.title} className={section}>
      <Heading level={5}>{props.title}</Heading>
      {props.goods.map((thing) => (
        <ItemEntry item={thing} key={thing.id} />
      ))}
    </section>
  );
}

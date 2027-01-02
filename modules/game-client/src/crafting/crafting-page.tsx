import { useMutation, useQueryClient } from '@tanstack/react-query';
import { contract } from '@vers/crafting-contract';
import { Button, Spinner, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { P, match } from 'ts-pattern';
import { useContent } from '../device/reads/use-content';
import { useSavedAvatar } from '../device/reads/use-saved-avatar';
import { useFeature, useScreen } from '../feature-host/use-feature';
import { formatCraft } from './format-craft';
import { formatPrice } from './format-price';
import { OfferList } from './offer-list';
import type { CraftChoice } from './types';

interface CraftTry {
  readonly choice: CraftChoice;

  // why the game would refuse it, or null
  readonly refusal: string | null;

  // what the earlier tries left unanswered
  readonly unanswered: CraftChoice | null;
}

interface CraftResult {
  readonly message: string;

  // the last craft that the player agreed to and got no answer for, or null
  readonly unanswered: CraftChoice | null;

  // the item that this craft made, or null
  readonly madeID: string | null;
}

const status = css({
  alignItems: 'center',
  backgroundColor: 'bg.panel',
  display: 'flex',
  gap: '4',
  padding: '2',
  position: 'sticky',
  top: '0',
  zIndex: '[1]',
});

export function CraftingPage() {
  const screen = useScreen();
  const crafting = useFeature('crafting', contract);
  const avatar = useSavedAvatar().data;
  const content = useContent().data;
  const queries = useQueryClient();
  const readAgain = () => queries.invalidateQueries({ queryKey: ['crafting', 'listOffers'] });

  // it outlives the list, which goes with the connection
  const craft = useMutation({
    networkMode: 'always',
    throwOnError: true,
    mutationFn: async (attempt: CraftTry): Promise<CraftResult> => {
      const item = attempt.choice.item;
      const recipe = attempt.choice.recipe;
      const isCheck = attempt.unanswered?.item.id === item.id;

      if (!isCheck && attempt.refusal !== null) {
        // the price may have gone down since the page read it
        await readAgain();

        return { message: attempt.refusal, unanswered: attempt.unanswered, madeID: null };
      }

      let hasAgreed = isCheck;

      const answer = await screen.payWithYes(async (yes) => {
        hasAgreed ||= yes !== null;

        const reply = await crafting.craft({ itemID: item.id, craft: recipe.craft, yes });

        if (reply.kind !== 'needs-yes') {
          return reply;
        }

        const [, asked] = reply.ask.moves;

        // the question would name what this page never showed, such as another tab's recipe
        return asked.revision === attempt.choice.revision && asked.craft === recipe.craft
          ? reply
          : { kind: 'recipe-changed' as const };
      });

      if (answer.kind === 'recipe-changed' || answer.kind === 'does-not-fit') {
        await readAgain();
      }

      // another tab may have crafted this item first, for another price
      const price = answer.kind === 'done' ? collectPaid(answer.moved) : recipe.price;

      const message = formatCraft({
        answer,
        recipe: recipe.title,
        name: item.name,
        price: formatPrice(price, content?.titles ?? []),
        hasAgreed,
      });

      if (answer.kind === 'unknown' && hasAgreed) {
        return { message, unanswered: attempt.choice, madeID: null };
      }

      return {
        message,
        unanswered: isCheck ? null : attempt.unanswered,
        madeID: answer.kind === 'done' ? pickMadeID(answer.moved) : null,
      };
    },
  });

  const unanswered = craft.data?.unanswered ?? null;

  const message = craft.isPending
    ? `Working on ${craft.variables.choice.item.name}…`
    : craft.data?.message;

  const start = (choice: CraftChoice, refusal: string | null) => {
    // the button stays enabled, so it has the focus again once the question closes
    if (!craft.isPending) {
      craft.mutate({ choice, refusal, unanswered });
    }
  };

  return (
    <>
      {message !== undefined && (
        <div className={status}>
          <output>{message}</output>
          {unanswered && screen.connected && (
            <Button
              onClick={() => {
                start(unanswered, null);
              }}
              type="button"
            >
              {`Check ${unanswered.item.name}`}
            </Button>
          )}
        </div>
      )}
      {match({ isConnected: screen.connected, avatar, content })
        .with({ isConnected: false }, () => (
          <Text>Crafting needs a connection. It opens again once you are online.</Text>
        ))
        .with({ avatar: P.nonNullable, content: P.nonNullable }, (open) => (
          <OfferList
            avatar={open.avatar}
            content={open.content}
            crafting={crafting}
            madeID={craft.data?.madeID ?? null}
            onCraft={start}
          />
        ))
        .otherwise(() => (
          <Spinner />
        ))}
    </>
  );
}

type CraftReply = Awaited<ReturnType<ReturnType<typeof useFeature<typeof contract>>['craft']>>;

type Moved = Extract<CraftReply, { kind: 'done' }>['moved'];

function collectPaid(moved: Moved) {
  return moved.flatMap((part) => (part.kind === 'count' ? [part.count] : []));
}

function pickMadeID(moved: Moved): string | null {
  const made = moved.find((part) => part.kind === 'item' && part.from === null);

  return made?.kind === 'item' ? made.itemID : null;
}

import { useQuery } from '@tanstack/react-query';
import { Button, Text } from '@vers/design-system';
import type { Consent } from '@vers/ledger-contract';
import { contract } from '@vers/shop-contract';
import { ignoreRejection } from '@zgeoff/std';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { P, isMatching } from 'ts-pattern';
import { z } from 'zod';
import { useFeature, useScreen } from '../feature-host/use-feature';
import { describeInUse } from './describe-in-use';
import { ShopView } from './shop-view';

export function ShopPage() {
  const host = useScreen();
  const slot = host.slot('shop');
  const [attempt, setAttempt] = useState(0);

  if (!host.connected) {
    return <ShopView connected={false} />;
  }

  const handleCheck = () => {
    setAttempt(attempt + 1);
  };

  return <OpenShop slot={slot} key={attempt} handleCheck={handleCheck} />;
}

const pendingSale = z.strictObject({
  offer: z.strictObject({
    itemID: z.string().min(1),
    base: z.string().min(1),
    price: z.int().positive(),
  }),
  terms: z.string().optional(),
  submitted: z.boolean().optional(),
});

type Pending = z.infer<typeof pendingSale>;

interface ShopProps {
  slot: ReturnType<ReturnType<typeof useScreen>['slot']>;
  handleCheck: () => void;
}

function OpenShop(props: ShopProps) {
  const host = useScreen();
  const shop = useFeature('shop', contract);
  const instance = useId();
  const scope = JSON.stringify([host.hostID, host.avatarID]);
  const slot = props.slot;
  const occupied = () => Boolean(slot.owner);
  const owner = useMemo(() => Symbol('sale'), []);

  useLayoutEffect(
    () => () => {
      slot.release(owner);
    },
    [slot, owner],
  );

  const revised = useRef(false);
  const [message, setMessage] = useState('');
  const [waiting, setWaiting] = useState(false);
  const original = useMemo(() => slot.value, [slot]);
  const [saved, setSaved] = useState(() => readPending(original, host.avatarID));

  const recovery = useQuery({
    queryKey: ['shop', scope, instance, 'receipt'],
    enabled: Boolean(saved),
    staleTime: Infinity,
    throwOnError: true,
    retry: false,
    queryFn: async (context) => {
      if (!saved) {
        throw new Error('Missing sale');
      }

      if (occupied() || slot.value !== original) {
        return { kind: 'unknown' } as const;
      }

      const signal = context.signal;

      const result = await shop.sell({ itemID: saved.offer.itemID, yes: null });

      signal.throwIfAborted();

      if (occupied() || slot.value !== original) {
        return { kind: 'unknown' } as const;
      }

      if (result.kind === 'needs-yes' && !writeQuote(saved, result.ask, host.avatarID)) {
        return { kind: 'unknown' } as const;
      }

      if (result.kind !== 'unknown' && result.kind !== 'needs-yes') {
        slot.write(undefined);
      }

      return result;
    },
  });

  const result = recovery.data;
  const renew = saved !== undefined && result?.kind === 'needs-yes';

  const query = useQuery({
    enabled: !waiting && (!saved || (Boolean(result) && !renew && result?.kind !== 'unknown')),
    queryKey: ['shop', scope, instance],
    throwOnError: true,
    retry: false,
    queryFn: async (context) => {
      const items = [];
      let afterID: string | null = null;

      do {
        context.signal.throwIfAborted();

        const page = await shop.listOffers({ afterID });

        if ('kind' in page) {
          return null;
        }

        items.push(...page.offers);

        afterID = page.nextID;
      } while (afterID !== null);

      return items;
    },
  });

  if (waiting || result?.kind === 'unknown') {
    return (
      <section aria-label="Shop">
        <output>Sale pending. The result is still unknown.</output>
        <Button type="button" onClick={props.handleCheck}>
          Check sale
        </Button>
      </section>
    );
  }

  if (saved && !result) {
    return <Text>Checking sale…</Text>;
  }

  const offers = saved && renew ? [saved.offer] : query.data;
  const receipt = message || (result && saved ? describeSale(result) : '');

  if (!offers) {
    if (receipt) {
      return <output>{receipt}</output>;
    }

    return <Text>{offers === null ? 'Offers unavailable.' : 'Loading offers…'}</Text>;
  }

  return (
    <>
      <ShopView<Consent>
        connected
        avatarID={host.avatarID}
        offers={offers}
        sell={async (input) => {
          const offer = offers.find((row) => row.itemID === input.itemID);

          if (!offer) {
            throw new Error('Missing offer');
          }

          if (slot.owner !== owner) {
            return { kind: 'unknown' };
          }

          const sale: Pending =
            renew && input.yes === null
              ? { ...saved }
              : (readPending(slot.value, host.avatarID) ?? { offer });

          if (sale.offer.itemID !== input.itemID) {
            return { kind: 'unknown' };
          }

          if (input.yes !== null) {
            if (sale.terms === undefined || sale.terms === '') {
              return { kind: 'unknown' };
            }

            sale.submitted = true;
          }

          slot.write(sale);

          const answer = await shop.sell(input);

          if (slot.owner !== owner || slot.value !== sale) {
            return { kind: 'unknown' };
          }

          if (answer.kind === 'needs-yes') {
            if (input.yes !== null) {
              sale.submitted = false;

              return writeQuote(sale, answer.ask, host.avatarID) ? answer : { kind: 'unknown' };
            }

            const previousTerms = sale.terms;

            if (!writeQuote(sale, answer.ask, host.avatarID)) {
              return { kind: 'unknown' };
            }

            if (
              sale.offer.price !== offer.price ||
              (previousTerms !== undefined && previousTerms !== sale.terms)
            ) {
              revised.current = true;

              return { kind: 'unknown' };
            }

            sale.submitted = false;
          }

          return answer;
        }}
        receipt={receipt}
        payWithYes={async (feature, call) => {
          const expected = renew ? original : undefined;

          if (!slot.claim(owner, expected)) {
            return { kind: 'unknown' as const };
          }

          try {
            return await host.payWithYes(feature, call);
          } catch (error) {
            slot.release(owner);
            throw error;
          }
        }}
        refresh={(kind, status) => {
          if (slot.owner !== owner) {
            setWaiting(true);

            return;
          }

          slot.release(owner);

          if (revised.current) {
            props.handleCheck();

            return;
          }

          if (
            kind === 'unknown' ||
            (kind === 'cancelled' && readPending(slot.value, host.avatarID)?.submitted === true)
          ) {
            setWaiting(true);

            return;
          }

          setMessage(status);

          if (renew && kind === 'cancelled') {
            slot.write(original);

            return;
          }

          slot.write(undefined);

          setSaved(undefined);

          if (!renew) {
            ignoreRejection(query.refetch(), 'The offers query reports errors to the boundary.');
          }
        }}
        describe={describeSale}
      />
      {renew && message && (
        <Button type="button" onClick={props.handleCheck}>
          Check sale
        </Button>
      )}
    </>
  );
}

function readPending(value: unknown, avatarID: string): Pending | undefined {
  if (value === undefined) {
    return undefined;
  }

  const sale = pendingSale.parse(value);

  if (sale.terms !== undefined) {
    const schema = contract.sell['~orpc'].outputSchemas?.[0];

    if (!(schema instanceof z.ZodType)) {
      throw new TypeError('Missing sale schema');
    }

    const ask: unknown = JSON.parse(sale.terms);
    const quote: unknown = schema.parse({ kind: 'needs-yes', ask });

    if (
      !isMatching(
        {
          kind: 'needs-yes',
          ask: {
            key: sale.offer.itemID,
            moves: [
              { from: { avatarID }, goods: { items: [sale.offer.itemID] } },
              { to: { avatarID }, goods: { counts: [{ amount: sale.offer.price }] } },
            ],
          },
        },
        quote,
      )
    ) {
      throw new Error('Invalid retained quote');
    }
  } else if (sale.submitted === true) {
    throw new Error('Missing submitted terms');
  }

  return sale;
}

interface Quote {
  key: string;
  moves: readonly [
    { from: { avatarID: string }; goods: { items: readonly [string] } },
    { to: { avatarID: string }; goods: { counts: readonly [{ amount: number }] } },
  ];
}

function writeQuote(sale: Pending, ask: Quote, avatarID: string) {
  const terms = JSON.stringify(ask);

  if (
    ask.key !== sale.offer.itemID ||
    ask.moves[0].goods.items[0] !== ask.key ||
    ask.moves[0].from.avatarID !== avatarID ||
    ask.moves[1].to.avatarID !== avatarID
  ) {
    return false;
  }

  sale.offer = { ...sale.offer, price: ask.moves[1].goods.counts[0].amount };
  sale.terms = terms;

  return true;
}

function describeSale(
  answer:
    | { kind: 'done'; moved: ReadonlyArray<unknown> }
    | { kind: 'refused'; why: string }
    | { kind: 'in-use'; untilMs: number | null }
    | { kind: 'not-wanted' | 'needs-yes' | 'unknown' },
) {
  if (answer.kind === 'done') {
    const payment = answer.moved.find(
      isMatching({ kind: 'count', count: { name: 'gold', amount: P.number } }),
    );

    return payment ? `Item sold for ${payment.count.amount} gold.` : 'Item sold.';
  }

  if (answer.kind === 'refused') {
    return answer.why === 'over-daily-limit'
      ? 'The shop buys again after midnight UTC.'
      : `Sale refused (${answer.why}).`;
  }

  if (answer.kind === 'in-use') {
    return describeInUse(answer.untilMs);
  }

  return answer.kind === 'not-wanted' ? 'The shop does not buy this item.' : '';
}

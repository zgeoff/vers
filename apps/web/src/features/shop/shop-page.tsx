import { useQuery } from '@tanstack/react-query';
import { Button, Text } from '@vers/design-system';
import type { Consent } from '@vers/ledger-contract';
import { contract } from '@vers/shop/contract';
import { ignoreRejection } from '@zgeoff/std';
import { useId, useRef, useState } from 'react';
import { P, isMatching } from 'ts-pattern';
import { useFeature, useScreen } from '../../shared/use-feature';
import { ShopView } from './shop-view';

export function ShopPage() {
  const host = useScreen();
  const [attempt, setAttempt] = useState(0);

  if (!host.connected) {
    return <ShopView connected={false} />;
  }

  const handleCheck = () => {
    setAttempt(attempt + 1);
  };

  return <OpenShop key={attempt} handleCheck={handleCheck} />;
}

interface Offer {
  itemID: string;
  base: string;
  price: number;
}

interface Pending {
  offer: Offer;
  terms?: string;
  submitted?: boolean;
}

const pending = new Map<string, Pending>();

interface ShopProps {
  handleCheck: () => void;
}

function OpenShop(props: ShopProps) {
  const host = useScreen();
  const shop = useFeature('shop', contract);
  const instance = useId();
  const scope = JSON.stringify([host.hostID, host.avatarID]);
  const revised = useRef(false);
  const [message, setMessage] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [saved, setSaved] = useState(() => pending.get(scope));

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

      const signal = context.signal;

      const result = await shop.sell({ itemID: saved.offer.itemID, yes: null });

      signal.throwIfAborted();

      if (result.kind === 'needs-yes' && !writeQuote(saved, result.ask, host.avatarID)) {
        return { kind: 'unknown' } as const;
      }

      if (
        result.kind !== 'unknown' &&
        result.kind !== 'needs-yes' &&
        pending.get(scope) === saved
      ) {
        pending.delete(scope);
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
    <ShopView<Consent>
      connected
      avatarID={host.avatarID}
      offers={offers}
      sell={async (input) => {
        const offer = offers.find((row) => row.itemID === input.itemID);

        if (!offer) {
          throw new Error('Missing offer');
        }

        const sale: Pending = pending.get(scope) ?? { offer };

        if (sale.offer.itemID !== input.itemID) {
          return { kind: 'unknown' };
        }

        if (input.yes !== null) {
          sale.submitted = true;
        }

        pending.set(scope, sale);

        const answer = await shop.sell(input);

        if (answer.kind === 'needs-yes') {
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
        }

        return answer;
      }}
      receipt={receipt}
      payWithYes={host.payWithYes}
      refresh={(kind, status) => {
        if (revised.current) {
          props.handleCheck();

          return;
        }

        if (
          kind === 'unknown' ||
          (kind === 'cancelled' && pending.get(scope)?.submitted === true)
        ) {
          setWaiting(true);

          return;
        }

        setMessage(status);

        pending.delete(scope);

        setSaved(undefined);

        if (!renew) {
          ignoreRejection(query.refetch(), 'The offers query reports errors to the boundary.');
        }
      }}
      describe={describeSale}
    />
  );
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
    ask.moves[1].to.avatarID !== avatarID ||
    (sale.submitted === true && sale.terms !== terms)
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
    | { kind: 'in-use'; untilMs: number }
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
    return `In use until ${new Date(answer.untilMs).toISOString()}.`;
  }

  return answer.kind === 'not-wanted' ? 'The shop does not buy this item.' : '';
}

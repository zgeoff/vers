import { Button, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { useLayoutEffect, useRef, useState, useTransition } from 'react';
import { match } from 'ts-pattern';

interface Input<Yes> {
  readonly itemID: string;
  readonly yes: Yes | null;
}

type Answer =
  | { kind: 'cancelled' }
  | { kind: 'done'; moved: ReadonlyArray<unknown> }
  | { kind: 'in-use'; untilMs: number }
  | { kind: 'not-wanted' }
  | { kind: 'refused'; why: string }
  | { kind: 'unknown' };

interface OpenShop<Yes> {
  readonly connected: true;
  readonly avatarID: string;
  readonly offers: ReadonlyArray<{ itemID: string; base: string; price: number }>;
  readonly sell: (
    input: Input<Yes>,
  ) => Promise<Exclude<Answer, { kind: 'cancelled' }> | { kind: 'needs-yes'; ask: unknown }>;
  readonly payWithYes: (
    feature: 'shop',
    call: (yes: Yes | null) => ReturnType<OpenShop<Yes>['sell']>,
  ) => Promise<Answer>;
  readonly describe: (answer: Extract<Answer, { kind: 'done' | 'refused' }>) => string;
  readonly receipt?: string;
  readonly refresh: (kind: Answer['kind'], message: string) => void;
}

export function ShopView<Yes>(props: OpenShop<Yes> | { connected: false }) {
  if (!props.connected) {
    return <Text>Connect to sell items.</Text>;
  }

  return <Offers key={props.avatarID} {...props} />;
}

function Offers<Yes>(props: OpenShop<Yes>) {
  const [message, setMessage] = useState(props.receipt ?? '');
  const active = useRef(false);

  useLayoutEffect(() => {
    active.current = true;

    return () => {
      active.current = false;
    };
  }, []);

  const [busy, startTransition] = useTransition();
  const restore = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    if (!busy && restore.current) {
      restore.current.focus();

      restore.current = null;
    }
  }, [busy]);

  const sell = (itemID: string, origin: HTMLButtonElement) => {
    if (busy) {
      return;
    }

    startTransition(async () => {
      const answer = await props.payWithYes('shop', (yes) => {
        if (!active.current) {
          return Promise.resolve({ kind: 'unknown' as const });
        }

        return props.sell({ itemID, yes });
      });

      if (!active.current) {
        return;
      }

      const status = match(answer)
        .with({ kind: 'cancelled' }, () => 'Sale cancelled.')
        .with({ kind: 'done' }, (result) => props.describe(result))
        .with(
          { kind: 'in-use' },
          (result) => `In use until ${new Date(result.untilMs).toISOString()}.`,
        )
        .with({ kind: 'not-wanted' }, () => 'The shop does not buy this item.')
        .with({ kind: 'refused' }, (result) =>
          result.why === 'over-daily-limit'
            ? 'The shop buys again after midnight UTC.'
            : props.describe(result),
        )
        .with({ kind: 'unknown' }, () => 'Sale pending. The result is still unknown.')
        .exhaustive();

      if (answer.kind === 'cancelled' && origin.isConnected) {
        restore.current = origin;
      }

      setMessage(status);

      props.refresh(answer.kind, status);
    });
  };

  return (
    <section aria-label="Shop" className={css({ display: 'grid', gap: '2', paddingTop: '3' })}>
      {message && <output>{message}</output>}
      {props.offers.length === 0 && (
        <>
          <Text>Nothing to sell.</Text>
          <Text>Return to Activity to find more gear.</Text>
        </>
      )}
      {props.offers.map((offer) => (
        <div key={offer.itemID}>
          <Text>
            {offer.base} · {offer.price} gold
          </Text>
          <Button
            type="button"
            disabled={busy}
            aria-label={`Sell ${offer.base}`}
            onClick={(event) => {
              sell(offer.itemID, event.currentTarget);
            }}
          >
            Sell
          </Button>
        </div>
      ))}
    </section>
  );
}

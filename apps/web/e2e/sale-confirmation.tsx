import { Button } from '@vers/design-system';
import { systemClock } from '@zgeoff/std';
import type { ComponentProps, ReactNode } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import { z } from 'zod';
import type { ScreenProvider } from '../src/shared/screens.generated';
import { post } from './activity-request';

interface Offer {
  reason: string;
  key: string;
  item: string;
  price: number;
  feature: string;
  resolve: (accept: boolean) => void;
}

export interface SaleScope {
  signal: AbortSignal;
  show: (offer: Offer) => void;
}

interface SaleConfirmationProps {
  avatarID: string;
  avatarName: string;
  gear: ReadonlyArray<{ id: string; base: string }>;
  children: ReactNode;
  onScope: (scope: SaleScope | undefined) => void;
}

export function SaleConfirmation(props: SaleConfirmationProps) {
  const [offer, setOffer] = useState<Offer>();
  const summary = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (offer) {
      summary.current?.focus();
    }
  }, [offer]);

  const base = props.gear.find((item) => item.id === offer?.item)?.base;

  const title = base
    ?.replaceAll('-', ' ')
    .replaceAll(/\b[a-z]/gu, (letter) => letter.toUpperCase());

  const onScope = props.onScope;

  useLayoutEffect(() => {
    let scope = new AbortController();

    onScope({ signal: scope.signal, show: setOffer });

    const interrupt = () => {
      scope.abort();

      setOffer(undefined);
    };

    const restore = () => {
      if (scope.signal.aborted) {
        scope = new AbortController();

        onScope({ signal: scope.signal, show: setOffer });
      }
    };

    window.addEventListener('pageshow', restore);
    window.addEventListener('pagehide', interrupt);

    return () => {
      window.removeEventListener('pagehide', interrupt);
      window.removeEventListener('pageshow', restore);

      onScope(undefined);

      scope.abort();
    };
  }, [onScope]);

  return (
    <>
      {offer && (
        <section
          aria-label="Sale confirmation"
          style={{
            display: 'grid',
            gap: '0.5rem',
            gridTemplateColumns: 'minmax(0, 1fr)',
            overflowWrap: 'anywhere',
            fontSize: '0.875rem',
            lineHeight: 1.35,
          }}
        >
          <h2 style={{ fontSize: '1.125rem', fontWeight: 700 }}>
            Sell {title ?? offer.item} for {offer.price} gold?
          </h2>
          <p>The item will leave {props.avatarName}’s inventory.</p>
          <details>
            <summary ref={summary} style={{ cursor: 'pointer', paddingBlock: '0.5rem' }}>
              Transaction details
            </summary>
            <p>Burn {title ?? offer.item}</p>
            <p>Give {offer.price} gold from faucet</p>
            <dl style={{ fontSize: '0.8125rem', whiteSpace: 'pre-wrap', userSelect: 'text' }}>
              <dt style={{ fontWeight: 700, marginTop: '0.375rem' }}>
                Avatar (actor, owner and recipient)
              </dt>
              <dd>{props.avatarID}</dd>
              <dt style={{ fontWeight: 700, marginTop: '0.375rem' }}>Item ID and sale key</dt>
              <dd>{offer.key}</dd>
              <dt style={{ fontWeight: 700, marginTop: '0.375rem' }}>Reason</dt>
              <dd>{offer.reason}</dd>
              <dt style={{ fontWeight: 700, marginTop: '0.375rem' }}>Feature</dt>
              <dd>{offer.feature}</dd>
            </dl>
          </details>
          <Button
            onClick={() => {
              setOffer(undefined);

              offer.resolve(true);
            }}
          >
            Confirm sale
          </Button>
          <Button
            onClick={() => {
              setOffer(undefined);

              offer.resolve(false);
            }}
          >
            Cancel
          </Button>
        </section>
      )}
      <div hidden={Boolean(offer)}>{props.children}</div>
    </>
  );
}

type Pay = ComponentProps<typeof ScreenProvider>['value']['payWithYes'];

export function createSaleHandler(
  current: () => SaleScope | undefined,
  avatarID: string,
  connected: () => boolean,
): Pay {
  return async (feature, call) => {
    const scope = current();

    if (!scope || scope.signal.aborted || !connected()) {
      return { kind: 'cancelled' };
    }

    let answer = await call(null);

    for (let attempt = 0; attempt < 2; attempt++) {
      if (isFinal(answer)) {
        return answer;
      }

      if (scope.signal.aborted || !connected()) {
        return { kind: 'cancelled' };
      }

      const ask = await confirmSale(scope, avatarID, feature, answer);

      if (!ask || scope.signal.aborted || !connected()) {
        return { kind: 'cancelled' };
      }

      const response = await post('/approve', { by: avatarID, feature, ...ask });

      const signed = z
        .object({
          kind: z.literal('signed'),
          consent: z.strictObject({
            by: z.literal(avatarID),
            untilMs: z.int().nonnegative(),
            signature: z.string().min(1),
          }),
        })
        .parse(response);

      for (const delay of [0, 1000, 2000, 4000]) {
        if (delay && !scope.signal.aborted) {
          await systemClock.sleep(delay, scope.signal);
        }

        if (scope.signal.aborted || !connected()) {
          return { kind: 'cancelled' };
        }

        const paid = await call(signed.consent);

        if (!isFinal(paid)) {
          answer = paid;
          break;
        }

        if (paid.kind !== 'unknown' || delay === 4000) {
          return paid;
        }
      }
    }

    throw new Error('Consent rejected twice');
  };
}

function isFinal<T extends { kind: string }>(
  answer: T,
): answer is Exclude<T, { kind: 'needs-yes' }> {
  return answer.kind !== 'needs-yes';
}

async function confirmSale(scope: SaleScope, avatarID: string, feature: string, answer: unknown) {
  const avatar = z.strictObject({ kind: z.literal('avatar'), avatarID: z.literal(avatarID) });
  const items = z.tuple([z.string()]);
  const gold = z.strictObject({ name: z.literal('gold'), amount: z.int().positive() });
  const counts = z.tuple([gold]);

  const burn = z.strictObject({
    kind: z.literal('burn'),
    from: avatar,
    goods: z.strictObject({ items, counts: z.tuple([]) }),
  });

  const faucet = z.strictObject({ kind: z.literal('faucet'), reason: z.string().min(1) });

  const give = z.strictObject({
    kind: z.literal('give'),
    from: faucet,
    to: avatar,
    goods: z.strictObject({ counts, items: z.tuple([]) }),
  });

  const quote = z.strictObject({ key: z.string().min(1), moves: z.tuple([burn, give]) });
  const ask = z.object({ ask: quote }).parse(answer).ask;
  const terms = ask.moves;

  if (feature !== 'shop' || ask.key !== terms[0].goods.items[0]) {
    throw new Error('Unexpected sale');
  }

  const accepted = await new Promise<boolean>((resolve) => {
    const cancel = () => {
      resolve(false);
    };

    scope.signal.addEventListener('abort', cancel, { once: true });

    scope.show({
      reason: terms[1].from.reason,
      key: ask.key,
      item: terms[0].goods.items[0],
      price: terms[1].goods.counts[0].amount,
      feature,
      resolve(value) {
        scope.signal.removeEventListener('abort', cancel);

        resolve(value);
      },
    });
  });

  return accepted ? ask : undefined;
}

import { Button } from '@vers/design-system';
import type { ScreenProvider } from '@vers/game-client/screens';
import { movesSchema } from '@vers/ledger-contract';
import type { Ask, Move } from '@vers/ledger-contract';
import { systemClock } from '@zgeoff/std';
import type { ComponentProps, ReactNode } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import { P, match } from 'ts-pattern';
import { z } from 'zod';
import { post } from './activity-request';

interface Payment {
  ask: Ask;
  feature: string;
  resolve: (accept: boolean) => void;
}

export interface PaymentScope {
  signal: AbortSignal;
  show: (payment: Payment) => void;
}

interface PaymentConfirmationProps {
  avatarID: string;
  avatarName: string;
  gear: ReadonlyArray<{ id: string; base: string }>;
  children: ReactNode;
  onScope: (scope: PaymentScope | undefined) => void;
}

export function PaymentConfirmation(props: PaymentConfirmationProps) {
  const [payment, setPayment] = useState<Payment>();
  const summary = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (payment) {
      summary.current?.focus();
    }
  }, [payment]);

  const onScope = props.onScope;

  useLayoutEffect(() => {
    let scope = new AbortController();

    onScope({ signal: scope.signal, show: setPayment });

    const interrupt = () => {
      scope.abort();

      setPayment(undefined);
    };

    const restore = () => {
      if (scope.signal.aborted) {
        scope = new AbortController();

        onScope({ signal: scope.signal, show: setPayment });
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
      {payment && (
        <section
          aria-label="Payment confirmation"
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
            Agree to this for {props.avatarName}?
          </h2>
          <ul>
            {payment.ask.moves.map((move) => {
              const text = describeMove(move, props.gear);

              return <li key={text}>{text}</li>;
            })}
          </ul>
          <details>
            <summary ref={summary} style={{ cursor: 'pointer', paddingBlock: '0.5rem' }}>
              Transaction details
            </summary>
            <dl style={{ fontSize: '0.8125rem', whiteSpace: 'pre-wrap', userSelect: 'text' }}>
              <dt style={{ fontWeight: 700, marginTop: '0.375rem' }}>Avatar</dt>
              <dd>{props.avatarID}</dd>
              <dt style={{ fontWeight: 700, marginTop: '0.375rem' }}>Key</dt>
              <dd>{payment.ask.key}</dd>
              <dt style={{ fontWeight: 700, marginTop: '0.375rem' }}>Feature</dt>
              <dd>{payment.feature}</dd>
            </dl>
          </details>
          <Button
            onClick={() => {
              setPayment(undefined);

              payment.resolve(true);
            }}
          >
            Confirm
          </Button>
          <Button
            onClick={() => {
              setPayment(undefined);

              payment.resolve(false);
            }}
          >
            Cancel
          </Button>
        </section>
      )}
      <div hidden={Boolean(payment)}>{props.children}</div>
    </>
  );
}

function describeMove(move: Move, gear: PaymentConfirmationProps['gear']) {
  return match(move)
    .with({ kind: 'burn' }, (burn) => `Burn ${describeGoods(burn.goods, gear)}`)
    .with(
      { kind: 'give', from: { kind: 'faucet' } },
      (give) => `Give ${describeGoods(give.goods, gear)}: ${give.from.reason}`,
    )
    .with({ kind: 'give' }, (give) => `Give ${describeGoods(give.goods, gear)}`)
    .with({ kind: P.union('craft', 'hold', 'sell', 'release') }, (other) => JSON.stringify(other))
    .exhaustive();
}

function describeGoods(
  goods: Extract<Move, { kind: 'burn' }>['goods'],
  gear: PaymentConfirmationProps['gear'],
) {
  const items = goods.items.map((itemID) => {
    const base = gear.find((item) => item.id === itemID)?.base ?? itemID;

    return base.replaceAll('-', ' ');
  });

  const counts = goods.counts.map((count) => `${count.amount} ${count.name}`);

  return [...items, ...counts].join(', ');
}

type Pay = ComponentProps<typeof ScreenProvider>['value']['payWithYes'];

export function createPaymentHandler(
  current: () => PaymentScope | undefined,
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

      const ask = await confirmPayment(scope, feature, answer);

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

async function confirmPayment(scope: PaymentScope, feature: string, answer: unknown) {
  const quote = z.strictObject({ key: z.string().min(1), moves: movesSchema });
  const ask = z.object({ ask: quote }).parse(answer).ask;

  const accepted = await new Promise<boolean>((resolve) => {
    const cancel = () => {
      resolve(false);
    };

    scope.signal.addEventListener('abort', cancel, { once: true });

    scope.show({
      ask,
      feature,
      resolve(value) {
        scope.signal.removeEventListener('abort', cancel);

        resolve(value);
      },
    });
  });

  return accepted ? ask : undefined;
}

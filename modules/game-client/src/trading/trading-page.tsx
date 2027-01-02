import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Spinner, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { contract } from '@vers/trading-contract';
import { P, match } from 'ts-pattern';
import { useContent } from '../device/reads/use-content';
import { useSavedAvatar } from '../device/reads/use-saved-avatar';
import { useFeature, useScreen } from '../feature-host/use-feature';
import { MARKET_KEY } from './constants';
import { formatTrade } from './format-trade';
import { MarketLists } from './market-lists';
import type { Trade } from './types';

interface TradeTry {
  readonly trade: Trade;

  // what the earlier tries left unanswered
  readonly unanswered: Trade | null;
}

interface TradeResult {
  readonly message: string;

  // the last trade that the player agreed to and got no answer for, or null
  readonly unanswered: Trade | null;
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

export function TradingPage() {
  const queryClient = useQueryClient();
  const screen = useScreen();
  const trading = useFeature('trading', contract);
  const avatar = useSavedAvatar().data;
  const content = useContent().data;

  // it outlives the lists, which go with the connection
  const trade = useMutation({
    networkMode: 'always',
    throwOnError: true,
    onSettled: () => queryClient.invalidateQueries({ queryKey: MARKET_KEY }),
    mutationFn: async (attempt: TradeTry): Promise<TradeResult> => {
      const asked = attempt.trade;
      const before = attempt.unanswered;
      const isCheck = asked === before;
      // no question comes before an item is taken back
      let hasAgreed = isCheck || asked.kind === 'take-back';

      const answer = await match(asked)
        .with({ kind: 'put-up' }, (sale) =>
          screen.payWithYes((yes) => {
            hasAgreed ||= yes !== null;

            return trading.putUp({ itemID: sale.itemID, price: sale.price, yes });
          }),
        )
        .with({ kind: 'buy' }, (purchase) =>
          screen.payWithYes((yes) => {
            hasAgreed ||= yes !== null;

            return trading.buy({ listingID: purchase.listingID, yes });
          }),
        )
        .with({ kind: 'take-back' }, (taken) => trading.takeBack({ listingID: taken.listingID }))
        .exhaustive();

      const message = formatTrade({ trade: asked, answer, hasAgreed });

      if (answer.kind === 'unknown' && hasAgreed) {
        return { message, unanswered: asked };
      }

      return { message, unanswered: isCheck ? null : before };
    },
  });

  const unanswered = trade.data?.unanswered ?? null;
  const message = trade.isPending ? 'Asking the market…' : trade.data?.message;

  const ask = (asked: Trade) => {
    // the button stays enabled, so it has the focus again once the question closes
    if (!trade.isPending) {
      trade.mutate({ trade: asked, unanswered });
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
                ask(unanswered);
              }}
              type="button"
            >
              {`Check ${unanswered.name}`}
            </Button>
          )}
        </div>
      )}
      {match({ isConnected: screen.connected, avatar, content })
        .with({ isConnected: false }, () => (
          <Text>The market needs a connection. It opens again once you are online.</Text>
        ))
        .with({ avatar: P.nonNullable, content: P.nonNullable }, (open) => (
          <MarketLists
            avatar={open.avatar}
            content={open.content}
            onTrade={ask}
            trading={trading}
          />
        ))
        .otherwise(() => (
          <Spinner />
        ))}
    </>
  );
}

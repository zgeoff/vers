import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog, Text } from '@vers/design-system';
import type { ShownAvatar } from '@vers/device-contract';
import { css } from '@vers/styled-system/css';
import { SAVE_KEY } from '../../device/constants';
import { useContent } from '../../device/reads/use-content';
import { useGameParts } from '../../device/use-game-parts';
import { ItemEntry } from '../../items';
import { NO_WORDS } from '../items/constants';
import { buildRewardItems } from '../rewards/build-reward-items';
import { collectRewardTotals } from './collect-reward-totals';
import { formatAbsence } from './format-absence';
import type { Absence } from './pick-absence';
import { usePaidRewards } from './use-paid-rewards';

// The rewards arrive while the dialog is open. One height for all that it says keeps its button in
// place, or a press that begins as they arrive would end beside it.
const told = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '4',
  // the title, the button and the space around them take the rest of a low window
  height: '[clamp(4rem, 100dvh - 13rem, 20rem)]',
  outline: 'none',
  overflowY: 'auto',
});

const list = css({ display: 'flex', flexDirection: 'column', gap: '2' });

interface WelcomeBackProps {
  readonly avatar: ShownAvatar;
  readonly absence: Absence;
}

// what a time away came to, told once
export function WelcomeBack(props: Readonly<WelcomeBackProps>) {
  const device = useGameParts().device;
  const queryClient = useQueryClient();
  const words = useContent().data ?? NO_WORDS;
  const identity = props.avatar.identity;
  const paid = props.absence.closes.filter((close) => close.state === 'paid');

  const rewards = usePaidRewards({
    accountID: identity.accountID,
    avatarID: identity.avatarID,
    entryIDs: paid.map((close) => close.entryID),
  });

  const given = rewards.kind === 'read' ? rewards.rewards : [];
  const totals = collectRewardTotals(given);

  const acknowledge = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      await device.acknowledgeCloses({
        avatarID: identity.avatarID,
        historyID: identity.historyID,
        displayedIDs: props.absence.closes.map((close) => close.entryID),
      });

      await queryClient.invalidateQueries({ queryKey: [SAVE_KEY] });
    },
  });

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) {
          acknowledge.mutate();
        }
      }}
      open={acknowledge.isIdle || acknowledge.isError}
      title="Welcome back"
    >
      {/* it takes the focus, so the arrow keys scroll it */}
      <div className={told} data-autofocus tabIndex={-1}>
        {formatAbsence(props.absence).map((line) => (
          <Text key={line}>{line}</Text>
        ))}
        {paid.length > 0 && rewards.kind === 'waiting' && <Text>Reading rewards…</Text>}
        {rewards.kind === 'failed' && <Text>Rewards could not be loaded.</Text>}
        <ul className={list}>
          {buildRewardItems(totals, words).map((item) => (
            <li key={item.id}>
              <ItemEntry item={item} />
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
}

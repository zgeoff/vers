import { keepPreviousData, skipToken, useQuery } from '@tanstack/react-query';
import { css } from '@vers/styled-system/css';
import type { Content } from '@vers/workshop-contract';
import { api } from './api';
import { useSettledValue } from './common/use-settled-value';
import { DraftBar } from './drafts/draft-bar';
import { hasSameContent } from './drafts/has-same-content';
import { FightPanel } from './fight/fight-panel';
import { FiguresPanel } from './figures/figures-panel';
import { NumbersPanel } from './numbers/numbers-panel';
import { PublishPanel } from './publish/publish-panel';
import { RangePanel } from './range/range-panel';
import { SetupBar } from './setup/setup-bar';
import { useFightSetup } from './setup/use-fight-setup';
import { useWorkshopStore } from './state';

const columns = css({
  alignItems: 'start',
  display: 'grid',
  gap: '5',
  gridTemplateColumns: { base: '1', lg: '[minmax(340px, 2fr) 5fr]' },
});

const column = css({ display: 'flex', flexDirection: 'column', gap: '5', minWidth: '0' });

interface Props {
  readonly content: Content;
  readonly live: Content;
}

export function Workbench(props: Props) {
  const content = props.content;
  const live = props.live;
  const isPublishing = useWorkshopStore((state) => state.isPublishing);
  const settled = useSettledValue(content);
  const fight = useFightSetup(settled);
  const isChanged = !hasSameContent(content, live);
  const input = fight.input;

  const compared = useQuery(
    api.fight.compare.queryOptions({
      input: input
        ? { ...input, content: live, secondContent: settled, fights: fight.fights }
        : skipToken,
      placeholderData: keepPreviousData,
    }),
  );

  return (
    <>
      <DraftBar content={content} isChanged={isChanged} live={live} />
      <div className={columns}>
        <NumbersPanel content={content} live={live} />
        <div className={column}>
          {isPublishing && <PublishPanel content={content} isChanged={isChanged} live={live} />}
          <SetupBar fight={fight} />
          <FiguresPanel compared={compared} isChanged={isChanged} />
          <RangePanel content={settled} fight={fight} />
          <FightPanel compared={compared.data} content={settled} fight={fight} live={live} />
        </div>
      </div>
    </>
  );
}

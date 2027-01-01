import { Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';
import type { ItemWords } from './types';

const entry = css({
  alignItems: 'center',
  backgroundColor: 'bg.panelElevated',
  display: 'flex',
  flexWrap: 'wrap',
  gap: '2',
  justifyContent: 'space-between',
  padding: '2',
});

const itemLine = css({ color: 'text.muted', fontSize: 'sm' });
const markText = css({ color: 'accent.world', fontSize: 'sm' });
const actions = css({ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: '2' });

interface ItemEntryProps {
  // what the player can do with it
  readonly children?: ReactNode;
  readonly item: Omit<ItemWords, 'id'>;

  // where it is, in words, or null for an item that is free
  readonly mark?: string | null;
}

export function ItemEntry(props: Readonly<ItemEntryProps>) {
  const mark = props.mark ?? null;

  return (
    <div className={entry}>
      <div>
        <Text>{props.item.name}</Text>
        {props.item.lines.map((line) => (
          <Text key={line.id} className={itemLine}>
            {line.text}
          </Text>
        ))}
      </div>
      <div className={actions}>
        {mark !== null && <Text className={markText}>{mark}</Text>}
        {props.children}
      </div>
    </div>
  );
}

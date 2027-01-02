import { Button } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';
import { useState } from 'react';

const list = css({
  display: 'grid',
  gap: '2',
  gridTemplateColumns: '[repeat(auto-fill,minmax(min(18rem,100%),1fr))]',
});

interface ItemListProps<Item> {
  readonly items: ReadonlyArray<Item>;
  readonly renderItem: (item: Item) => ReactNode;
}

const PAGE = 100;

// A player can own thousands of items, and a browser lays out that many entries too slowly to scroll.
export function ItemList<Item extends { readonly id: string }>(
  props: Readonly<ItemListProps<Item>>,
) {
  const [shown, setShown] = useState(PAGE);
  const rest = props.items.length - shown;

  if (props.items.length === 0) {
    return null;
  }

  return (
    <>
      <ul className={list}>
        {props.items.slice(0, shown).map((item) => (
          <li key={item.id}>{props.renderItem(item)}</li>
        ))}
      </ul>
      {rest > 0 && (
        <Button
          onClick={() => {
            setShown(shown + PAGE);
          }}
          type="button"
        >
          {`Show more (${rest} left)`}
        </Button>
      )}
    </>
  );
}

import { Button, Dialog, Field } from '@vers/design-system';
import { useState } from 'react';

interface PriceDialogProps {
  // the item, as the list calls it
  readonly name: string;
  readonly onClose: () => void;
  readonly onPrice: (price: number) => void;
}

const MOST_GOLD = 1_000_000_000_000;

export function PriceDialog(props: Readonly<PriceDialogProps>) {
  const [hasFailed, setHasFailed] = useState(false);

  return (
    <Dialog
      closeLabel="Cancel"
      onOpenChange={(open) => {
        if (!open) {
          props.onClose();
        }
      }}
      open
      title={`Sell ${props.name}`}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();

          const price = Number(new FormData(event.currentTarget).get('price'));

          if (Number.isInteger(price) && price >= 1 && price <= MOST_GOLD) {
            props.onPrice(price);
          } else {
            setHasFailed(true);
          }
        }}
      >
        <Field
          errors={hasFailed ? ['A price is a whole number of gold, 1 or more'] : []}
          inputProps={{
            autoComplete: 'off',
            autoFocus: true,
            id: 'price',
            inputMode: 'numeric',
            name: 'price',
          }}
          labelProps={{ children: 'Price in gold', htmlFor: 'price' }}
        />
        <Button fullWidth type="submit">
          Put up for sale
        </Button>
      </form>
    </Dialog>
  );
}

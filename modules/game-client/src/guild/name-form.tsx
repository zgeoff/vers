import { Button, Field } from '@vers/design-system';
import { useState } from 'react';

interface NameFormProps {
  readonly button: string;

  // what the player reads about a name that can't be right
  readonly error: string;
  readonly isName: (name: string) => boolean;
  readonly label: string;

  // false when the name wasn't sent, and the form keeps it
  readonly onName: (name: string) => boolean;
}

// one name, and the button that sends it
export function NameForm(props: Readonly<NameFormProps>) {
  const [hasFailed, setHasFailed] = useState(false);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();

        const entered = new FormData(event.currentTarget).get('name');

        const name = typeof entered === 'string' ? entered.trim() : '';
        const isName = props.isName(name);

        setHasFailed(!isName);

        if (isName && props.onName(name)) {
          event.currentTarget.reset();
        }
      }}
    >
      <Field
        errors={hasFailed ? [props.error] : []}
        inputProps={{ autoComplete: 'off', id: 'name', name: 'name' }}
        labelProps={{ children: props.label, htmlFor: 'name' }}
      />
      <Button type="submit">{props.button}</Button>
    </form>
  );
}

import { Button, Dialog } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { useState } from 'react';
import { control } from '../common/control';
import { Labelled } from '../common/labelled';
import { Note } from '../common/note';
import { toDraftName } from './to-draft-name';

interface Props {
  readonly names: ReadonlyArray<string>;
  readonly onSave: (name: string) => void;
  readonly onClose: () => void;
}

export function SaveAsDialog(props: Props) {
  const [text, setText] = useState('');
  const name = toDraftName(text);
  const isTaken = props.names.includes(name);

  return (
    <Dialog
      closeLabel="Cancel"
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          props.onClose();
        }
      }}
      open
      title="Save a draft"
    >
      <form
        className={css({ display: 'flex', flexDirection: 'column', gap: '3' })}
        onSubmit={(event) => {
          event.preventDefault();

          if (name !== '') {
            props.onSave(name);
            props.onClose();
          }
        }}
      >
        <Labelled label="Name">
          <input
            aria-label="Draft name"
            autoComplete="off"
            className={control}
            onChange={(event) => {
              setText(event.currentTarget.value);
            }}
            placeholder="Harder wolves"
            value={text}
          />
        </Labelled>
        <Note>
          {name === '' && 'Nothing goes live when you save.'}
          {name !== '' && (isTaken ? `Replaces the draft ${name}.` : `Saves as ${name}.`)}
        </Note>
        <Button disabled={name === ''} type="submit">
          {isTaken ? 'Replace' : 'Save'}
        </Button>
      </form>
    </Dialog>
  );
}

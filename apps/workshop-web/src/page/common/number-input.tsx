import { css } from '@vers/styled-system/css';
import { useState } from 'react';
import { control } from './control';

const input = css({ fontVariantNumeric: 'tabular-nums', textAlign: 'right', width: '24' });

interface Props {
  readonly label: string;
  readonly value: number;
  readonly min?: number;
  readonly max?: number;
  readonly onChange: (value: number) => void;
}

// Keeps what was typed until it is a whole number, so an empty field never becomes 0.
export function NumberInput(props: Props) {
  const [typed, setTyped] = useState<string | null>(null);

  const readValue = (text: string) => {
    const value = Number(text);
    const least = props.min ?? Number.NEGATIVE_INFINITY;
    const most = props.max ?? Number.POSITIVE_INFINITY;

    return text.trim() !== '' && Number.isSafeInteger(value) && value >= least && value <= most
      ? value
      : null;
  };

  return (
    <input
      aria-invalid={typed !== null && readValue(typed) === null}
      aria-label={props.label}
      className={`${control} ${input}`}
      max={props.max}
      min={props.min}
      onBlur={() => {
        setTyped(null);
      }}
      onChange={(event) => {
        const text = event.currentTarget.value;
        const value = readValue(text);

        setTyped(text);

        if (value !== null) {
          props.onChange(value);
        }
      }}
      step={1}
      type="number"
      value={typed ?? props.value}
    />
  );
}

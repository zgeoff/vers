import { control } from './control';

interface Option {
  readonly value: string;
  readonly label: string;
}

interface Props {
  readonly label: string;
  readonly value: string;
  readonly options: ReadonlyArray<Option>;
  readonly onChange: (value: string) => void;
}

export function Select(props: Props) {
  return (
    <select
      aria-label={props.label}
      className={control}
      onChange={(event) => {
        props.onChange(event.currentTarget.value);
      }}
      value={props.value}
    >
      {props.options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

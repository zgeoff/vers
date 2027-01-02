import { CheckboxField } from '@vers/design-system';

interface WaitAtBreakFieldProps {
  readonly isChecked: boolean;
  readonly onToggle: () => void;
}

export function WaitAtBreakField(props: Readonly<WaitAtBreakFieldProps>) {
  return (
    <CheckboxField
      checkboxProps={{
        checked: props.isChecked,
        id: 'wait-at-break',
        onClick: props.onToggle,
      }}
      errors={[]}
      labelProps={{ children: 'Wait for me between stages', htmlFor: 'wait-at-break' }}
    />
  );
}

import { CheckboxField } from '@vers/design-system';

interface AutoRetryFieldProps {
  readonly isChecked: boolean;
  readonly onToggle: () => void;
}

export function AutoRetryField(props: AutoRetryFieldProps) {
  return (
    <CheckboxField
      checkboxProps={{
        checked: props.isChecked,
        id: 'auto-retry-on-failure',
        onClick: props.onToggle,
      }}
      errors={[]}
      labelProps={{ children: 'Auto-retry on failure', htmlFor: 'auto-retry-on-failure' }}
    />
  );
}

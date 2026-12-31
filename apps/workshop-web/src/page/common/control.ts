import { css } from '@vers/styled-system/css';

// how a compact input or list looks in a row of controls
export const control = css({
  _focusVisible: { borderColor: 'text.muted', outline: 'none' },
  _invalid: { borderColor: 'border.danger' },
  backgroundColor: 'bg.panelElevated',
  borderColor: 'border.strong',
  borderWidth: '[1px]',
  color: 'text.primary',
  fontSize: 'sm',
  height: '8',
  outline: 'none',
  paddingX: '2',
});

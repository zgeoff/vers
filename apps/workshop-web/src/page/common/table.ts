import { css } from '@vers/styled-system/css';

// how a table of figures looks: names on the left, amounts lined up on the right
export const table = css({
  borderCollapse: 'collapse',
  fontSize: 'sm',
  width: 'full',
  '& th, & td': {
    borderBottomWidth: '[1px]',
    borderColor: 'border',
    paddingX: '3',
    paddingY: '2',
    textAlign: 'right',
  },
  '& th': { color: 'text.muted', fontSize: 'xs', fontWeight: 'medium' },
  '& th:first-child': { paddingLeft: '0', textAlign: 'left' },
});

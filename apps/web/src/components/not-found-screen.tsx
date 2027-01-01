import { Link } from '@tanstack/react-router';
import { Brand, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';

const layout = css({
  alignItems: 'center',
  display: 'flex',
  flexDirection: 'column',
  gap: '4',
  justifyContent: 'center',
  minHeight: '[100vh]',
  paddingX: '6',
  textAlign: 'center',
});

export function NotFoundScreen() {
  return (
    <main className={layout}>
      <Brand />
      <Text>This page does not exist.</Text>
      <Link to="/">Go home</Link>
    </main>
  );
}

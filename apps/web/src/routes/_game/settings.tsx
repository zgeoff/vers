import { Link, createFileRoute } from '@tanstack/react-router';
import { SettingsScreen } from '@vers/game-client/settings';

export const Route = createFileRoute('/_game/settings')({
  component: SettingsPage,
  head: () => ({ meta: [{ title: 'vers | Settings' }] }),
  staticData: { presentation: 'ambient' },
});

function SettingsPage() {
  return <SettingsScreen account={<Link to="/account">Open your account</Link>} />;
}

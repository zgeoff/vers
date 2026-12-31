import { createFileRoute } from '@tanstack/react-router';
import { AvatarCreator } from '../-avatar-create/avatar-creator';

export const Route = createFileRoute('/_game/avatars_/create')({
  component: AvatarCreator,
  head: () => ({ meta: [{ title: 'vers | Create an Avatar' }] }),
  staticData: { presentation: 'ambient' },
});

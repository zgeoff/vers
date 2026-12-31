import { expect, test } from 'bun:test';
import { setSimulationSnapshot } from '@vers/idle-client';
import { ActivityFailureAction } from '@vers/idle-core';
import {
  createMockActivitySnapshot,
  createMockAvatarSnapshot,
  createMockEnemySnapshot,
} from '@vers/idle-core/test-utils';
import { render } from '../../test-utils/render';
import { LiveEngagement } from './live-engagement';

test('it shows the name of the avatar over the name that the simulation reports', () => {
  setSimulationSnapshot({
    activity: createMockActivitySnapshot(),
    avatar: createMockAvatarSnapshot({ name: 'avatar_1' }),
    failureAction: ActivityFailureAction.Abort,
  });

  const rendered = render(<LiveEngagement avatarName="Aria" />);

  expect(rendered.getByText('Aria')).toBeInTheDocument();
  expect(rendered.queryByText('avatar_1')).not.toBeInTheDocument();
});

test('it lists the enemies in the order that the avatar kills them', () => {
  const enemies = [
    createMockEnemySnapshot({ name: 'Killed last' }),
    createMockEnemySnapshot({ name: 'Killed first' }),
  ];

  setSimulationSnapshot({
    activity: createMockActivitySnapshot({ currentWave: { enemies, id: 'wave_1' } }),
    avatar: createMockAvatarSnapshot(),
    failureAction: ActivityFailureAction.Abort,
  });

  const rendered = render(<LiveEngagement />);

  expect(rendered.getAllByText(/^Killed/u).map((name) => name.textContent)).toStrictEqual([
    'Killed first',
    'Killed last',
  ]);
});

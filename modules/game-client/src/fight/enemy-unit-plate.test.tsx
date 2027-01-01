import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { buildMockFightUnit } from '../test-utils/build-mock-fight-unit';
import { EnemyUnitPlate } from './enemy-unit-plate';

test('it renders the enemy identity, life rounded up, and swing timer', () => {
  const enemy = buildMockFightUnit({ level: 3, life: 11.2, maxLife: 30, name: 'Rift Shade' });
  const rendered = render(<EnemyUnitPlate elapsed={0} enemy={enemy} />);

  expect(rendered.getByText('Rift Shade')).toBeInTheDocument();
  expect(rendered.getByText('LV 3')).toBeInTheDocument();
  expect(rendered.getByText('12 / 30')).toBeInTheDocument();
  expect(rendered.getByText('ATTACK')).toBeInTheDocument();
});

test('it shows the effects at work on the enemy', () => {
  const enemy = buildMockFightUnit({
    effects: [{ id: 'burning', title: 'Burning', kind: 'debuff' }],
  });

  const rendered = render(<EnemyUnitPlate elapsed={0} enemy={enemy} />);

  expect(rendered.getByTitle('Burning')).toBeInTheDocument();
});

test('it marks a defeated enemy', () => {
  const enemy = buildMockFightUnit({ isAlive: false, life: 0 });
  const rendered = render(<EnemyUnitPlate elapsed={0} enemy={enemy} />);

  expect(rendered.getByText('DEFEATED')).toBeInTheDocument();
});

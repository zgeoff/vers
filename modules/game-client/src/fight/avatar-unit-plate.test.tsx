import { expect, test } from 'bun:test';
import { render } from '@testing-library/react';
import { buildMockFightUnit } from '../test-utils/build-mock-fight-unit';
import { AvatarUnitPlate } from './avatar-unit-plate';

test('it renders the avatar identity, life, and swing timer', () => {
  const avatar = buildMockFightUnit({ level: 5, life: 80, maxLife: 100, name: 'Vanguard' });
  const rendered = render(<AvatarUnitPlate avatar={avatar} elapsed={0} />);

  expect(rendered.getByText('Vanguard')).toBeInTheDocument();
  expect(rendered.getByText('LV 5')).toBeInTheDocument();
  expect(rendered.getByText('80 / 100')).toBeInTheDocument();
  expect(rendered.getByText('STRIKE')).toBeInTheDocument();
});

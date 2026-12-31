import { expect, test } from 'bun:test';
import { setSelectedNode } from '../map';
import { createMockWorldMapNode } from '../map/test-utils';
import { renderWithAddress } from '../test-utils/render-with-address';
import { SelectedNodeInfo } from './selected-node-info';

test('it renders nothing with no node selected', () => {
  setSelectedNode(null);

  const rendered = renderWithAddress(<SelectedNodeInfo />);

  expect(rendered.queryByTestId('selected-node-id')).not.toBeInTheDocument();
});

test('it shows the selected node and links into its activity', () => {
  const node = createMockWorldMapNode({ difficulty: 2, id: 'node123' });

  setSelectedNode(node, null);

  const rendered = renderWithAddress(<SelectedNodeInfo />);

  expect(rendered.getByTestId('selected-node-id')).toHaveTextContent('World Map Node (node123)');
  expect(rendered.getByTestId('selected-node-difficulty')).toHaveTextContent('Difficulty 2');

  expect(rendered.getByRole('link', { name: 'Click to start' })).toHaveAttribute(
    'href',
    '/game/explore/current',
  );
});

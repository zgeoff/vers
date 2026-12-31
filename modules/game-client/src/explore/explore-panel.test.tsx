import { expect, test } from 'bun:test';
import { setSelectedNode } from '../map';
import { createMockWorldMapNode } from '../map/test-utils';
import { renderWithAddress } from '../test-utils/render-with-address';
import { ExplorePanel } from './explore-panel';

test('it renders no canvas of its own', () => {
  setSelectedNode(null);

  const rendered = renderWithAddress(<ExplorePanel />);

  expect(rendered.container.querySelector('canvas')).not.toBeInTheDocument();
});

test('it shows the selected node once the graph reports one', () => {
  const node = createMockWorldMapNode({ id: 'node123' });

  setSelectedNode(node, null);

  const rendered = renderWithAddress(<ExplorePanel />);

  expect(rendered.getByTestId('selected-node-id')).toHaveTextContent('World Map Node (node123)');
});

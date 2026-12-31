import type { ContentDocument } from '../../types';
import { buildContent } from './build-content';

export function buildGoldContent(): ContentDocument {
  const content = buildContent();

  return {
    ...content,
    contentVersion: 'gold',
    counted: [
      ...content.counted,
      { name: 'gold', title: 'Gold', trades: true, most: 1_000_000_000_000 },
    ],
  };
}

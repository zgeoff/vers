import type { ContentDocument } from '../types';

// the content with a run of one stage for each size, every stage two waves of that many enemies
export function withStages(
  content: ContentDocument,
  sizes: readonly [number, ...Array<number>],
): ContentDocument {
  const [first, ...rest] = sizes;

  return {
    ...content,
    activities: content.activities.map((activity) => ({
      ...activity,
      stages: [buildPolicy(first), ...rest.map((size) => buildPolicy(size))],
    })),
  };
}

function buildPolicy(size: number) {
  return {
    kind: 'waves',
    waveCountMin: 2,
    waveCountMax: 2,
    waveSizeMin: size,
    waveSizeMax: size,
  } as const;
}

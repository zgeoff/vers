import type { ContentWords } from './types';

// what the content calls a thing, or its stored name when this device has no title for it
export function pickTitle(
  titles: ContentWords['titles'],
  kind: ContentWords['titles'][number]['kind'],
  name: string,
): string {
  return titles.find((title) => title.kind === kind && title.name === name)?.title ?? name;
}

import { expect, test } from 'bun:test';
import { buildContent } from '../test-utils/build-content';
import { isContentDocument } from './is-content-document';

test('it accepts the content of a version with other parts', () => {
  const { counted: _, ...content } = buildContent();
  const accepted = isContentDocument({ ...content, weather: 'rain' });

  expect(accepted).toBe(true);
});

test('it refuses a document without its version', () => {
  const { contentVersion: _, ...content } = buildContent();
  const accepted = isContentDocument(content);

  expect(accepted).toBe(false);
});

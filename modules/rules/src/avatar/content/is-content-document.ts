import type { ContentDocument } from '../types';

// only the field that every version has, because each rules file decides and checks the rest
export function isContentDocument(value: object): value is ContentDocument {
  return 'contentVersion' in value && typeof value.contentVersion === 'string';
}

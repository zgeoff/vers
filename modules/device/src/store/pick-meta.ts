import type { Meta, PlayRows } from '../types';
import { pickRows } from './pick-rows';

export function pickMeta(rows: PlayRows): Meta | undefined {
  return pickRows(rows, 'meta')[0]?.value;
}

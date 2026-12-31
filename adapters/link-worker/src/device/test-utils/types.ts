import type { LinkPort } from '../types';

export interface TestLink {
  readonly pageEnd: LinkPort;
  readonly deviceEnd: LinkPort;
  readonly killPage: () => void;
  readonly killDevice: () => void;
  readonly stop: () => void;
}

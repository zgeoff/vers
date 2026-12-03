import type { CheckpointPayload } from '@vers/contract-activity';

export interface HonestCheckpointRow {
  readonly hash: string;
  readonly payload: CheckpointPayload;
  readonly prevHash: string;
  readonly version: number;
}

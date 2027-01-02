import type { AvatarRows, OnlineAvatar } from '@vers/feature';
import type { z } from 'zod';
import type { rowSchema } from './row-schema';

export type Row = z.infer<typeof rowSchema>;

export type Rows = AvatarRows<Row>;

export type Player = OnlineAvatar<Row>;

export interface Guild extends Row {
  readonly guildID: string;
}

import type { z } from 'zod';
import type { deviceStatusSchema } from './device-status-schema';
import type { frameSchema } from './frame-schema';
import type { savedAvatarSchema } from './saved-avatar-schema';

export type ShownStatus = z.output<typeof deviceStatusSchema>;

export type ShownFrame = z.output<typeof frameSchema>;

export type ShownAvatar = z.output<typeof savedAvatarSchema>;

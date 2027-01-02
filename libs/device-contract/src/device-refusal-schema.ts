import { z } from 'zod';

export const deviceRefusalSchema = z.enum([
  'another-avatar-is-playing',
  'another-fight-is-open',
  'build-differs',
  'malformed',
  'needs-connection',
  'no-avatar-chosen',
  'no-time-left',
  'not-reachable',
  'not-revealed',
  'other-tab-plays',
  'run-at-break',
  'signed-out',
  'stage-not-open',
  'stage-not-over',
  'stage-version-differs',
  'unknown-activity',
  'update-needed',
  'waiting-for-server',
]);

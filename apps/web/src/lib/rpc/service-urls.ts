export const SERVICE_URLS = {
  accounts: process.env['ACCOUNTS_SERVICE_URL'] ?? 'http://localhost:3002',
  activity: process.env['ACTIVITY_SERVICE_URL'] ?? 'http://localhost:3006',
  avatar: process.env['AVATAR_SERVICE_URL'] ?? 'http://localhost:3005',
  keys: process.env['KEYS_SERVICE_URL'] ?? 'http://localhost:3008',
  replay: process.env['REPLAY_SERVICE_URL'] ?? 'http://localhost:3009',
} as const;

export type ServiceName = keyof typeof SERVICE_URLS;

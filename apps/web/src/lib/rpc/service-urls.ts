export const SERVICE_URLS = {
  accounts: process.env['ACCOUNTS_SERVICE_URL'] ?? 'http://localhost:3002',
} as const;

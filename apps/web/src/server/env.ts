import { z } from 'zod';
import { pickPublicURL } from './pick-public-url';

const envSchema = z.object({
  GAME_URL: z.url().optional().describe('Game player calls'),
  FEATURES_URL: z.url().optional().describe('Feature player calls'),
  ACCOUNTS_SERVICE_URL: z.url().optional().describe('Address of the accounts service'),
  SIGNING_KEY: z
    .string()
    .min(1)
    .describe(
      "Ed25519 PKCS8 private key for the web app's calls to the accounts service and the game",
    ),
  LOGGING: z
    .enum(['debug', 'info', 'warn', 'error'])
    .default('info')
    .describe('Minimum log level the web server emits'),
  NODE_ENV: z
    .enum(['development', 'e2e', 'test', 'production'])
    .describe('Runtime mode; production enables secure cookies and disables dev-only behavior'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z
    .url()
    .optional()
    .describe('OTLP collector endpoint; unset disables telemetry export'),
  PLAY_SAVED_COPY: z
    .enum(['off', 'on'])
    .default('on')
    .describe(
      "Whether browsers save the game's page; off removes each saved copy at its next visit",
    ),
  PLAY_SCENE: z
    .enum(['off', 'on'])
    .default('on')
    .describe('Whether the game draws its 3D scene; off leaves the scene out'),
  PUBLIC_URL: z
    .url()
    .optional()
    .describe('Address players open the site at, which starts each emailed link'),
  QA_SEED_TOKEN: z
    .string()
    .min(32)
    .optional()
    .describe('Bearer token the QA seeding route admits; unset switches QA seeding off'),
  SENTRY_DSN: z
    .url()
    .optional()
    .describe('Server-side Bugsink project DSN; unset disables server error reporting'),
  TINYBIRD_INGEST_TOKEN: z
    .string()
    .min(1)
    .optional()
    .describe('Append-scoped token for the product_events data source; unset disables delivery'),
  TINYBIRD_URL: z
    .url({ protocol: /^https$/u })
    .optional()
    .describe('Product-analytics Events API origin; unset disables delivery'),
  UMAMI_URL: z
    .url()
    .optional()
    .describe('Umami deployment the analytics proxy forwards beacons to'),
  VITE_SENTRY_DSN: z
    .url()
    .optional()
    .describe('Browser-bundle Bugsink DSN; unset ships no client error reporting'),
});

const settings = envSchema.parse(process.env);

export const env = {
  ...settings,
  PUBLIC_URL: pickPublicURL(settings),
  isProduction: settings.NODE_ENV === 'production',
};

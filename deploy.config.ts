import { defineDeployManifest } from '@vers/scripts';
import { z } from 'zod';

const rpcUnauthorizedBody = z.object({
  code: z.literal('UNAUTHORIZED'),
  data: z.object({ reason: z.literal('missing-session') }),
  defined: z.literal(true),
});

const rpcUnauthorizedReply = z.object({
  json: rpcUnauthorizedBody,
});

export default defineDeployManifest({
  // Staleness compares HEAD against the `GIT_SHA` each deploy stamps into machine env, so a
  // skipped or cancelled rollout self-heals on the next push.
  apps: [
    {
      alwaysOn: true,
      app: 'vers-service-accounts',
      configDir: 'services/accounts',
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      trigger: { kind: 'turbo-affected', pkg: '@vers/accounts' },
    },
    {
      alwaysOn: true,
      app: 'vers-service-activity',
      configDir: 'services/activity',
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      sharedSecrets: ['DATABASE_URL'],
      trigger: { kind: 'turbo-affected', pkg: '@vers/service-activity' },
    },
    {
      alwaysOn: true,
      app: 'vers-service-avatar',
      configDir: 'services/avatar',
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      sharedSecrets: ['DATABASE_URL'],
      trigger: { kind: 'turbo-affected', pkg: '@vers/service-avatar' },
    },
    {
      alwaysOn: true,
      app: 'vers-service-keys',
      configDir: 'services/keys-old',
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      trigger: { kind: 'turbo-affected', pkg: '@vers/service-keys-old' },
    },
    {
      alwaysOn: true,
      app: 'vers-service-replay',
      buildArgsFromEnv: ['SIM_ENGINE_HASH', 'BUN_VERSION'],
      configDir: 'services/replay-old',
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      scheduledMachines: [
        {
          command: ['/usr/local/bin/drain'],
          env: { KEYS_SERVICE_URL: 'http://vers-service-keys.flycast' },
          name: 'replay-drainer',
          region: 'syd',
          schedule: 'hourly',
        },
      ],
      sharedSecrets: ['DATABASE_URL'],

      // Engine retention: 3 days now, 7 at the MVP, 14 at public release. Each retained version
      // keeps its own provider app alive, so the window is raised only at a release gate.
      simVersionProvider: { region: 'syd', retentionDays: 3 },
      trigger: { kind: 'turbo-affected', pkg: '@vers/service-replay-old' },
    },
    {
      alwaysOn: true,
      app: 'vers-service-game',
      configDir: 'services/game',
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      trigger: { kind: 'turbo-affected', pkg: '@vers/game' },
    },
    {
      alwaysOn: true,
      app: 'vers-service-features',
      configDir: 'services/features',

      // the game refuses a feature that its own list lacks, so its list ships before the feature
      deployAfter: 'vers-service-game',
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      trigger: { kind: 'turbo-affected', pkg: '@vers/features' },
    },
    {
      alwaysOn: true,
      app: 'vers-service-game-keys',
      configDir: 'services/keys',
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      trigger: { kind: 'turbo-affected', pkg: '@vers/keys' },
    },
    {
      alwaysOn: true,
      app: 'vers-service-game-replay',
      configDir: 'services/replay',
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      trigger: { kind: 'turbo-affected', pkg: '@vers/replay' },
    },
    {
      alwaysOn: true,
      app: 'vers-app-web',
      buildArgsFromEnv: ['VITE_SENTRY_DSN', 'VITE_SIM_ENGINE_HASH', 'VITE_UMAMI_WEBSITE_ID'],
      configDir: 'apps/web',

      // the probes below call both services, and a service with a file is down while Fly replaces its
      // one machine. The features service itself ships after the game.
      deployAfter: 'vers-service-features',
      dockerfile: 'apps/web/Dockerfile',
      exposure: 'public',

      // The anonymous RPC probe must round-trip the contract's typed UNAUTHORIZED through
      // app-web → flycast → service-avatar, which no /health check can see. The browser proxy
      // forwards only the services browser code calls, so the probe targets one of them.
      probes: [
        { expectStatus: 200, kind: 'http', url: 'https://vers-app-web.fly.dev/health' },
        {
          body: { json: {} },
          expect: (body) => rpcUnauthorizedReply.safeParse(body).success,
          kind: 'json-post',
          url: 'https://vers-app-web.fly.dev/api/rpc/avatar/getAvatars',
        },

        // the service itself refuses a call with no token, and the web server answers 404 for a
        // service that it has no address for
        {
          expectStatus: 401,
          kind: 'http',
          method: 'POST',
          url: 'https://vers-app-web.fly.dev/api/game/listAvatars',
        },
        {
          expectStatus: 401,
          kind: 'http',
          method: 'POST',
          url: 'https://vers-app-web.fly.dev/api/features/callFeature',
        },

        // the landing page measured 0.83; 0.6 leaves room for run-to-run variance while still
        // catching a regression that halves the score
        {
          kind: 'lighthouse',
          minPerformanceScore: 0.6,
          url: 'https://vers-app-web.fly.dev/',
        },
      ],
      trigger: { kind: 'turbo-affected', pkg: '@vers/web' },
    },
    {
      alwaysOn: true,
      app: 'vers-bugsink',
      configDir: 'apps/bugsink',
      dockerfile: 'apps/bugsink/Dockerfile',
      exposure: 'public',
      probes: [
        { expectStatus: 200, kind: 'http', url: 'https://vers-bugsink.fly.dev/health/ready' },
      ],
      trigger: { globs: ['apps/bugsink/**', '.dockerignore'], kind: 'paths' },
    },
    {
      alwaysOn: true,
      app: 'vers-umami',
      configDir: 'apps/umami',
      exposure: 'public',
      probes: [
        { expectStatus: 200, kind: 'http', url: 'https://vers-umami.fly.dev/api/heartbeat' },
      ],
      trigger: { globs: ['apps/umami/**'], kind: 'paths' },
    },
  ],
});

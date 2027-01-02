import { defineDeployManifest } from '@vers/scripts';

export default defineDeployManifest({
  // Staleness compares HEAD against the `GIT_SHA` each deploy stamps into machine env, so a
  // skipped or cancelled rollout self-heals on the next push.
  apps: [
    {
      app: 'vers-service-accounts',
      configDir: 'services/accounts',
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      trigger: { kind: 'turbo-affected', pkg: '@vers/accounts' },
    },
    {
      app: 'vers-service-game',
      configDir: 'services/game',
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      trigger: { kind: 'turbo-affected', pkg: '@vers/game' },
    },
    {
      app: 'vers-service-features',
      configDir: 'services/features',

      // the game refuses a feature that its own list lacks, so its list ships before the feature
      deployAfter: ['vers-service-game'],
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      trigger: { kind: 'turbo-affected', pkg: '@vers/features' },
    },
    {
      app: 'vers-service-game-keys',
      configDir: 'services/keys',
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      trigger: { kind: 'turbo-affected', pkg: '@vers/keys' },
    },
    {
      app: 'vers-service-game-replay',
      configDir: 'services/replay',
      dockerfile: 'services/Dockerfile',
      exposure: 'flycast',
      trigger: { kind: 'turbo-affected', pkg: '@vers/replay' },
    },
    {
      app: 'vers-app-web',
      buildArgsFromEnv: ['VITE_SENTRY_DSN', 'VITE_UMAMI_WEBSITE_ID'],
      configDir: 'apps/web',

      // the probes below call both services, and a service with a file is down while Fly replaces its
      // one machine
      deployAfter: ['vers-service-game', 'vers-service-features'],
      dockerfile: 'apps/web/Dockerfile',
      exposure: 'public',

      probes: [
        { expectStatus: 200, kind: 'http', url: 'https://vers-app-web.fly.dev/health' },
        { expectStatus: 200, kind: 'http', url: 'https://vers-app-web.fly.dev/play' },

        // the service itself refuses a call with no token, and the web server answers 503 for a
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

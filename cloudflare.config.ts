import { bindings, defineConfig, triggers } from 'cf/config';

/**
 * Three deliberately separated modes:
 * - development: local D1 emulator; never attaches to a remote database.
 * - staging: isolated staging Worker and staging D1, remote only in explicit staging mode.
 * - production: production Worker and production D1, remote only for deploy/build operations.
 *
 * The staging D1 UUID is a resource identifier, not a secret, so its known ID is
 * kept here as a safe default. An environment variable can override it.
 * Production credentials/IDs remain local configuration; secrets use
 * `cf workers secrets update`.
 */
export default defineConfig(({ mode, isPreview }) => {
  const environment = mode === 'staging'
    ? 'staging'
    : mode === 'development' || mode === 'test'
      ? 'development'
      : 'production';

  const settings = {
    development: {
      workerName: 'the-essay-shelf-development',
      databaseName: 'tes-development',
      databaseId: process.env.TES_DEVELOPMENT_D1_DATABASE_ID,
      publicBaseUrl: process.env.PUBLIC_BASE_URL ?? 'http://127.0.0.1:4321',
      indexing: 'false',
      vectorizeIndexName: undefined,
    },
    staging: {
      workerName: 'the-essay-shelf-staging',
      databaseName: 'tes-staging',
      databaseId: process.env.TES_STAGING_D1_DATABASE_ID ?? 'b1c41bcd-9cac-4096-850a-6de6a8c613f4',
      publicBaseUrl: process.env.PUBLIC_BASE_URL ?? 'https://the-essay-shelf-staging.abelsamuel835.workers.dev',
      indexing: 'false',
      vectorizeIndexName: 'tes-essay-matching-staging',
    },
    production: {
      workerName: 'the-essay-shelf',
      databaseName: 'tes-production',
      databaseId: process.env.TES_PRODUCTION_D1_DATABASE_ID,
      publicBaseUrl: process.env.PUBLIC_BASE_URL ?? 'https://theessayshelf.org',
      indexing: 'true',
      vectorizeIndexName: 'tes-essay-matching-production',
    },
  }[environment];

  // Workers AI and Vectorize have no local simulators. Keep ordinary development
  // isolated from account resources; staging opts into remote bindings explicitly.
  const matchingBindings = !isPreview && settings.vectorizeIndexName
    ? {
        AI: bindings.ai({ dev: { remote: environment !== 'development' } }),
        ESSAY_VECTORS: bindings.vectorize({
          name: settings.vectorizeIndexName,
          dev: { remote: environment !== 'development' },
        }),
      }
    : {};

  const rateLimitBindings = !isPreview && environment !== 'development'
    ? {
        SUBMISSION_RATE_LIMITER: bindings.rateLimit({
          namespace: '867530901',
          simple: { limit: 3, period: 60 },
          scope: 'global',
        }),
        MATCHING_RATE_LIMITER: bindings.rateLimit({
          namespace: '867530902',
          simple: { limit: 6, period: 60 },
          scope: 'global',
        }),
      }
    : {};

  return {
    worker: {
      name: settings.workerName,
      compatibilityDate: '2026-12-20',
      // Indexing is intentionally scheduled only in isolated staging.
      triggers: environment === 'staging' && !isPreview
        ? [triggers.scheduled({ schedule: '*/5 * * * *' })]
        : [],
      env: {
        DB: bindings.d1({
          ...(settings.databaseId ? { id: settings.databaseId } : {}),
          name: settings.databaseName,
          // Only an explicit staging dev session may connect to the staging DB.
          // Development stays local; production is never used by `cf dev` by default.
          dev: { remote: environment === 'staging' },
        }),
        PUBLIC_BASE_URL: bindings.text(settings.publicBaseUrl),
        PUBLIC_INDEXING_ENABLED: bindings.text(settings.indexing),
        // Keep matching closed until the remote indexes and initial corpus are verified.
        ESSAY_MATCHING_ENABLED: bindings.text('false'),
        // Background embedding may run in staging without opening reader matching.
        ESSAY_EMBEDDING_ENABLED: bindings.text(environment === 'staging' ? 'true' : 'false'),
        ...matchingBindings,
        ...rateLimitBindings,
        RATE_LIMIT_REQUIRED: bindings.text(environment !== 'development' && !isPreview ? 'true' : 'false'),
        ACCESS_TEAM_DOMAIN: bindings.text(process.env.ACCESS_TEAM_DOMAIN ?? 'https://REPLACE_WITH_TEAM.cloudflareaccess.com'),
        ACCESS_AUD: bindings.text(process.env.ACCESS_AUD ?? 'REPLACE_WITH_ACCESS_APPLICATION_AUD'),
        TURNSTILE_SITE_KEY: bindings.text(process.env.TURNSTILE_SITE_KEY ?? ''),
        EMAIL_FROM: bindings.text(process.env.EMAIL_FROM ?? 'The Essay Shelf <hello@theessayshelf.org>'),
      },
      observability: { enabled: true },
    },
  };
});

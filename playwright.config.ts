import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const DB_PORT = 54399;

/**
 * End-to-end tests run the real app against a fresh embedded Postgres with every migration applied.
 * Staff sign in through the local developer sign-in, which only works against a local database and
 * never on Vercel. Everything else — RLS, sessions, tokens, submission — is the production code path.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: ".local/playwright-report" }]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1360, height: 900 } } },
  ],
  webServer: [
    {
      command: `node scripts/db/local-server.mjs --memory --port ${DB_PORT}`,
      port: DB_PORT,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      // A production build: realistic and fast. Local developer sign-in is allowed here only because
      // the test-only flag below is set and the database is on localhost.
      command: `npx next build && npx next start --port ${PORT}`,
      url: `http://localhost:${PORT}/`,
      reuseExistingServer: false,
      timeout: 600_000,
      env: {
        DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${DB_PORT}/postgres`,
        DATABASE_POOL_MAX: "1",
        APP_BASE_URL: `http://localhost:${PORT}`,
        INVITATION_TOKEN_PEPPER: "e2e-pepper-e2e-pepper-e2e-pepper-000001",
        TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"),
        CRON_SECRET: "e2e-cron-secret-e2e-cron-secret-0000001",
        DIRECTORY_ENCRYPTION_KEY: Buffer.alloc(32, 11).toString("base64"),
        LOCAL_DEV_AUTH: "enabled",
        ALLOW_LOCAL_DEV_AUTH_IN_PROD_BUILD: "test-only",
        NEXT_PUBLIC_SUPABASE_URL: "",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
        RESEND_API_KEY: "",
      },
    },
  ],
});

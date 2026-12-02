import { inject } from "vitest";

// Test-only secrets. Never use these values anywhere else.
process.env.DATABASE_URL = inject("databaseUrl");
process.env.DATABASE_POOL_MAX = "1"; // PGlite serves one session at a time
process.env.APP_BASE_URL = "http://localhost:3000";
process.env.INVITATION_TOKEN_PEPPER = "test-pepper-test-pepper-test-pepper-0001";
process.env.TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.CRON_SECRET = "test-cron-secret-test-cron-secret-000001";
process.env.DIRECTORY_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
process.env.LOCAL_DEV_AUTH = "disabled";
delete process.env.RESEND_API_KEY;

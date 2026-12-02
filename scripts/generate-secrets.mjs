// Prints fresh random values for the app's secrets. Paste them into .env.local or Vercel env vars.
import { randomBytes } from "node:crypto";
console.log(`INVITATION_TOKEN_PEPPER=${randomBytes(48).toString("base64url")}`);
console.log(`TOKEN_ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`);
console.log(`CRON_SECRET=${randomBytes(48).toString("base64url")}`);
console.log(`DIRECTORY_ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`);

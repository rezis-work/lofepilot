import { EnvValidationError } from '@lifepilot/config';
import { migrateDatabase } from './db/migrate.js';

/**
 * Fly release command for the api image. It applies drizzle/ and exits.
 * It does not start the HTTP server, and it does not load the OTel register
 * hook, so an unset exporter stays unset. Error text is redacted the same way
 * as scripts/fail.ts.
 */
try {
  await migrateDatabase();
  console.log('migrations applied');
} catch (error) {
  if (error instanceof EnvValidationError) {
    console.error(error.message);
  } else {
    const text = error instanceof Error ? (error.stack ?? error.message) : String(error);
    console.error(
      text
        .replace(/postgres(?:ql)?:\/\/\S+/gi, 'postgres://[redacted]')
        .replace(/eyJ[A-Za-z0-9+/=_-]{20,}/g, '[redacted]')
        .replace(/sig_[A-Za-z0-9]+/g, '[redacted-signing-key]'),
    );
  }
  process.exit(1);
}

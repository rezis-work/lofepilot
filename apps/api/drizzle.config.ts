import { defineConfig } from 'drizzle-kit';

const localUrl = 'postgres://lifepilot:lifepilot@localhost:5432/lifepilot';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: '../../drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env['DATABASE_URL'] ?? localUrl,
  },
});

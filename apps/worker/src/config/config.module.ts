import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { parseWorkerEnv } from './env.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // main.ts already merged the repo-root .env. Tests must not read a developer file.
      ignoreEnvFile: true,
      validate: (config: Record<string, unknown>) => ({ ...parseWorkerEnv(stringEnv(config)) }),
    }),
  ],
})
export class AppConfigModule {}

function stringEnv(config: Record<string, unknown>): NodeJS.ProcessEnv {
  const source: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(config)) {
    if (typeof value === 'string') {
      source[key] = value;
    }
  }
  return source;
}

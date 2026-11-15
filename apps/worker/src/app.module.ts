import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module.js';
import { HealthModule } from './health/health.module.js';
import { JobsModule } from './jobs/jobs.module.js';

@Module({
  imports: [AppConfigModule, HealthModule, JobsModule],
})
export class AppModule {}

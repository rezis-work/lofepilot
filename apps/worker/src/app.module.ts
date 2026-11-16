import { Module } from '@nestjs/common';
import { HttpModule } from './common/http/http.module.js';
import { AppConfigModule } from './config/config.module.js';
import { HealthModule } from './health/health.module.js';
import { JobsModule } from './jobs/jobs.module.js';

@Module({
  imports: [AppConfigModule, HttpModule, HealthModule, JobsModule],
})
export class AppModule {}

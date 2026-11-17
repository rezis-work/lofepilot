import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { RequestLogRegistrar } from '../../observability/request-log.js';
import { ProblemDetailsFilter } from './problem-details.filter.js';
import { RequestIdInterceptor } from './request-id.interceptor.js';

@Module({
  providers: [
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
    { provide: APP_INTERCEPTOR, useClass: RequestIdInterceptor },
    RequestLogRegistrar,
  ],
})
export class HttpModule {}

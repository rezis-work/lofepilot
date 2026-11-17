import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthCheckService } from '@nestjs/terminus';
import { healthResponse, type HealthResponse } from '@lifepilot/shared';
import { ReadinessService, readinessFailureDetail } from '../observability/readiness.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly readiness: ReadinessService,
  ) {}

  @Get()
  @ApiOperation({
    operationId: 'getHealth',
    summary: 'Process liveness',
    description:
      'Reports that the API process is up. It does not check Postgres or Redis. /health/live is the same check.',
  })
  @ApiOkResponse({ description: 'The process is up.' })
  getHealth(): HealthResponse {
    return healthResponse('api');
  }

  @Get('live')
  @ApiOperation({
    operationId: 'getLiveness',
    summary: 'Process liveness',
    description: 'Same payload as GET /health. It does not check Postgres or Redis.',
  })
  @ApiOkResponse({ description: 'The process is up.' })
  getLiveness(): HealthResponse {
    return healthResponse('api');
  }

  @Get('ready')
  @ApiOperation({
    operationId: 'getReadiness',
    summary: 'Dependency readiness',
    description:
      'Pings Postgres and Redis. Failure is application/problem+json and does not include connection strings or tokens.',
  })
  @ApiOkResponse({ description: 'Postgres and Redis answered.' })
  async getReadiness(): Promise<HealthResponse> {
    try {
      await this.health.check([() => this.readiness.postgres(), () => this.readiness.redis()]);
    } catch (error) {
      throw new ServiceUnavailableException(readinessFailureDetail(error));
    }
    return healthResponse('api');
  }
}

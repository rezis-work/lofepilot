import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { HealthCheckService } from '@nestjs/terminus';
import { healthResponse, type HealthResponse } from '@lifepilot/shared';
import { ReadinessService, readinessFailureDetail } from '@lifepilot/api/observability';

@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly readiness: ReadinessService,
  ) {}

  @Get()
  getHealth(): HealthResponse {
    return healthResponse('worker');
  }

  @Get('live')
  getLiveness(): HealthResponse {
    return healthResponse('worker');
  }

  @Get('ready')
  async getReadiness(): Promise<HealthResponse> {
    try {
      await this.health.check([() => this.readiness.postgres(), () => this.readiness.redis()]);
    } catch (error) {
      throw new ServiceUnavailableException(readinessFailureDetail(error));
    }
    return healthResponse('worker');
  }
}

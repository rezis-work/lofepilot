import { Controller, Get } from '@nestjs/common';
import { healthResponse, type HealthResponse } from '@lifepilot/shared';

@Controller()
export class HealthController {
  @Get('health')
  getHealth(): HealthResponse {
    return healthResponse('worker');
  }
}

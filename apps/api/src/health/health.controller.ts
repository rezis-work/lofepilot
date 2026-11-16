import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { healthResponse, type HealthResponse } from '@lifepilot/shared';

@ApiTags('health')
@Controller()
export class HealthController {
  @Get('health')
  @ApiOperation({
    operationId: 'getHealth',
    summary: 'Process liveness',
    description:
      'Reports that the API process is up. It does not check Postgres or other dependencies.',
  })
  @ApiOkResponse({ description: 'The process is up.' })
  getHealth(): HealthResponse {
    return healthResponse('api');
  }
}

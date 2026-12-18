import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthResponse, TTPS_PLATFORM, healthResponseSchema } from '@ttps/shared';
import { Public } from '../auth/decorators';
import { ReadinessService } from './readiness.service';

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(
    @Inject(ReadinessService)
    private readonly readinessService: ReadinessService
  ) {}

  @Get()
  @ApiOperation({ summary: 'Service and backing infrastructure health check' })
  @ApiOkResponse({ description: 'API service health payload' })
  async getHealth(): Promise<HealthResponse> {
    const services = await this.readinessService.checkServices();
    const isDegraded = services.database === 'down' || services.redis === 'down';

    return healthResponseSchema.parse({
      status: isDegraded ? 'degraded' : 'ok',
      service: 'ttps-api',
      phase: TTPS_PLATFORM.activePhase,
      timestamp: new Date().toISOString(),
      services,
    });
  }
}

import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { HealthController } from './health.controller';
import { ReadinessService } from './readiness.service';

describe('HealthController', () => {
  it('returns ok when configured services are up', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: ReadinessService,
          useValue: {
            checkServices: async () => ({ database: 'up', redis: 'up' }),
          },
        },
      ],
    }).compile();

    const controller = moduleRef.get(HealthController);
    const result = await controller.getHealth();

    expect(result.status).toBe('ok');
    expect(result.service).toBe('ttps-api');
    expect(result.phase).toBe(1);
    expect(result.services).toEqual({ database: 'up', redis: 'up' });
  });

  it('returns degraded when a configured service is down', async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: ReadinessService,
          useValue: {
            checkServices: async () => ({ database: 'up', redis: 'down' }),
          },
        },
      ],
    }).compile();

    const controller = moduleRef.get(HealthController);
    const result = await controller.getHealth();

    expect(result.status).toBe('degraded');
    expect(result.services).toEqual({ database: 'up', redis: 'down' });
  });
});

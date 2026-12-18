import { z } from 'zod';

export const healthStatusSchema = z.enum(['ok', 'degraded']);
export const serviceHealthStatusSchema = z.enum(['up', 'down', 'not_configured']);

export const healthResponseSchema = z.object({
  status: healthStatusSchema,
  service: z.string().min(1),
  phase: z.number().int().positive(),
  timestamp: z.string(),
  services: z
    .object({
      database: serviceHealthStatusSchema,
      redis: serviceHealthStatusSchema,
    })
    .optional(),
});

export type ServiceHealthStatus = z.infer<typeof serviceHealthStatusSchema>;
export type HealthResponse = z.infer<typeof healthResponseSchema>;

import { z } from 'zod';

export const serviceNameSchema = z.enum(['api', 'worker']);

export type ServiceName = z.infer<typeof serviceNameSchema>;

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: serviceNameSchema,
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export function healthResponse(service: ServiceName): HealthResponse {
  return healthResponseSchema.parse({ status: 'ok', service });
}

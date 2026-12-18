import { NextResponse } from 'next/server';
import { TTPS_PLATFORM, healthResponseSchema } from '@ttps/shared';

export function GET() {
  const payload = healthResponseSchema.parse({
    status: 'ok',
    service: 'ttps-portal',
    phase: TTPS_PLATFORM.activePhase,
    timestamp: new Date().toISOString(),
  });

  return NextResponse.json(payload);
}

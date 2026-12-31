import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';

function toIsoDate(value: Date | string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      throw new BadRequestException(`Invalid date format: ${value}`);
    }
    return trimmed;
  }
  return value.toISOString().slice(0, 10);
}

export async function releaseGroupSlotsTx(
  tx: Prisma.TransactionClient,
  groupProgramRequestId: string,
): Promise<{ releasedCount: number }> {
  const groupSlots = await tx.groupProgramSlot.findMany({
    where: { groupProgramRequestId },
    select: {
      id: true,
      slotId: true,
      farmId: true,
      slotDate: true,
    },
    orderBy: [{ slotDate: 'asc' }, { slotId: 'asc' }],
  });

  if (groupSlots.length === 0) {
    return { releasedCount: 0 };
  }

  const farmId = groupSlots[0]!.farmId;
  const uniqueSortedDates = [...new Set(groupSlots.map((gs) => toIsoDate(gs.slotDate)))].sort();
  for (const dateIso of uniqueSortedDates) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`farmdate:${farmId}:${dateIso}`}))`;
  }

  let releasedCount = 0;

  for (const gs of groupSlots) {
    const claimedRows = await tx.$queryRaw<Array<{ id: string; reserved_seats: number }>>`
      WITH target AS (
        SELECT id, reserved_seats
        FROM group_program_slots
        WHERE id = ${gs.id}::uuid
          AND reserved_seats > 0
        FOR UPDATE
      )
      UPDATE group_program_slots g
      SET reserved_seats = 0
      FROM target t
      WHERE g.id = t.id
      RETURNING t.id, t.reserved_seats
    `;

    if (claimedRows.length === 0) {
      continue;
    }

    const seatsToRelease = claimedRows[0]!.reserved_seats;

    await tx.$executeRaw`
      UPDATE availability_slots
      SET
        booked_seats = GREATEST(0, booked_seats - ${seatsToRelease}),
        status = CASE
          WHEN status = 'FULL'::"SlotStatus"
            AND GREATEST(0, booked_seats - ${seatsToRelease}) < total_capacity
          THEN 'OPEN'::"SlotStatus"
          ELSE status
        END,
        updated_at = NOW()
      WHERE id = ${gs.slotId}::uuid
    `;

    releasedCount += 1;
  }

  return { releasedCount };
}

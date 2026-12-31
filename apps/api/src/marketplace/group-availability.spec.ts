import 'reflect-metadata';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '../../generated/prisma/client';
import type { BookingExpiryService } from './booking-expiry.service';
import { GroupAvailabilityService } from './group-availability.service';

describe('GroupAvailabilityService (unit)', () => {
  const mockExpiryService = {
    expireStalePendingBookingsInTx: vi.fn().mockResolvedValue(0),
    expireNoShowArrivalReservationsInTx: vi.fn().mockResolvedValue(0),
  } as unknown as BookingExpiryService;
  const service = new GroupAvailabilityService(mockExpiryService);

  it('computes server-side 72-hour quote expiry', () => {
    const issuedAt = new Date('2026-12-18T08:30:00.000Z');
    expect(service.computeQuoteExpiresAt(issuedAt).toISOString()).toBe('2026-12-21T08:30:00.000Z');
  });

  it('rejects empty or reversed date ranges and empty slot lists', async () => {
    const mockTx = {} as unknown as Prisma.TransactionClient;

    await expect(
      service.validateGroupSlotsForRange(mockTx, {
        farmId: 'farm-1',
        preferredStartDate: '2026-12-22',
        preferredEndDate: '2026-12-20',
        estimatedGuests: 10,
        slotIds: ['slot-1'],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.validateGroupSlotsForRange(mockTx, {
        farmId: 'farm-1',
        preferredStartDate: '2026-12-20',
        preferredEndDate: '2026-12-20',
        estimatedGuests: 10,
        slotIds: [],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects missing date coverage across a multi-day range', async () => {
    const mockTx = {
      availabilitySlot: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'slot-1',
            experienceId: 'exp-1',
            slotDate: new Date('2026-12-20T00:00:00.000Z'),
            totalCapacity: 30,
            bookedSeats: 0,
            status: 'OPEN',
            experience: { id: 'exp-1', farmId: 'farm-1', isActive: true },
          },
        ]),
      },
      booking: {
        findFirst: vi.fn(),
      },
    } as unknown as Prisma.TransactionClient;

    await expect(
      service.validateGroupSlotsForRange(mockTx, {
        farmId: 'farm-1',
        preferredStartDate: '2026-12-20',
        preferredEndDate: '2026-12-21',
        estimatedGuests: 15,
        slotIds: ['slot-1'],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects slots with insufficient remaining capacity', async () => {
    const mockTx = {
      availabilitySlot: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'slot-1',
            experienceId: 'exp-1',
            slotDate: new Date('2026-12-20T00:00:00.000Z'),
            totalCapacity: 20,
            bookedSeats: 8,
            status: 'OPEN',
            experience: { id: 'exp-1', farmId: 'farm-1', isActive: true },
          },
        ]),
      },
      booking: {
        findFirst: vi.fn(),
      },
    } as unknown as Prisma.TransactionClient;

    await expect(
      service.validateGroupSlotsForRange(mockTx, {
        farmId: 'farm-1',
        preferredStartDate: '2026-12-20',
        preferredEndDate: '2026-12-20',
        estimatedGuests: 15,
        slotIds: ['slot-1'],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects validation when an active booking (including ARRIVAL_RESERVED) exists on the date', async () => {
    const findFirst = vi.fn().mockResolvedValue({
      id: 'booking-1',
      slotDate: new Date('2026-12-20T00:00:00.000Z'),
      status: 'ARRIVAL_RESERVED',
    });
    const mockTx = {
      availabilitySlot: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'slot-1',
            experienceId: 'exp-1',
            slotDate: new Date('2026-12-20T00:00:00.000Z'),
            totalCapacity: 30,
            bookedSeats: 2,
            status: 'OPEN',
            experience: { id: 'exp-1', farmId: 'farm-1', isActive: true },
          },
        ]),
      },
      booking: {
        findFirst,
      },
    } as unknown as Prisma.TransactionClient;

    await expect(
      service.validateGroupSlotsForRange(mockTx, {
        farmId: 'farm-1',
        preferredStartDate: '2026-12-20',
        preferredEndDate: '2026-12-20',
        estimatedGuests: 15,
        slotIds: ['slot-1'],
      }),
    ).rejects.toThrow(ConflictException);

    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: expect.arrayContaining([
            { status: { in: ['ARRIVAL_RESERVED', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } },
          ]),
        }),
      }),
    );
  });
});

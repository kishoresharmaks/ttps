import { Inject, Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface ResolvedDddp {
  dddpProfileId: string;
  dddpUserId: string;
  districtId: string;
  source: 'DISTRICT_MAPPING' | 'PRIMARY_PROFILE';
}

@Injectable()
export class DistrictAllocationService {
  constructor(@Inject(PrismaService) private readonly prismaService: PrismaService) {}

  /**
   * Returns all district IDs this DDDP is authorized to access:
   * - All active DistrictDDDPAssignment districts (multi-district support)
   * - Plus the DDDP's primary DDDPProfile.districtId (backward compatibility)
   */
  async getDddpAuthorizedDistrictIds(
    prisma: PrismaClient | Prisma.TransactionClient,
    userId: string
  ): Promise<{ dddpProfileId: string | null; districtIds: string[]; isActive: boolean }> {
    const profile = await prisma.dDDPProfile.findUnique({
      where: { userId },
      select: { id: true, districtId: true, status: true },
    });

    if (!profile) {
      return { dddpProfileId: null, districtIds: [], isActive: false };
    }

    if (profile.status !== 'ACTIVE') {
      return { dddpProfileId: profile.id, districtIds: [], isActive: false };
    }

    const now = new Date();
    const mappings = await prisma.districtDDDPAssignment.findMany({
      where: {
        dddpProfileId: profile.id,
        status: 'ACTIVE',
        effectiveFrom: { lte: now },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
      },
      select: { districtId: true },
    });

    const districtSet = new Set<string>([profile.districtId]);
    for (const m of mappings) {
      districtSet.add(m.districtId);
    }

    return {
      dddpProfileId: profile.id,
      districtIds: Array.from(districtSet),
      isActive: true,
    };
  }

  /**
   * Automatically resolves the active DDDP for a given district.
   * Priority:
   *  1. Active DistrictDDDPAssignment rows (effectiveFrom <= now, effectiveTo null or >= now)
   *     with active DDDPProfile and active User.
   *  2. Fallback to active DDDPProfile whose primary districtId matches.
   *
   * When multiple DDDPs are active for the same district, picks the one with the
   * fewest active pending verifications (deterministic tie-break by earliest assignment).
   */
  async resolveActiveDddpForDistrict(
    tx: Prisma.TransactionClient | PrismaClient,
    districtId: string
  ): Promise<ResolvedDddp | null> {
    const now = new Date();

    const explicitMappings = await tx.districtDDDPAssignment.findMany({
      where: {
        districtId,
        status: 'ACTIVE',
        effectiveFrom: { lte: now },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
        dddpProfile: {
          status: 'ACTIVE',
          user: { status: 'ACTIVE' },
        },
      },
      orderBy: [{ effectiveFrom: 'asc' }, { createdAt: 'asc' }],
      select: {
        dddpProfileId: true,
        dddpUserId: true,
        districtId: true,
      },
    });

    const candidates: ResolvedDddp[] = explicitMappings.map((m) => ({
      dddpProfileId: m.dddpProfileId,
      dddpUserId: m.dddpUserId,
      districtId: m.districtId,
      source: 'DISTRICT_MAPPING',
    }));

    if (candidates.length === 0) {
      const profiles = await tx.dDDPProfile.findMany({
        where: {
          districtId,
          status: 'ACTIVE',
          user: { status: 'ACTIVE' },
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true, userId: true, districtId: true },
      });

      for (const p of profiles) {
        candidates.push({
          dddpProfileId: p.id,
          dddpUserId: p.userId,
          districtId: p.districtId,
          source: 'PRIMARY_PROFILE',
        });
      }
    }

    if (candidates.length === 0) {
      return null;
    }

    if (candidates.length === 1) {
      return candidates[0] ?? null;
    }

    // Load-balance across multiple active DDDPs in the same district
    const profileIds = candidates.map((c) => c.dddpProfileId);
    const activeLoads = await tx.farmVerification.groupBy({
      by: ['assignedDddpProfileId'],
      where: {
        assignedDddpProfileId: { in: profileIds },
        status: {
          in: [
            'PENDING_DDDP_VERIFICATION',
            'INSPECTION_SCHEDULED',
            'INSPECTION_IN_PROGRESS',
            'PENDING_REINSPECTION',
          ],
        },
      },
      _count: { _all: true },
    });

    const loadMap = new Map<string, number>();
    for (const row of activeLoads) {
      if (row.assignedDddpProfileId) {
        loadMap.set(row.assignedDddpProfileId, row._count._all);
      }
    }

    let best = candidates[0]!;
    let bestLoad = loadMap.get(best.dddpProfileId) ?? 0;

    for (const candidate of candidates.slice(1)) {
      const load = loadMap.get(candidate.dddpProfileId) ?? 0;
      if (load < bestLoad) {
        best = candidate;
        bestLoad = load;
      }
    }

    return best;
  }

  /**
   * Automatically allocates a farm verification record to the resolved district DDDP.
   * If no active DDDP exists in the district, places the farm in UNASSIGNED_DDDP status.
   */
  async syncFarmVerificationAssignment(
    tx: Prisma.TransactionClient,
    params: {
      farmId: string;
      districtId: string;
      actorUserId: string;
      actorRole: string;
      isReinspection?: boolean;
      reason?: string;
    }
  ): Promise<{
    verification: Prisma.FarmVerificationGetPayload<Record<string, never>>;
    resolved: ResolvedDddp | null;
    status: 'PENDING_DDDP_VERIFICATION' | 'UNASSIGNED_DDDP' | 'PENDING_REINSPECTION';
  }> {
    const resolved = await this.resolveActiveDddpForDistrict(tx, params.districtId);
    const now = new Date();
    const targetStatus = !resolved
      ? 'UNASSIGNED_DDDP'
      : params.isReinspection
        ? 'PENDING_REINSPECTION'
        : 'PENDING_DDDP_VERIFICATION';

    const existing = await tx.farmVerification.findUnique({
      where: { farmId: params.farmId },
    });

    const verification = existing
      ? await tx.farmVerification.update({
          where: { id: existing.id },
          data: {
            districtId: params.districtId,
            status: targetStatus,
            submittedAt: existing.submittedAt ?? now,
            assignedDddpProfileId: resolved?.dddpProfileId ?? null,
            assignedDddpUserId: resolved?.dddpUserId ?? null,
            assignedAt: resolved ? now : null,
            ...(params.isReinspection ? { reinspectionCount: { increment: 1 } } : {}),
          },
        })
      : await tx.farmVerification.create({
          data: {
            farmId: params.farmId,
            districtId: params.districtId,
            status: targetStatus,
            submittedAt: now,
            assignedDddpProfileId: resolved?.dddpProfileId ?? null,
            assignedDddpUserId: resolved?.dddpUserId ?? null,
            assignedAt: resolved ? now : null,
          },
        });

    // Keep legacy FarmDDDPAssignment table in sync when primary profile district matches
    if (resolved) {
      const dddpProfile = await tx.dDDPProfile.findUnique({
        where: { id: resolved.dddpProfileId },
        select: { districtId: true },
      });
      if (dddpProfile?.districtId === params.districtId) {
        const currentActive = await tx.farmDDDPAssignment.findFirst({
          where: { farmId: params.farmId, isActive: true },
        });
        if (!currentActive) {
          await tx.farmDDDPAssignment.create({
            data: {
              farmId: params.farmId,
              dddpProfileId: resolved.dddpProfileId,
              districtId: params.districtId,
              assignedById: params.actorUserId,
              isActive: true,
            },
          });
        } else if (currentActive.dddpProfileId !== resolved.dddpProfileId) {
          await tx.farmDDDPAssignment.update({
            where: { id: currentActive.id },
            data: {
              isActive: false,
              endedAt: now,
              endedById: params.actorUserId,
              endReason: params.reason ?? 'Auto-reallocated via district DDDP mapping',
            },
          });
          await tx.farmDDDPAssignment.create({
            data: {
              farmId: params.farmId,
              dddpProfileId: resolved.dddpProfileId,
              districtId: params.districtId,
              assignedById: params.actorUserId,
              isActive: true,
            },
          });
        }
      }
    }

    await tx.farmVerificationHistory.create({
      data: {
        verificationId: verification.id,
        farmId: params.farmId,
        fromStatus: existing?.status ?? 'DRAFT',
        toStatus: targetStatus,
        actorUserId: params.actorUserId,
        actorRole: params.actorRole,
        action: resolved ? 'AUTO_DISTRICT_DDDP_ALLOCATED' : 'UNASSIGNED_NO_ACTIVE_DDDP',
        remarks:
          params.reason ??
          (resolved
            ? `Automatically assigned to district DDDP (${resolved.source})`
            : 'No active DDDP mapped to this district; placed in Admin Unassigned DDDP queue'),
        metadata: resolved
          ? { dddpProfileId: resolved.dddpProfileId, source: resolved.source }
          : undefined,
      },
    });

    return { verification, resolved, status: targetStatus };
  }

  /**
   * When a district DDDP mapping changes or a DDDP becomes inactive,
   * automatically re-allocate UNASSIGNED_DDDP farms in that district (or move
   * orphaned active verifications to a replacement DDDP / UNASSIGNED_DDDP).
   */
  async reconcileDistrictVerifications(
    tx: Prisma.TransactionClient,
    districtId: string,
    actorUserId: string,
    actorRole: string
  ): Promise<{ assigned: number; unassigned: number }> {
    const pendingVerifications = await tx.farmVerification.findMany({
      where: {
        districtId,
        status: {
          in: [
            'UNASSIGNED_DDDP',
            'PENDING_DDDP_VERIFICATION',
            'PENDING_REINSPECTION',
            'INSPECTION_SCHEDULED',
          ],
        },
      },
    });

    const resolved = await this.resolveActiveDddpForDistrict(tx, districtId);
    let assigned = 0;
    let unassigned = 0;

    for (const v of pendingVerifications) {
      if (v.status === 'UNASSIGNED_DDDP' && resolved) {
        await tx.farmVerification.update({
          where: { id: v.id },
          data: {
            status: 'PENDING_DDDP_VERIFICATION',
            assignedDddpProfileId: resolved.dddpProfileId,
            assignedDddpUserId: resolved.dddpUserId,
            assignedAt: new Date(),
          },
        });
        await tx.farmVerificationHistory.create({
          data: {
            verificationId: v.id,
            farmId: v.farmId,
            fromStatus: 'UNASSIGNED_DDDP',
            toStatus: 'PENDING_DDDP_VERIFICATION',
            actorUserId,
            actorRole,
            action: 'DISTRICT_MAPPING_AUTO_ASSIGNED',
            remarks: 'Automatically assigned after district DDDP mapping update',
            metadata: { dddpProfileId: resolved.dddpProfileId },
          },
        });
        assigned += 1;
      } else if (v.status !== 'UNASSIGNED_DDDP' && !resolved) {
        await tx.farmVerification.update({
          where: { id: v.id },
          data: {
            status: 'UNASSIGNED_DDDP',
            assignedDddpProfileId: null,
            assignedDddpUserId: null,
            assignedAt: null,
          },
        });
        await tx.farmVerificationHistory.create({
          data: {
            verificationId: v.id,
            farmId: v.farmId,
            fromStatus: v.status,
            toStatus: 'UNASSIGNED_DDDP',
            actorUserId,
            actorRole,
            action: 'DISTRICT_DDDP_BECAME_UNAVAILABLE',
            remarks: 'Moved to Unassigned DDDP queue because no active DDDP covers this district',
          },
        });
        unassigned += 1;
      }
    }

    return { assigned, unassigned };
  }
}

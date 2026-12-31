import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { EmailService } from '../notifications/email.adapter';
import { PrismaService } from '../prisma/prisma.service';

export interface NotificationDispatchInput {
  userIds: string[];
  eventType:
    | 'FARM_SUBMITTED'
    | 'INSPECTION_STARTED'
    | 'INSPECTION_SCHEDULED'
    | 'DDDP_APPROVED'
    | 'DDDP_REJECTED'
    | 'CORRECTION_REQUESTED'
    | 'REINSPECTION_REQUESTED'
    | 'ADMIN_APPROVED'
    | 'ADMIN_REJECTED'
    | 'ADMIN_CHANGES_REQUIRED'
    | 'FARM_PUBLISHED'
    | 'FARM_UNASSIGNED_DDDP';
  title: string;
  body: string;
  targetType?: string;
  targetId?: string;
  actionUrl?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class FarmVerificationNotificationsService {
  private readonly logger = new Logger(FarmVerificationNotificationsService.name);

  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(EmailService) private readonly emailService: EmailService
  ) {}

  async getActiveAdminUserIds(tx?: Prisma.TransactionClient): Promise<string[]> {
    const db = tx ?? this.prismaService.client;
    if (!db) return [];

    const admins = await db.user.findMany({
      where: {
        status: 'ACTIVE',
        userRoles: { some: { role: { code: 'ADMIN' } } },
      },
      select: { id: true },
    });
    return admins.map((a) => a.id);
  }

  async notify(input: NotificationDispatchInput, tx?: Prisma.TransactionClient): Promise<void> {
    const uniqueUserIds = Array.from(new Set(input.userIds.filter(Boolean)));
    if (uniqueUserIds.length === 0) return;

    const db = tx ?? this.prismaService.client;
    if (!db) return;

    try {
      await db.notification.createMany({
        data: uniqueUserIds.map((userId) => ({
          userId,
          eventType: input.eventType,
          title: input.title,
          body: input.body,
          targetType: input.targetType ?? 'Farm',
          targetId: input.targetId ?? null,
          actionUrl: input.actionUrl ?? null,
          metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
        })),
      });
    } catch (err) {
      this.logger.warn(
        `Failed to persist in-app notifications for ${input.eventType}: ${(err as Error).message}`
      );
    }

    // Best-effort email notification when email adapter is configured
    if (!tx) {
      void this.sendEmailBestEffort(uniqueUserIds, input);
    }
  }

  private async sendEmailBestEffort(
    userIds: string[],
    input: NotificationDispatchInput
  ): Promise<void> {
    const prisma = this.prismaService.client;
    if (!prisma || !this.emailService.isConfigured()) return;

    try {
      const users = await prisma.user.findMany({
        where: { id: { in: userIds }, email: { not: null }, status: 'ACTIVE' },
        select: { email: true, fullName: true },
      });

      for (const user of users) {
        if (!user.email) continue;
        // Swallow per-recipient failures so notification errors never break workflow transitions
        await this.emailService
          .sendVerificationWorkflowEmail?.({
            toEmail: user.email,
            toName: user.fullName,
            subject: `[TTPS] ${input.title}`,
            body: input.body,
            actionUrl: input.actionUrl,
          })
          .catch(() => {});
      }
    } catch {
      // Never throw on best-effort email
    }
  }
}

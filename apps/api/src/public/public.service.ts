import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AdminAnalyticsQuery, PublicFarmsQuery, RecordPublicAnalyticsEventRequest, todayInIndia } from '@ttps/shared';
import { Prisma, PrismaClient } from '../../generated/prisma/client';
import { paginateDateIdKeyset } from '../common/cursor-pagination';
import { FarmRankingService } from '../promotions/farm-ranking.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PublicService {
  constructor(
    @Inject(PrismaService) private readonly prismaService: PrismaService,
    @Inject(FarmRankingService) private readonly farmRankingService: FarmRankingService
  ) {}

  private requireDb(): PrismaClient {
    if (!this.prismaService.client) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }
    return this.prismaService.client;
  }

  async listPublicFarms(query: PublicFarmsQuery) {
    const prisma = this.requireDb();
    const andFilters: Prisma.FarmWhereInput[] = [
      { status: 'PUBLISHED' },
      { district: { state: 'LIVE' } },
    ];

    if (query.districtId) {
      andFilters.push({ districtId: query.districtId });
    }
    if (query.districtCode) {
      andFilters.push({ district: { code: query.districtCode } });
    }
    if (query.categoryCode) {
      andFilters.push({ categoryCode: query.categoryCode });
    }
    if (query.activityId || query.activityCode) {
      const tag = await prisma.referenceCatalogueItem.findFirst({
        where: {
          category: 'ACTIVITY_TAG',
          isActive: true,
          ...(query.activityId ? { id: query.activityId } : { code: query.activityCode }),
        },
        select: { labelEn: true, labelTa: true },
      });
      if (!tag) {
        andFilters.push({ id: '00000000-0000-0000-0000-000000000000' });
      } else {
        andFilters.push({
          activities: {
            some: {
              OR: [
                { nameEn: { equals: tag.labelEn, mode: 'insensitive' } },
                ...(tag.labelTa ? [{ nameTa: { equals: tag.labelTa, mode: 'insensitive' as const } }] : []),
              ],
            },
          },
        });
      }
    }
    if (query.city) {
      andFilters.push({ city: { contains: query.city, mode: 'insensitive' } });
    }
    if (query.hasDining !== undefined) {
      andFilters.push({ hasDining: query.hasDining });
    }
    if (query.hasFarmStay !== undefined) {
      andFilters.push({ hasFarmStay: query.hasFarmStay });
    }
    if (query.groupVisitSuitable !== undefined) {
      andFilters.push({ groupVisitSuitable: query.groupVisitSuitable });
    }
    if (query.search) {
      andFilters.push({
        OR: [
          { name: { contains: query.search, mode: 'insensitive' } },
          { nameTa: { contains: query.search, mode: 'insensitive' } },
          { city: { contains: query.search, mode: 'insensitive' } },
          { villageArea: { contains: query.search, mode: 'insensitive' } },
          { taluk: { contains: query.search, mode: 'insensitive' } },
          { description: { contains: query.search, mode: 'insensitive' } },
          { descriptionTa: { contains: query.search, mode: 'insensitive' } },
          { district: { nameEn: { contains: query.search, mode: 'insensitive' } } },
          { district: { nameTa: { contains: query.search, mode: 'insensitive' } } },
          { district: { code: { contains: query.search, mode: 'insensitive' } } },
          {
            activities: {
              some: {
                OR: [
                  { nameEn: { contains: query.search, mode: 'insensitive' } },
                  { nameTa: { contains: query.search, mode: 'insensitive' } },
                ],
              },
            },
          },
        ],
      });
    }

    const where: Prisma.FarmWhereInput = { AND: andFilters };
    const farmsPage = await paginateDateIdKeyset({
      cursor: query.cursor,
      direction: query.direction,
      page: query.page,
      limit: query.limit,
      sortOrder: 'desc',
      field: 'createdAt',
      baseWhere: where as Record<string, unknown>,
      findMany: ({ where: w, orderBy, take, skip }) =>
        prisma.farm.findMany({
          where: w as Prisma.FarmWhereInput,
          orderBy: orderBy as Prisma.FarmOrderByWithRelationInput[],
          take,
          skip,
          select: {
            id: true,
            slug: true,
            name: true,
            nameTa: true,
            city: true,
            districtId: true,
            villageArea: true,
            taluk: true,
            partnerType: true,
            partnerBrandName: true,
            categoryCode: true,
            approvedCapacity: true,
            hasDining: true,
            hasFarmStay: true,
            groupVisitSuitable: true,
            publishedAt: true,
            createdAt: true,
            district: {
              select: { id: true, code: true, nameEn: true, nameTa: true },
            },
            media: {
              where: { moderationStatus: 'APPROVED' },
              orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }],
              take: 1,
              select: { id: true, url: true, isCover: true },
            },
          },
        }),
      findFirst: ({ where: w }) =>
        prisma.farm.findFirst({ where: w as Prisma.FarmWhereInput, select: { id: true } }),
      ...(query.cursor ? {} : { count: ({ where: w }) => prisma.farm.count({ where: w as Prisma.FarmWhereInput }) }),
    });

    const items = farmsPage.items;
    const categoryCodes = Array.from(
      new Set(items.map((item) => item.categoryCode).filter((c): c is string => Boolean(c)))
    );
    const categoryItems =
      categoryCodes.length > 0
        ? await prisma.referenceCatalogueItem.findMany({
            where: { category: 'FARM_CATEGORY', code: { in: categoryCodes } },
            select: { code: true, labelEn: true, labelTa: true, imageUrl: true },
          })
        : [];
    const categoryByCode = new Map(categoryItems.map((c) => [c.code, c]));

    const farmIds = items.map((item) => item.id);
    const ratingGroups =
      farmIds.length > 0
        ? await prisma.bookingReview.groupBy({
            by: ['farmId'],
            where: { farmId: { in: farmIds }, moderationStatus: 'PUBLISHED' },
            _avg: { rating: true },
            _count: { _all: true },
          })
        : [];
    const ratingByFarmId = new Map(
      ratingGroups.map((row) => [
        row.farmId,
        {
          averageRating:
            row._count._all > 0 && row._avg.rating !== null
              ? Number(row._avg.rating.toFixed(1))
              : null,
          reviewCount: row._count._all,
        },
      ])
    );

    const enrichedItems = items.map((item) => {
      const ratingMeta = ratingByFarmId.get(item.id) ?? {
        averageRating: null,
        reviewCount: 0,
      };
      return {
        ...item,
        averageRating: ratingMeta.averageRating,
        reviewCount: ratingMeta.reviewCount,
        category: item.categoryCode ? (categoryByCode.get(item.categoryCode) ?? null) : null,
      };
    });

    if (query.sort === 'top_rated') {
      enrichedItems.sort((a, b) => {
        const ra = a.averageRating ?? -1;
        const rb = b.averageRating ?? -1;
        if (rb !== ra) return rb - ra;
        return b.reviewCount - a.reviewCount;
      });
    }

    const ranked = await this.farmRankingService.rankFarms(enrichedItems, {
      districtId: query.districtId,
      search: query.search,
      categoryCode: query.categoryCode,
      skipSponsored: query.sort === 'top_rated',
    });

    const finalItems =
      query.sort === 'top_rated'
        ? enrichedItems.map((item, idx) => ({
            ...item,
            isSponsored: false,
            sponsoredLabel: null as 'Promoted' | null,
            campaignId: null as string | null,
            placementType: 'ORGANIC' as const,
            searchPosition: idx + 1,
          }))
        : ranked.map((r) => ({
            ...r.item,
            isSponsored: r.isSponsored,
            sponsoredLabel: r.sponsoredLabel,
            campaignId: r.campaignId,
            placementType: r.placementType,
            searchPosition: r.searchPosition,
          }));

    return {
      items: finalItems,
      pagination: farmsPage.pagination,
    };
  }

  async getPublicFarmBySlug(slug: string) {
    const prisma = this.requireDb();
    const farm = await prisma.farm.findFirst({
      where: {
        slug,
        status: 'PUBLISHED',
        district: { state: 'LIVE' },
      },
      select: {
        id: true,
        slug: true,
        farmerUserId: true,
        name: true,
        nameTa: true,
        story: true,
        storyTa: true,
        description: true,
        descriptionTa: true,
        partnerType: true,
        partnerBrandName: true,
        categoryCode: true,
        address: true,
        villageArea: true,
        city: true,
        taluk: true,
        pincode: true,
        latitude: true,
        longitude: true,
        areaAcres: true,
        parkingInfo: true,
        vehicleCapacity: true,
        diningAreaInfo: true,
        bathroomCount: true,
        toiletCount: true,
        restingRoomCount: true,
        roadAccessInfo: true,
        carAccess: true,
        vanAccess: true,
        busAccess: true,
        groupVisitSuitable: true,
        hasDining: true,
        hasFarmStay: true,
        farmStaySummary: true,
        approvedCapacity: true,
        publicContactConsent: true,
        publicContactPhone: true,
        publicContactWhatsapp: true,
        publishedAt: true,
        district: {
          select: { id: true, code: true, nameEn: true, nameTa: true, state: true },
        },
        farmerUser: {
          select: {
            farmerProfile: { select: { displayName: true } },
            partnerProfile: {
              select: { businessBrandName: true, description: true, websiteUrl: true },
            },
          },
        },
        media: {
          where: { moderationStatus: 'APPROVED' },
          orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }],
          select: { id: true, url: true, isCover: true, sortOrder: true },
        },
        activities: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            nameEn: true,
            nameTa: true,
            descriptionEn: true,
            descriptionTa: true,
            imageUrl: true,
          },
        },
        facilities: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, nameEn: true, nameTa: true, descriptionEn: true, descriptionTa: true },
        },
        foodItems: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            nameEn: true,
            nameTa: true,
            descriptionEn: true,
            descriptionTa: true,
            mealType: true,
          },
        },
      },
    });

    if (!farm) {
      throw new NotFoundException({
        code: 'PUBLIC_FARM_NOT_FOUND',
        message: 'Verified farm listing not found in a live district',
      });
    }

    const category = farm.categoryCode
      ? await prisma.referenceCatalogueItem.findUnique({
          where: { category_code: { category: 'FARM_CATEGORY', code: farm.categoryCode } },
          select: { code: true, labelEn: true, labelTa: true, imageUrl: true },
        })
      : null;

    return {
      id: farm.id,
      slug: farm.slug,
      name: farm.name,
      nameTa: farm.nameTa,
      story: farm.story,
      storyTa: farm.storyTa,
      description: farm.description,
      descriptionTa: farm.descriptionTa,
      partnerType: farm.partnerType,
      partnerBrandName: farm.partnerBrandName,
      partnerProfile:
        farm.partnerType === 'INDEPENDENT' ? (farm.farmerUser.partnerProfile ?? null) : null,
      categoryCode: farm.categoryCode,
      category,
      farmerId: farm.farmerUserId,
      farmerDisplayName: farm.farmerUser.farmerProfile?.displayName ?? null,
      address: farm.address,
      villageArea: farm.villageArea,
      city: farm.city,
      taluk: farm.taluk,
      pincode: farm.pincode,
      latitude: farm.latitude !== null ? Number(farm.latitude) : null,
      longitude: farm.longitude !== null ? Number(farm.longitude) : null,
      areaAcres: farm.areaAcres !== null ? Number(farm.areaAcres) : null,
      parkingInfo: farm.parkingInfo,
      vehicleCapacity: farm.vehicleCapacity,
      diningAreaInfo: farm.diningAreaInfo,
      bathroomCount: farm.bathroomCount,
      toiletCount: farm.toiletCount,
      restingRoomCount: farm.restingRoomCount,
      roadAccessInfo: farm.roadAccessInfo,
      carAccess: farm.carAccess,
      vanAccess: farm.vanAccess,
      busAccess: farm.busAccess,
      groupVisitSuitable: farm.groupVisitSuitable,
      hasDining: farm.hasDining,
      hasFarmStay: farm.hasFarmStay,
      farmStaySummary: farm.farmStaySummary,
      approvedCapacity: farm.approvedCapacity,
      capacityInformationalOnly: true,
      publicContactPhone: farm.publicContactConsent ? farm.publicContactPhone : null,
      publicContactWhatsapp: farm.publicContactConsent ? farm.publicContactWhatsapp : null,
      publishedAt: farm.publishedAt,
      district: farm.district,
      media: farm.media,
      activities: farm.activities,
      facilities: farm.facilities,
      foodItems: farm.foodItems,
    };
  }

  async getPublicFarmerProfile(farmerId: string) {
    const prisma = this.requireDb();
    const farms = await prisma.farm.findMany({
      where: {
        farmerUserId: farmerId,
        status: 'PUBLISHED',
        district: { state: 'LIVE' },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        slug: true,
        farmerUserId: true,
        name: true,
        nameTa: true,
        city: true,
        villageArea: true,
        hasDining: true,
        hasFarmStay: true,
        groupVisitSuitable: true,
        approvedCapacity: true,
        district: { select: { id: true, code: true, nameEn: true, nameTa: true } },
        media: {
          where: { moderationStatus: 'APPROVED' },
          orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }],
          take: 1,
          select: { url: true },
        },
      },
    });

    if (farms.length === 0) {
      throw new NotFoundException({
        code: 'PUBLIC_FARMER_NOT_FOUND',
        message: 'Farmer profile not found or has no published farms',
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: farmerId },
      select: {
        id: true,
        createdAt: true,
        farmerProfile: { select: { displayName: true, bio: true, createdAt: true } },
      },
    });

    const farmIds = farms.map((f) => f.id);
    const [farmRatingGroups, breakdownRows, recentReviews] = await Promise.all([
      prisma.bookingReview.groupBy({
        by: ['farmId'],
        where: { farmId: { in: farmIds }, moderationStatus: 'PUBLISHED' },
        _avg: { rating: true },
        _count: { _all: true },
      }),
      prisma.bookingReview.groupBy({
        by: ['rating'],
        where: { farmId: { in: farmIds }, moderationStatus: 'PUBLISHED' },
        _count: { _all: true },
      }),
      prisma.bookingReview.findMany({
        where: { farmId: { in: farmIds }, moderationStatus: 'PUBLISHED' },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          rating: true,
          comment: true,
          hostReply: true,
          hostRepliedAt: true,
          createdAt: true,
          customer: { select: { fullName: true } },
          farm: { select: { slug: true, name: true, nameTa: true } },
        },
      }),
    ]);

    const ratingByFarm = new Map(
      farmRatingGroups.map((g) => [
        g.farmId,
        {
          averageRating:
            g._count._all > 0 && g._avg.rating !== null
              ? Number(g._avg.rating.toFixed(1))
              : null,
          reviewCount: g._count._all,
        },
      ])
    );

    const breakdown: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let totalReviews = 0;
    let weightedSum = 0;
    for (const row of breakdownRows) {
      const star = Math.min(5, Math.max(1, row.rating));
      breakdown[star] = row._count._all;
      totalReviews += row._count._all;
      weightedSum += star * row._count._all;
    }

    const averageRating =
      totalReviews > 0 ? Number((weightedSum / totalReviews).toFixed(1)) : null;

    const districtMap = new Map<string, { id: string; nameEn: string; nameTa: string }>();
    for (const f of farms) {
      districtMap.set(f.district.id, {
        id: f.district.id,
        nameEn: f.district.nameEn,
        nameTa: f.district.nameTa,
      });
    }

    return {
      id: farmerId,
      displayName: user?.farmerProfile?.displayName || 'TTPS Verified Host',
      bio: user?.farmerProfile?.bio ?? null,
      memberSince: (user?.farmerProfile?.createdAt ?? user?.createdAt ?? new Date()).toISOString(),
      totalFarms: farms.length,
      districts: Array.from(districtMap.values()),
      ratingSummary: {
        averageRating,
        totalReviews,
        breakdown,
      },
      farms: farms.map((f) => {
        const rm = ratingByFarm.get(f.id) ?? { averageRating: null, reviewCount: 0 };
        return {
          id: f.id,
          slug: f.slug,
          name: f.name,
          nameTa: f.nameTa,
          city: f.city,
          villageArea: f.villageArea,
          hasDining: f.hasDining,
          hasFarmStay: f.hasFarmStay,
          groupVisitSuitable: f.groupVisitSuitable,
          approvedCapacity: f.approvedCapacity,
          district: f.district,
          coverUrl: f.media[0]?.url ?? null,
          averageRating: rm.averageRating,
          reviewCount: rm.reviewCount,
        };
      }),
      recentReviews: recentReviews.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        hostReply: r.hostReply,
        hostRepliedAt: r.hostRepliedAt?.toISOString() ?? null,
        reviewerName: r.customer.fullName || 'Verified Guest',
        createdAt: r.createdAt.toISOString(),
        farmSlug: r.farm.slug,
        farmName: r.farm.name,
        farmNameTa: r.farm.nameTa,
      })),
    };
  }

  async getPublicEventById(eventId: string) {
    const prisma = this.requireDb();
    const ev = await prisma.farmEvent.findFirst({
      where: {
        id: eventId,
        status: 'PUBLISHED',
        farm: { status: 'PUBLISHED', district: { state: 'LIVE' } },
      },
      include: {
        farm: {
          select: {
            id: true,
            slug: true,
            name: true,
            nameTa: true,
            city: true,
            districtId: true,
            villageArea: true,
            farmerUserId: true,
            publicContactPhone: true,
            publicContactWhatsapp: true,
            publicContactConsent: true,
            district: { select: { id: true, code: true, nameEn: true, nameTa: true, stateName: true } },
            media: {
              where: { moderationStatus: 'APPROVED' },
              orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }],
              take: 1,
              select: { url: true },
            },
          },
        },
      },
    });

    if (!ev) {
      throw new NotFoundException({
        code: 'PUBLIC_EVENT_NOT_FOUND',
        message: 'Published event not found',
      });
    }

    return {
      ...ev,
      eventDate: ev.eventDate.toISOString(),
      endDate: ev.endDate?.toISOString() ?? null,
      farm: {
        ...ev.farm,
        publicContactPhone: ev.farm.publicContactConsent ? ev.farm.publicContactPhone : null,
        publicContactWhatsapp: ev.farm.publicContactConsent ? ev.farm.publicContactWhatsapp : null,
        coverUrl: ev.farm.media[0]?.url ?? null,
      },
    };
  }

  async listActiveCatalogues(districtId?: string) {
    const prisma = this.requireDb();
    const items = await prisma.referenceCatalogueItem.findMany({
      where: { isActive: true },
      orderBy: [{ category: 'asc' }, { sortOrder: 'asc' }, { labelEn: 'asc' }],
    });

    const activityItems = items.filter((item) => item.category === 'ACTIVITY_TAG');
    if (activityItems.length === 0) {
      return items;
    }

    const districtClause = districtId
      ? Prisma.sql`AND f.district_id = ${districtId}::uuid`
      : Prisma.empty;
    const rows = await prisma.$queryRaw<Array<{ label_key: string; farm_count: number }>>(
      Prisma.sql`
        SELECT LOWER(TRIM(fa.name_en)) AS label_key, COUNT(DISTINCT f.id)::int AS farm_count
        FROM farm_activities fa
        JOIN farms f ON f.id = fa.farm_id
        JOIN districts d ON d.id = f.district_id
        WHERE f.status = 'PUBLISHED' AND d.state = 'LIVE'
        ${districtClause}
        GROUP BY LOWER(TRIM(fa.name_en))
      `,
    );
    const countByLabel = new Map<string, number>();
    for (const row of rows) {
      countByLabel.set(row.label_key, Number(row.farm_count) || 0);
    }

    return items.map((item) => {
      if (item.category !== 'ACTIVITY_TAG') return item;
      const key = item.labelEn.trim().toLowerCase();
      return {
        ...item,
        verifiedFarmCount: countByLabel.get(key) ?? 0,
      };
    });
  }

  async recordAnalyticsEvent(dto: RecordPublicAnalyticsEventRequest) {
    const prisma = this.requireDb();
    let validFarmId: string | null = null;
    let resolvedDistrictId: string | null = dto.districtId ?? null;

    if (dto.farmId) {
      const farm = await prisma.farm.findUnique({
        where: { id: dto.farmId },
        select: { id: true, districtId: true },
      });
      if (farm) {
        validFarmId = farm.id;
        if (!resolvedDistrictId) {
          resolvedDistrictId = farm.districtId;
        }
      }
    }

    if (resolvedDistrictId) {
      const district = await prisma.district.findUnique({
        where: { id: resolvedDistrictId },
        select: { id: true },
      });
      if (!district) {
        resolvedDistrictId = null;
      }
    }

    const created = await prisma.analyticsEvent.create({
      data: {
        eventType: dto.eventType,
        farmId: validFarmId,
        districtId: resolvedDistrictId,
        locale: dto.locale ?? null,
        platform: dto.platform,
        searchQuery: dto.searchQuery ?? null,
        metadata: (dto.metadata as Prisma.InputJsonValue | undefined) ?? undefined,
      },
      select: { id: true, eventType: true, createdAt: true },
    });

    return {
      recorded: true,
      id: created.id,
      eventType: created.eventType,
      intentOnly:
        created.eventType === 'call_clicked' || created.eventType === 'whatsapp_clicked',
    };
  }

  async getAnalyticsSummary(query: AdminAnalyticsQuery = {}) {
    const prisma = this.requireDb();
    const todayIso = todayInIndia();
    const toIso = query.to ?? todayIso;
    const defaultFromDate = new Date(`${toIso}T00:00:00+05:30`);
    defaultFromDate.setUTCDate(defaultFromDate.getUTCDate() - 29);
    const fromIso = query.from ?? todayInIndia(defaultFromDate);

    const fromDate = new Date(`${fromIso}T00:00:00+05:30`);
    const toDate = new Date(`${toIso}T23:59:59.999+05:30`);

    const eventWhere: Prisma.AnalyticsEventWhereInput = {
      createdAt: { gte: fromDate, lte: toDate },
      ...(query.districtId ? { districtId: query.districtId } : {}),
    };
    const farmWhere: Prisma.FarmWhereInput = {
      ...(query.districtId ? { districtId: query.districtId } : {}),
    };
    const bookingWhere: Prisma.BookingWhereInput = {
      createdAt: { gte: fromDate, lte: toDate },
      ...(query.districtId ? { farm: { districtId: query.districtId } } : {}),
    };

    const [
      grouped,
      byDistrictRaw,
      byFarmRaw,
      farmsByStatusRaw,
      publishedByDistrictRaw,
      bookingsByStatusRaw,
    ] = await Promise.all([
      prisma.analyticsEvent.groupBy({
        by: ['eventType'],
        where: eventWhere,
        _count: { id: true },
        orderBy: { eventType: 'asc' },
      }),
      prisma.analyticsEvent.groupBy({
        by: ['districtId'],
        where: { ...eventWhere, districtId: query.districtId ? query.districtId : { not: null } },
        _count: { id: true },
      }),
      prisma.analyticsEvent.groupBy({
        by: ['farmId'],
        where: { ...eventWhere, farmId: { not: null } },
        _count: { id: true },
        orderBy: { _count: { id: 'desc' } },
        take: 10,
      }),
      prisma.farm.groupBy({
        by: ['status'],
        where: farmWhere,
        _count: { id: true },
        orderBy: { status: 'asc' },
      }),
      prisma.farm.groupBy({
        by: ['districtId'],
        where: { ...farmWhere, status: 'PUBLISHED' },
        _count: { id: true },
      }),
      prisma.booking.groupBy({
        by: ['status'],
        where: bookingWhere,
        _count: { id: true },
      }),
    ]);

    const [
      capturedPaymentsAgg,
      processedRefundsAgg,
      settledPayoutsAgg,
      dailyEventsRaw,
      topFarmMetricsRaw,
    ] = await Promise.all([
      prisma.payment.aggregate({
        where: {
          status: 'CAPTURED',
          createdAt: { gte: fromDate, lte: toDate },
          ...(query.districtId ? { booking: { farm: { districtId: query.districtId } } } : {}),
        },
        _sum: { amountPaise: true },
        _count: { id: true },
      }),
      prisma.refund.aggregate({
        where: {
          status: 'PROCESSED',
          createdAt: { gte: fromDate, lte: toDate },
          ...(query.districtId ? { booking: { farm: { districtId: query.districtId } } } : {}),
        },
        _sum: { amountPaise: true },
        _count: { id: true },
      }),
      prisma.payout.aggregate({
        where: {
          status: 'PAID',
          paidAt: { gte: fromDate, lte: toDate },
        },
        _sum: { amountPaise: true },
        _count: { id: true },
      }),
      query.districtId
        ? prisma.$queryRaw<Array<{ day: string; event_type: string; count: bigint }>>`
            SELECT
              TO_CHAR(("created_at" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
              "event_type",
              COUNT(*)::bigint AS count
            FROM "analytics_events"
            WHERE "created_at" >= ${fromDate}
              AND "created_at" <= ${toDate}
              AND "district_id" = ${query.districtId}::uuid
            GROUP BY 1, 2
            ORDER BY 1 ASC
          `
        : prisma.$queryRaw<Array<{ day: string; event_type: string; count: bigint }>>`
            SELECT
              TO_CHAR(("created_at" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
              "event_type",
              COUNT(*)::bigint AS count
            FROM "analytics_events"
            WHERE "created_at" >= ${fromDate}
              AND "created_at" <= ${toDate}
            GROUP BY 1, 2
            ORDER BY 1 ASC
          `,
      query.districtId
        ? prisma.$queryRaw<
            Array<{
              farm_id: string;
              views: bigint;
              call_clicks: bigint;
              whatsapp_clicks: bigint;
              total: bigint;
            }>
          >`
            SELECT
              "farm_id"::text,
              COUNT(*) FILTER (WHERE "event_type" = 'farm_profile_viewed')::bigint AS views,
              COUNT(*) FILTER (WHERE "event_type" = 'call_clicked')::bigint AS call_clicks,
              COUNT(*) FILTER (WHERE "event_type" = 'whatsapp_clicked')::bigint AS whatsapp_clicks,
              COUNT(*)::bigint AS total
            FROM "analytics_events"
            WHERE "farm_id" IS NOT NULL
              AND "created_at" >= ${fromDate}
              AND "created_at" <= ${toDate}
              AND "district_id" = ${query.districtId}::uuid
            GROUP BY "farm_id"
            ORDER BY total DESC
            LIMIT 10
          `
        : prisma.$queryRaw<
            Array<{
              farm_id: string;
              views: bigint;
              call_clicks: bigint;
              whatsapp_clicks: bigint;
              total: bigint;
            }>
          >`
            SELECT
              "farm_id"::text,
              COUNT(*) FILTER (WHERE "event_type" = 'farm_profile_viewed')::bigint AS views,
              COUNT(*) FILTER (WHERE "event_type" = 'call_clicked')::bigint AS call_clicks,
              COUNT(*) FILTER (WHERE "event_type" = 'whatsapp_clicked')::bigint AS whatsapp_clicks,
              COUNT(*)::bigint AS total
            FROM "analytics_events"
            WHERE "farm_id" IS NOT NULL
              AND "created_at" >= ${fromDate}
              AND "created_at" <= ${toDate}
            GROUP BY "farm_id"
            ORDER BY total DESC
            LIMIT 10
          `,
    ]);

    const districtIds = Array.from(
      new Set([
        ...byDistrictRaw.map((d) => d.districtId).filter((id): id is string => Boolean(id)),
        ...publishedByDistrictRaw.map((d) => d.districtId),
      ])
    );
    const farmIds = byFarmRaw.map((f) => f.farmId).filter((id): id is string => Boolean(id));

    const [districts, farms] = await Promise.all([
      districtIds.length > 0
        ? prisma.district.findMany({
            where: { id: { in: districtIds } },
            select: { id: true, nameEn: true, nameTa: true, state: true },
          })
        : [],
      farmIds.length > 0
        ? prisma.farm.findMany({
            where: { id: { in: farmIds } },
            select: { id: true, name: true, nameTa: true, slug: true },
          })
        : [],
    ]);

    const distMap = new Map(districts.map((d) => [d.id, d]));
    const farmMap = new Map(farms.map((f) => [f.id, f]));
    const farmMetricMap = new Map(
      topFarmMetricsRaw.map((m) => {
        const views = Number(m.views);
        const callClicks = Number(m.call_clicks);
        const whatsappClicks = Number(m.whatsapp_clicks);
        const contactIntentClicks = callClicks + whatsappClicks;
        return [
          m.farm_id,
          {
            views,
            callClicks,
            whatsappClicks,
            contactIntentClicks,
            viewToContactIntentRatio:
              views > 0 ? Number((contactIntentClicks / views).toFixed(2)) : null,
          },
        ];
      })
    );

    const dailyMap = new Map<
      string,
      {
        date: string;
        searches: number;
        views: number;
        contactIntentClicks: number;
        otherEvents: number;
        total: number;
      }
    >();
    for (const row of dailyEventsRaw) {
      const count = Number(row.count);
      const bucket = dailyMap.get(row.day) ?? {
        date: row.day,
        searches: 0,
        views: 0,
        contactIntentClicks: 0,
        otherEvents: 0,
        total: 0,
      };
      if (row.event_type === 'search') bucket.searches += count;
      else if (row.event_type === 'farm_profile_viewed') bucket.views += count;
      else if (row.event_type === 'call_clicked' || row.event_type === 'whatsapp_clicked') {
        bucket.contactIntentClicks += count;
      } else {
        bucket.otherEvents += count;
      }
      bucket.total += count;
      dailyMap.set(row.day, bucket);
    }

    const totalEvents = grouped.reduce((sum, g) => sum + g._count.id, 0);
    const totalViews =
      grouped.find((g) => g.eventType === 'farm_profile_viewed')?._count.id ?? 0;
    const totalCallClicks = grouped.find((g) => g.eventType === 'call_clicked')?._count.id ?? 0;
    const totalWhatsappClicks =
      grouped.find((g) => g.eventType === 'whatsapp_clicked')?._count.id ?? 0;
    const totalContactIntentClicks = totalCallClicks + totalWhatsappClicks;

    return {
      contactClicksRepresentIntentOnly: true,
      filters: {
        from: fromIso,
        to: toIso,
        districtId: query.districtId ?? null,
      },
      generatedAt: new Date().toISOString(),
      totals: {
        totalEvents,
        totalViews,
        totalCallClicks,
        totalWhatsappClicks,
        totalContactIntentClicks,
        viewToContactIntentRatio:
          totalViews > 0 ? Number((totalContactIntentClicks / totalViews).toFixed(2)) : null,
      },
      countsByEventType: grouped.map((g) => ({
        eventType: g.eventType,
        count: g._count.id,
        intentOnly: g.eventType === 'call_clicked' || g.eventType === 'whatsapp_clicked',
      })),
      countsByDistrict: byDistrictRaw.map((d) => ({
        districtId: d.districtId,
        district: d.districtId ? distMap.get(d.districtId) ?? null : null,
        count: d._count.id,
      })),
      dailySeries: Array.from(dailyMap.values()),
      topFarms: byFarmRaw.map((f) => ({
        farmId: f.farmId,
        farm: f.farmId ? farmMap.get(f.farmId) ?? null : null,
        count: f._count.id,
        metrics: f.farmId ? farmMetricMap.get(f.farmId) ?? null : null,
      })),
      farmsByLifecycleStatus: farmsByStatusRaw.map((row) => ({
        status: row.status,
        count: row._count.id,
      })),
      publishedFarmsByDistrict: publishedByDistrictRaw.map((row) => ({
        districtId: row.districtId,
        district: distMap.get(row.districtId) ?? null,
        count: row._count.id,
      })),
      marketplaceOperations: {
        bookingsByStatus: bookingsByStatusRaw.map((b) => ({
          status: b.status,
          count: b._count.id,
        })),
        capturedPaymentsCount: capturedPaymentsAgg._count.id,
        capturedPaymentsPaise: capturedPaymentsAgg._sum?.amountPaise ?? 0,
        processedRefundsCount: processedRefundsAgg._count.id,
        processedRefundsPaise: processedRefundsAgg._sum?.amountPaise ?? 0,
        settledPayoutsCount: settledPayoutsAgg._count.id,
        settledPayoutsPaise: settledPayoutsAgg._sum?.amountPaise ?? 0,
        payoutDistrictScopeNote:
          'Payouts are batched per partner across farms and are shown platform-wide regardless of district filter.',
      },
      unavailableCapabilities: [
        {
          key: 'ai_assistant',
          label: 'AI BI Assistant',
          status: 'UNAVAILABLE_PLANNED',
          reason:
            'Disabled pending separate AI provider selection, prompt auditing, and data governance approval.',
        },
        {
          key: 'scheduled_reports',
          label: 'Scheduled Reports',
          status: 'UNAVAILABLE_PLANNED',
          reason:
            'Disabled pending approved report delivery schedule, recipients, and retention policy.',
        },
      ],
    };
  }
}

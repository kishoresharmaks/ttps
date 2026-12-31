import { Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export type ShareEntityType = 'farmer' | 'farm' | 'event';

export interface ShareContextResponse {
  type: ShareEntityType;
  id: string;
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  canonicalUrl: string;
  location: string;
  ogType: 'profile' | 'website';
  siteName: string;
  eventDate?: string | null;
  venueName?: string | null;
}

@Injectable()
export class ShareContextService {
  constructor(@Inject(PrismaService) private readonly prismaService: PrismaService) {}

  private getWebBaseUrl(): string {
    return (process.env['APP_WEB_BASE_URL'] ?? process.env['NEXT_PUBLIC_SITE_URL'] ?? 'https://thathathotam.com').replace(
      /\/+$/,
      ''
    );
  }

  private getFallbackOgImage(): string {
    return `${this.getWebBaseUrl()}/images/hero-village.jpg`;
  }

  private toAbsoluteMediaUrl(url: string | null | undefined): string | null {
    if (!url || !url.trim()) return null;
    if (/^https?:\/\//i.test(url)) return url;
    const apiBase = (process.env['APP_API_PUBLIC_URL'] ?? 'https://thatha-prod.thathathotam.com').replace(
      /\/+$/,
      ''
    );
    return `${apiBase}${url.startsWith('/') ? '' : '/'}${url}`;
  }

  async getShareContext(
    type: ShareEntityType,
    idOrSlug: string,
    locale: 'en' | 'ta' = 'en'
  ): Promise<ShareContextResponse> {
    const prisma = this.prismaService.client;
    if (!prisma) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connection is not configured',
      });
    }

    const webBase = this.getWebBaseUrl();
    const safeLocale = locale === 'ta' ? 'ta' : 'en';

    if (type === 'farmer') {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!uuidRegex.test(idOrSlug)) {
        throw new NotFoundException({ code: 'SHARE_FARMER_NOT_FOUND', message: 'Farmer not found' });
      }
      const farms = await prisma.farm.findMany({
        where: {
          farmerUserId: idOrSlug,
          status: 'PUBLISHED',
          district: { state: 'LIVE' },
        },
        select: {
          name: true,
          district: { select: { nameEn: true, nameTa: true } },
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
          code: 'SHARE_FARMER_NOT_FOUND',
          message: 'Public farmer profile not found',
        });
      }

      const user = await prisma.user.findUnique({
        where: { id: idOrSlug },
        select: {
          farmerProfile: { select: { displayName: true, bio: true } },
        },
      });
      const displayName = user?.farmerProfile?.displayName?.trim() || 'TTPS Verified Host';
      const firstDistrict = farms[0]?.district;
      const location = firstDistrict
        ? `${safeLocale === 'ta' ? firstDistrict.nameTa : firstDistrict.nameEn}, Tamil Nadu`
        : 'Tamil Nadu';
      const primaryFarmImage = this.toAbsoluteMediaUrl(farms[0]?.media[0]?.url);

      return {
        type: 'farmer',
        id: idOrSlug,
        title: `Discover ${displayName} – Verified Farmer at TTPS`,
        description:
          user?.farmerProfile?.bio?.trim().slice(0, 180) ||
          `Meet ${displayName}, explore their agricultural journey, farming practices, farm experiences, and available activities through Thatha Thottam Patti Samayal.`,
        image: primaryFarmImage ?? this.getFallbackOgImage(),
        imageAlt: `${displayName} — TTPS Verified Farmer`,
        canonicalUrl: `${webBase}/${safeLocale}/farmers/${idOrSlug}`,
        location,
        ogType: 'profile',
        siteName: 'TTPS — Thatha Thottam · Patti Samayal',
      };
    }

    if (type === 'farm') {
      const farm = await prisma.farm.findFirst({
        where: {
          slug: idOrSlug,
          status: 'PUBLISHED',
          district: { state: 'LIVE' },
        },
        select: {
          id: true,
          slug: true,
          name: true,
          nameTa: true,
          description: true,
          descriptionTa: true,
          district: { select: { nameEn: true, nameTa: true, stateName: true } },
          media: {
            where: { moderationStatus: 'APPROVED' },
            orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }],
            take: 1,
            select: { url: true },
          },
        },
      });
      if (!farm) {
        throw new NotFoundException({
          code: 'SHARE_FARM_NOT_FOUND',
          message: 'Public farm listing not found',
        });
      }

      const farmName = safeLocale === 'ta' && farm.nameTa ? farm.nameTa : farm.name;
      const districtName = safeLocale === 'ta' ? farm.district.nameTa : farm.district.nameEn;
      const location = `${districtName}, ${farm.district.stateName || 'Tamil Nadu'}`;
      const rawDesc =
        (safeLocale === 'ta' && farm.descriptionTa ? farm.descriptionTa : farm.description) ||
        `Explore ${farmName} in ${location}. Discover its facilities, accommodation, agricultural experiences, amenities, and natural surroundings.`;

      return {
        type: 'farm',
        id: farm.id,
        title: `${farmName} – Discover Authentic Farm Experiences | TTPS`,
        description: rawDesc.trim().slice(0, 180),
        image: this.toAbsoluteMediaUrl(farm.media[0]?.url) ?? this.getFallbackOgImage(),
        imageAlt: `${farmName} in ${location}`,
        canonicalUrl: `${webBase}/${safeLocale}/farms/${farm.slug}`,
        location,
        ogType: 'website',
        siteName: 'TTPS — Thatha Thottam · Patti Samayal',
      };
    }

    // Event share context
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(idOrSlug)) {
      throw new NotFoundException({ code: 'SHARE_EVENT_NOT_FOUND', message: 'Event not found' });
    }
    const ev = await prisma.farmEvent.findFirst({
      where: {
        id: idOrSlug,
        status: 'PUBLISHED',
        farm: { status: 'PUBLISHED', district: { state: 'LIVE' } },
      },
      select: {
        id: true,
        titleEn: true,
        titleTa: true,
        descriptionEn: true,
        descriptionTa: true,
        eventDate: true,
        imageUrl: true,
        farm: {
          select: {
            slug: true,
            name: true,
            nameTa: true,
            district: { select: { nameEn: true, nameTa: true, stateName: true } },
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
        code: 'SHARE_EVENT_NOT_FOUND',
        message: 'Public event not found',
      });
    }

    const eventTitle = safeLocale === 'ta' && ev.titleTa ? ev.titleTa : ev.titleEn;
    const farmName = safeLocale === 'ta' && ev.farm.nameTa ? ev.farm.nameTa : ev.farm.name;
    const districtName = safeLocale === 'ta' ? ev.farm.district.nameTa : ev.farm.district.nameEn;
    const formattedDate = ev.eventDate.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const location = `${farmName}, ${districtName}`;
    const rawDesc =
      (safeLocale === 'ta' && ev.descriptionTa ? ev.descriptionTa : ev.descriptionEn) ||
      `Join ${eventTitle} at ${location}. Explore event activities and experience authentic farming and nature.`;

    return {
      type: 'event',
      id: ev.id,
      title: `${eventTitle} – ${formattedDate} | TTPS`,
      description: rawDesc.trim().slice(0, 180),
      image:
        this.toAbsoluteMediaUrl(ev.imageUrl) ??
        this.toAbsoluteMediaUrl(ev.farm.media[0]?.url) ??
        this.getFallbackOgImage(),
      imageAlt: `${eventTitle} at ${farmName}`,
      canonicalUrl: `${webBase}/${safeLocale}/events/${ev.id}`,
      location,
      ogType: 'website',
      siteName: 'TTPS — Thatha Thottam · Patti Samayal',
      eventDate: formattedDate,
      venueName: farmName,
    };
  }
}

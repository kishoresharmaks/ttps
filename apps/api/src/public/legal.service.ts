import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface LegalSection {
  heading: string;
  body?: string[];
  bullets?: string[];
}

export interface LegalDocumentSummaryDto {
  slug: string;
  locale: string;
  title: string;
  subtitle: string | null;
  summary: string | null;
  effectiveDate: string | null;
  version: string;
  updatedAt: string;
}

export interface LegalDocumentDto extends LegalDocumentSummaryDto {
  sections: LegalSection[];
}

@Injectable()
export class LegalService {
  constructor(@Inject(PrismaService) private readonly prismaService: PrismaService) {}

  async listPublished(locale: 'en' | 'ta'): Promise<LegalDocumentSummaryDto[]> {
    const prisma = this.prismaService.client;
    if (!prisma) {
      return [];
    }

    const rows = await prisma.legalDocument.findMany({
      where: { isPublished: true, locale: { in: [locale, 'en'] } },
      orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }],
    });

    const bySlug = new Map<string, typeof rows[number]>();
    for (const row of rows) {
      const existing = bySlug.get(row.slug);
      if (!existing || row.locale === locale) {
        bySlug.set(row.slug, row);
      }
    }

    return Array.from(bySlug.values()).map((row) => ({
      slug: row.slug,
      locale: row.locale,
      title: row.title,
      subtitle: row.subtitle,
      summary: row.summary,
      effectiveDate: row.effectiveDate,
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async getBySlug(slug: string, locale: 'en' | 'ta'): Promise<LegalDocumentDto> {
    const prisma = this.prismaService.client;
    if (!prisma) {
      throw new NotFoundException({
        code: 'LEGAL_DOCUMENT_NOT_FOUND',
        message: 'Legal document not found',
      });
    }

    const localized = await prisma.legalDocument.findUnique({
      where: { slug_locale: { slug, locale } },
    });

    const row =
      localized && localized.isPublished
        ? localized
        : locale !== 'en'
          ? await prisma.legalDocument.findUnique({
              where: { slug_locale: { slug, locale: 'en' } },
            })
          : null;

    if (!row || !row.isPublished) {
      throw new NotFoundException({
        code: 'LEGAL_DOCUMENT_NOT_FOUND',
        message: `Legal document '${slug}' not found`,
      });
    }

    const sections = Array.isArray(row.sections)
      ? (row.sections as unknown as LegalSection[])
      : [];

    return {
      slug: row.slug,
      locale: row.locale,
      title: row.title,
      subtitle: row.subtitle,
      summary: row.summary,
      effectiveDate: row.effectiveDate,
      version: row.version,
      updatedAt: row.updatedAt.toISOString(),
      sections,
    };
  }
}

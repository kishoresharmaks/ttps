import { pickBilingualText, type SupportedLocale } from '@ttps/shared';
import { Sprout } from 'lucide-react';
import Link from 'next/link';
import { PublicCatalogueItem, resolvePublicMediaUrl } from '../lib/public-api';

interface CategoryPhotoStripProps {
  locale: SupportedLocale;
  categories: PublicCatalogueItem[];
  activeCategoryCode?: string;
  basePath?: string;
  heading?: string;
  subtitle?: string;
  showAllOption?: boolean;
}

export function CategoryPhotoStrip({
  locale,
  categories,
  activeCategoryCode,
  basePath,
  heading,
  subtitle,
  showAllOption = false,
}: CategoryPhotoStripProps) {
  if (categories.length === 0) return null;

  const targetBase = basePath ?? `/${locale}/farms`;

  return (
    <section className="space-y-4">
      {heading ? (
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[#4b2e13]">{heading}</h2>
            {subtitle ? <p className="mt-0.5 text-sm text-[#555555]">{subtitle}</p> : null}
          </div>
          {showAllOption && activeCategoryCode ? (
            <Link
              href={targetBase}
              className="text-xs font-semibold text-[#244B35] underline underline-offset-4 hover:text-[#1b3a28]"
            >
              {locale === 'ta' ? 'அனைத்து வகைகளும்' : 'All categories'}
            </Link>
          ) : null}
        </div>
      ) : null}

      <div className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {categories.map((cat) => {
          const isActive = activeCategoryCode === cat.code;
          const label = pickBilingualText({ en: cat.labelEn, ta: cat.labelTa }, locale);
          const photoUrl = cat.imageUrl ? resolvePublicMediaUrl(cat.imageUrl) : null;
          const href = isActive
            ? targetBase
            : `${targetBase}?categoryCode=${encodeURIComponent(cat.code)}`;

          return (
            <Link
              key={cat.id}
              href={href}
              className={`group flex w-[176px] shrink-0 snap-start flex-col gap-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#244B35]`}
            >
              <div
                className={`relative aspect-[4/3] w-full overflow-hidden rounded-2xl border transition-all duration-300 ${
                  isActive
                    ? 'border-[#244B35] ring-2 ring-[#244B35]/20 shadow-sm'
                    : 'border-[#ece3d0] group-hover:border-[#244B35]/40'
                }`}
              >
                {photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photoUrl}
                    alt={label}
                    className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-[#eef3e8] text-[#244B35] transition-colors duration-300 group-hover:bg-[#e5ede0]">
                    <Sprout className="h-7 w-7 opacity-80" strokeWidth={1.75} />
                  </div>
                )}
              </div>
              <span
                className={`truncate text-sm leading-snug tracking-tight ${
                  isActive
                    ? 'font-bold text-[#244B35]'
                    : 'font-semibold text-[#222222] group-hover:text-[#244B35]'
                }`}
              >
                {label}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

import * as React from 'react';

interface SurfaceCardProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: 'white' | 'cream' | 'forest';
}

const TONE_MAP: Record<NonNullable<SurfaceCardProps['tone']>, string> = {
  white: 'border border-[#25342B]/10 bg-white text-[#25342B] shadow-[0_14px_34px_-22px_rgba(36,75,53,0.18)]',
  cream: 'border border-[#25342B]/10 bg-[#F5F1E7] text-[#25342B] shadow-[0_14px_34px_-22px_rgba(36,75,53,0.16)]',
  forest: 'border border-white/15 bg-[#244B35] text-[#F5F1E7] shadow-lg',
};

export function SurfaceCard({
  tone = 'white',
  className = '',
  children,
  ...props
}: SurfaceCardProps) {
  return (
    <div className={`rounded-2xl ${TONE_MAP[tone]} ${className}`} {...props}>
      {children}
    </div>
  );
}

interface ForestSubpageBannerProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  breadcrumb?: React.ReactNode;
  badges?: React.ReactNode;
  actions?: React.ReactNode;
}

export function ForestSubpageBanner({
  eyebrow,
  title,
  subtitle,
  breadcrumb,
  badges,
  actions,
}: ForestSubpageBannerProps) {
  return (
    <section className="relative overflow-hidden bg-[#244B35] text-white">
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage: 'radial-gradient(rgba(215, 168, 91, 0.25) 1px, transparent 0)',
          backgroundSize: '26px 26px',
        }}
        aria-hidden="true"
      />
      <div className="relative mx-auto max-w-7xl px-6 pt-8 pb-10 sm:pt-10 sm:pb-12">
        {breadcrumb && <div className="mb-4">{breadcrumb}</div>}

        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl space-y-2.5">
            {eyebrow && (
              <p className="text-[11px] font-semibold tracking-[0.26em] text-[#D7A85B] uppercase">
                {eyebrow}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                {title}
              </h1>
              {badges}
            </div>
            {subtitle && (
              <p className="max-w-[65ch] text-sm leading-relaxed text-[#F5F1E7]/85 sm:text-base">
                {subtitle}
              </p>
            )}
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>
      </div>

      <div className="pointer-events-none -mb-px w-full overflow-hidden bg-[#244B35] leading-none">
        <svg
          viewBox="0 0 1440 40"
          fill="none"
          preserveAspectRatio="none"
          className="block h-6 w-full sm:h-8"
        >
          <path
            d="M0 24C280 4 560 4 840 20C1080 34 1280 30 1440 12V40H0V24Z"
            fill="#F5F1E7"
          />
        </svg>
      </div>
    </section>
  );
}

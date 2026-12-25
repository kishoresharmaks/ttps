'use client';

export function TtpsLogoMark({
  logoUrl,
  size = 40,
  className = '',
}: {
  logoUrl?: string | null;
  size?: number;
  className?: string;
}) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt="TTPS logo"
        width={size}
        height={size}
        className={`rounded-xl object-contain ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="TTPS emblem"
      className={className}
    >
      <rect width="48" height="48" rx="12" fill="#133822" />
      <circle cx="34" cy="14" r="5" fill="#E3B34C" />
      <path
        d="M24 37V22"
        stroke="#F4EFE2"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M24 27C18 27 13.5 22.8 13.5 16.5C19.6 16.5 24 20.8 24 27Z"
        fill="#6EB45C"
      />
      <path
        d="M24 24C29.4 24 33.5 20.2 33.5 14.5C28 14.5 24 18.4 24 24Z"
        fill="#A4D68E"
      />
      <path
        d="M12 37C16 34.4 20 33.2 24 33.2C28 33.2 32 34.4 36 37"
        stroke="#E3B34C"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

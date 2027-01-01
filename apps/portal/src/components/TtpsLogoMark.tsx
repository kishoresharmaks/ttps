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
  const resolvedSrc = logoUrl || '/logo.png';

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={resolvedSrc}
      alt="Thatha Thottam Patti Samayal logo"
      width={size}
      height={size}
      className={`shrink-0 object-contain ${logoUrl ? 'rounded-xl' : ''} ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

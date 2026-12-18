'use client';

import { Badge, Surface } from '@cloudflare/kumo';
import { TractorIcon } from '@phosphor-icons/react';
import { animate, motion, MotionConfig, useMotionValue, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';

export function PortalMotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export function AnimatedStatNumber({ value }: { value: number }) {
  const prefersReduced = useReducedMotion();
  const motionVal = useMotionValue(prefersReduced ? value : 0);
  const [display, setDisplay] = useState(prefersReduced ? value : 0);

  useEffect(() => {
    if (prefersReduced) {
      Promise.resolve().then(() => setDisplay(value));
      return;
    }
    const controls = animate(motionVal, value, {
      duration: 0.55,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => controls.stop();
  }, [value, prefersReduced, motionVal]);

  return <span className="tabular-nums">{display}</span>;
}

export function HarvestStageBanner({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  children?: ReactNode;
}) {
  return (
    <Surface className="rounded-xl border border-kumo-fill bg-kumo-base p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-kumo-fill bg-kumo-elevated text-emerald-700">
            <TractorIcon size={20} weight="duotone" />
          </div>
          <div className="max-w-2xl space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-kumo-subtle">
              {eyebrow}
            </p>
            <h1 className="text-xl font-semibold tracking-tight text-kumo-strong sm:text-2xl">
              {title}
            </h1>
            <p className="text-sm text-kumo-subtle">{subtitle}</p>
          </div>
        </div>
        {children && <div className="flex flex-wrap items-center gap-2 shrink-0">{children}</div>}
      </div>
    </Surface>
  );
}

export function PortalHarvestCard({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
}) {
  return (
    <Surface className="flex flex-col justify-between rounded-xl border border-kumo-fill bg-kumo-base p-6">
      <div className="space-y-3">
        <Badge variant="green">{eyebrow}</Badge>
        <h2 className="text-xl font-semibold tracking-tight text-kumo-strong sm:text-2xl">
          {title}
        </h2>
        <p className="max-w-md text-sm leading-relaxed text-kumo-subtle">{subtitle}</p>
      </div>
      <div className="mt-6 flex items-center gap-2 border-t border-kumo-fill pt-4 text-xs text-kumo-subtle">
        <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
        <span>Tamil Nadu Farm Network · Verified Onboarding</span>
      </div>
    </Surface>
  );
}

export function ReadinessRing({
  percentage,
  label,
}: {
  percentage: number;
  label: string;
}) {
  const safePct = Math.max(0, Math.min(100, percentage));
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (safePct / 100) * circumference;

  return (
    <div className="inline-flex items-center gap-3 rounded-xl border border-kumo-fill bg-kumo-elevated px-3.5 py-2.5">
      <svg width="78" height="78" viewBox="0 0 84 84" className="shrink-0" aria-hidden="true">
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          className="text-kumo-fill"
        />
        <motion.circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke="#059669"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
          transform="rotate(-90 42 42)"
        />
        <text
          x="42"
          y="46"
          textAnchor="middle"
          fontSize="13"
          fontWeight="700"
          className="fill-kumo-strong tabular-nums"
        >
          {safePct}%
        </text>
      </svg>
      <div className="space-y-0.5">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-kumo-subtle">
          {label}
        </p>
        <p className="text-sm font-semibold text-kumo-strong tabular-nums">{safePct}%</p>
      </div>
    </div>
  );
}

export function AnimatedPanel({
  children,
  className = '',
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

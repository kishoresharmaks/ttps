import { type VariantProps, cva } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '../../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide',
  {
    variants: {
      variant: {
        gold: 'bg-[#D7A85B] text-[#25342B]',
        forest: 'bg-[#244B35] text-[#F5F1E7]',
        cream: 'bg-[#F5F1E7] text-[#25342B] border border-[#244B35]/15',
        darkGlass: 'bg-[#25342B]/80 text-[#F5F1E7] border border-white/15 backdrop-blur-sm',
      },
    },
    defaultVariants: {
      variant: 'cream',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

import { type VariantProps, cva } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-full transition-all duration-200 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D7A85B] disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        gold: 'bg-[#D7A85B] text-[#25342B] hover:bg-[#e1b771] shadow-sm font-semibold',
        forest: 'bg-[#244B35] text-[#F5F1E7] hover:bg-[#1b3827] shadow-sm font-semibold',
        outlineLight:
          'border border-white/40 bg-[#1B3325]/45 text-white hover:bg-white/15 backdrop-blur-sm font-medium',
        outlineCream:
          'border border-[#244B35]/20 bg-[#F5F1E7] text-[#25342B] hover:bg-[#ebe4d4] font-medium',
        ghostLight: 'text-white/90 hover:text-white hover:bg-white/10 font-medium',
      },
      size: {
        sm: 'min-h-[38px] px-3.5 text-xs gap-1.5',
        md: 'min-h-[44px] px-5 text-sm gap-2',
        lg: 'min-h-[46px] px-6 text-sm gap-2',
        icon: 'h-11 w-11 p-0',
      },
    },
    defaultVariants: {
      variant: 'gold',
      size: 'md',
    },
  },
);

type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>['variant']>;
type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>['size']>;

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export function buttonClasses(
  variant: ButtonVariant = 'gold',
  size: ButtonSize = 'md',
  className = '',
): string {
  return cn(buttonVariants({ variant, size }), className);
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  ),
);

Button.displayName = 'Button';

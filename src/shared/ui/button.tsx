import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';

import { cn } from '@/shared/utils';

/**
 * Every button of the app. The look is set here and nowhere else (the owner,
 * 2026-12-30): big enough for a finger, filled while it is switched on
 * (`aria-pressed`), chosen (`aria-checked`) or has something open
 * (`aria-expanded`), and faded while it cannot be used.
 */
const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer touch-manipulation items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        destructive:
          'bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40',
        outline: 'border bg-transparent hover:bg-accent',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-secondary/80',
        ghost: 'hover:bg-accent dark:hover:bg-accent/50',
        /** On a colour that is not ours. It is made from that of the text. */
        tinted: 'bg-current/10 hover:bg-current/20',
      },
      size: {
        default: 'h-11 px-4',
        icon: 'size-11',
        /** In a row of equal ones, which says how wide it is. */
        bar: 'h-12 min-w-0 px-0',
        /** An icon above a short label, in a grid. */
        tile: 'h-14 min-w-0 flex-col gap-1 px-1 text-[11.5px] leading-[1.1] whitespace-normal [&_svg]:size-4',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

/** After the variant, whose hover it has to beat. */
const SWITCHED_ON =
  'aria-checked:bg-foreground aria-checked:text-background aria-checked:hover:bg-foreground dark:aria-checked:hover:bg-foreground aria-expanded:bg-foreground aria-expanded:text-background aria-pressed:bg-foreground aria-pressed:text-background aria-expanded:hover:bg-foreground aria-pressed:hover:bg-foreground dark:aria-expanded:hover:bg-foreground dark:aria-pressed:hover:bg-foreground';

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : 'button';

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size }), SWITCHED_ON, className)}
      {...props}
    />
  );
}

export { Button };

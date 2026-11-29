// From https://ui.shadcn.com/r/styles/new-york-v4/button.json (shadcn/ui, MIT). Dark variants dropped: the Livery sets the colours. The default variant is the Instrument's key (src/shared/controls.ts, its kind given by data-kind, data-size and data-shape as on a .btn); shadcn's own variants keep their base classes.
import { Children, cloneElement, isValidElement } from 'react';
import type { ComponentProps, ReactElement } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { cn } from '@/lib/utils.js';
import { BUTTON_CLASS } from '../../shared/controls.js';

const SHADCN = "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

const buttonVariants = cva('', {
    variants: {
      variant: {
        key: BUTTON_CLASS,
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90',
        outline: 'border border-border bg-secondary shadow-xs hover:bg-accent hover:text-accent-foreground',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        key: '',
        default: 'h-9 px-4 py-2 has-[>svg]:px-3',
        sm: 'h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5',
        lg: 'h-10 rounded-md px-6 has-[>svg]:px-4',
        icon: 'size-9',
        'icon-sm': 'size-8',
      },
    },
    defaultVariants: { variant: 'key', size: 'key' },
  },
);

function Button({
  className,
  variant = 'key',
  size = 'key',
  asChild = false,
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }): ReactElement {
  const Comp = asChild ? Slot.Root : 'button';
  const { children, rest } = lent(asChild, props);
  // a key keeps the data-size and data-kind its caller gives; only shadcn's variants name themselves
  const own = variant === 'key' ? {} : { 'data-variant': variant, 'data-size': size };
  // data-slot last: a Radix trigger that lends its props through asChild (Pop) brings a data-slot of its own, and the CSS finds keys by this one
  return (
    <Comp {...own} className={cn(variant === 'key' ? '' : SHADCN, buttonVariants({ variant, size, className }), children.className)} {...rest} data-slot="button">
      {children.element}
    </Comp>
  );
}

/**
 * With asChild, the child's own classes are merged with the look here (cn), not glued after it as Slot does: a child's p-0 must
 * replace the key's px-4, not sit beside it and lose to it in the style sheet's order.
 */
function lent(asChild: boolean, props: { children?: ComponentProps<'button'>['children'] }): { children: { element: ComponentProps<'button'>['children']; className?: string }; rest: Record<string, unknown> } {
  const { children, ...rest } = props;
  if (!asChild || !isValidElement<{ className?: string }>(children)) return { children: { element: children }, rest };
  const only = Children.only(children);
  return { children: { element: cloneElement(only, { className: undefined }), className: only.props.className }, rest };
}

export { Button, buttonVariants, lent };

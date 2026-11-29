// From https://ui.shadcn.com/r/styles/new-york-v4/badge.json (shadcn/ui, MIT). The default variant is the Instrument's chip (src/shared/controls.ts, its tone given by data-tone as on a .chip); the corner variants of shadcn are not taken, nothing here uses them.
import type { ComponentProps, ReactElement } from 'react';
import { Slot } from 'radix-ui';
import { cn } from '@/lib/utils.js';
import { CHIP_CLASS } from '../../shared/controls.js';
import { lent } from '@/ui/button.js';

function Badge({ className, asChild = false, ...props }: ComponentProps<'span'> & { asChild?: boolean }): ReactElement {
  const Comp = asChild ? Slot.Root : 'span';
  const { children, rest } = lent(asChild, props);
  return (
    <Comp className={cn(CHIP_CLASS, className, children.className)} {...rest} data-slot="badge">
      {children.element}
    </Comp>
  );
}

export { Badge };

/** A key that opens a small panel under (or over) it: the one primitive of the prototype's menus, popovers and strip chips. Closes on Escape, on a press outside and when asked. Radix Popover places it: it flips to the side with room, moves in from an edge and is as tall as the room it has. */
import { useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { Button } from '@/ui/button.js';
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/popover.js';

/** Gives the keyboard back to what opened a dialog, and leaves the page where it is. A line of the ⋯ menu is gone by then: the key of the menu takes it. */
export function focusOpener(opener: HTMLElement | null): void {
  (opener?.isConnected === true && opener !== document.body ? opener : document.querySelector<HTMLElement>('button[aria-label="More"]'))?.focus({ preventScroll: true });
}

interface Props {
  /** What the key says. */
  label: ReactNode;
  /** The name of the key for a screen reader. It must contain the words the key shows (WCAG 2.5.3, label in name). */
  name?: string;
  /** The name of the panel it opens, when that is not the key's name. */
  dialog?: string;
  kind?: 'quiet' | 'primary' | 'plain' | 'readout';
  /** Words for a pointer's hover (and the key's description): the plain meaning of a codename. */
  title?: string;
  /** The view on show is in this menu: the key is marked. */
  current?: boolean;
  /** The panel opens above the key (the bottom bar of a phone). */
  up?: boolean;
  /** The panel's edge: its left edge at the key's left edge, or its right edge at the key's right. */
  align?: 'start' | 'end';
  className?: string;
  children: (close: () => void) => ReactNode;
}

export function Pop({ label, name, dialog, kind = 'quiet', title, current = false, up = false, align = 'start', className = '', children }: Props): ReactElement {
  const [open, setOpen] = useState(false);
  const key = useRef<HTMLButtonElement>(null);
  return (
    <span className={`lay-anchor ${className}`.trim()}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button ref={key} data-kind={current ? 'primary' : kind} aria-current={current || undefined} aria-label={name} title={title}>
            {label}
          </Button>
        </PopoverTrigger>
        {open && <div className="lay-scrim" aria-hidden="true" onClick={() => setOpen(false)} />}
        <PopoverContent
          className="lay-pop module z-30 flex max-h-(--radix-popover-content-available-height) min-h-[120px] w-auto max-w-[min(380px,calc(100vw-32px))] min-w-[220px] flex-col gap-2 overflow-y-auto p-3 shadow-[0_8px_24px_rgb(0_0_0/0.25)]"
          aria-label={dialog ?? name ?? (typeof label === 'string' ? label : undefined)}
          side={up ? 'top' : 'bottom'}
          align={align}
          sideOffset={6}
          collisionPadding={16}
          // the key keeps the focus when the panel opens, as before: Tab goes on into the panel
          onOpenAutoFocus={(event) => event.preventDefault()}
          // a line that opened a view has given the keyboard to its title (or to a row or a dialog): the key does not take it back
          // and Radix would scroll the page to the key, which on a phone is in a bar at the end of it
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (document.activeElement === document.body) key.current?.focus({ preventScroll: true });
          }}
          // a dialog on top (the password is asked again) takes the keyboard: the panel waits under it, with what was typed
          onFocusOutside={(event) => event.target instanceof Element && event.target.closest('.stepup') !== null && event.preventDefault()}
        >
          {children(() => setOpen(false))}
        </PopoverContent>
      </Popover>
    </span>
  );
}

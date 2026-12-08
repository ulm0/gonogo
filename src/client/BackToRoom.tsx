/** The one key back to the room: on every view that replaces it, on a phone's open console and on a console that has the room (Expand). */
import type { ReactElement } from 'react';
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { showRoom } from './store.js';
import { Button } from '@/ui/button.js';

export function BackToRoom({ onClick = showRoom, className = 'loop-room' }: { onClick?: () => void; className?: string }): ReactElement {
  return (
    <Button type="button" className={className} data-kind="plain" aria-label="Back to the room" onClick={onClick}>
      <HugeiconsIcon icon={ArrowLeft01Icon} className="size-3.5" aria-hidden="true" />
      Room
    </Button>
  );
}
